-- Additive, repeatable migration for the dedicated Riders Neon database.
-- Run before deploying Worker code that redeems r1/s1. No existing users are changed.
begin;
alter table riders.users add column if not exists smoke_group uuid;
alter table riders.users add column if not exists purge_after timestamptz;
create index if not exists riders_users_smoke_expiry on riders.users(purge_after) where smoke_group is not null;
create table if not exists riders.used_invites (
  jti_hash text primary key check (jti_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);
create index if not exists riders_used_invites_expiry on riders.used_invites(expires_at);
revoke all on riders.used_invites from public;

create or replace function riders.redeem_invite(new_id uuid, rider_name text, bearer_hash text, invite_hash text,
  invite_exp timestamptz, invite_group uuid)
returns table (id uuid,name text)
language plpgsql set search_path='' as $$
declare consumed text;
begin
  if invite_exp<=now() or invite_exp>now()+
    (case when invite_group is null then interval '1 day' else interval '15 minutes' end) then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(coalesce(invite_group::text,'normal'),9012));
  if invite_group is null and (select count(*) from riders.users where smoke_group is null)>=200 then return; end if;
  if invite_group is not null and (select count(*) from riders.users where smoke_group=invite_group)>=4 then return; end if;
  insert into riders.used_invites(jti_hash,expires_at) values(invite_hash,invite_exp)
    on conflict(jti_hash) do nothing returning jti_hash into consumed;
  if consumed is null then return; end if;
  insert into riders.users(id,name,smoke_group,purge_after) values(new_id,rider_name,invite_group,
    case when invite_group is null then null else invite_exp end);
  insert into riders.sessions(token_hash,user_id,expires_at) values(bearer_hash,new_id,
    case when invite_group is null then now()+interval '180 days' else invite_exp end);
  return query select new_id,rider_name;
end $$;

create or replace function riders.start_call(cid text, caller uuid, callee uuid, modality text, call_offer jsonb)
returns setof riders.calls language plpgsql set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(caller,callee)::text,9923));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(greatest(caller,callee)::text,9923));
  if not exists(select 1 from riders.users recipient join riders.users sender
      on sender.smoke_group is not distinct from recipient.smoke_group
      where recipient.id=callee and sender.id=caller
        and (recipient.purge_after is null or recipient.purge_after>now())
        and (sender.purge_after is null or sender.purge_after>now()))
    or exists(select 1 from riders.calls c where
      (c.caller_id in(caller,callee) or c.callee_id in(caller,callee))
      and ((c.status='ringing' and c.expires_at>now())
           or (c.status='connected' and c.updated_at>now()-interval '6 hours'))) then
    return;
  end if;
  return query insert into riders.calls(id,caller_id,callee_id,kind,offer)
    values(cid,caller,callee,modality,call_offer) returning *;
end $$;

-- Smoke accounts cannot authenticate after expiration and are removed by the next maintenance.
create or replace function riders.purge_expired_smoke() returns void language plpgsql set search_path='' as $$
declare expired uuid[];
begin
  select array(select u.id from riders.users u where u.smoke_group is not null and u.purge_after<=now()
    order by u.purge_after limit 100) into expired;
  delete from riders.messages m where m.sender_id=any(expired) or m.recipient_id=any(expired);
  delete from riders.calls c where c.caller_id=any(expired) or c.callee_id=any(expired);
  delete from riders.users u where u.id=any(expired) and u.smoke_group is not null and u.purge_after<=now();
  delete from riders.used_invites i where i.jti_hash in (
    select jti_hash from riders.used_invites where expires_at<=now()-interval '1 hour' limit 500
  );
end $$;

revoke all on function riders.redeem_invite(uuid,text,text,text,timestamptz,uuid) from public;
revoke all on function riders.start_call(text,uuid,uuid,text,jsonb) from public;
revoke all on function riders.purge_expired_smoke() from public;
commit;
