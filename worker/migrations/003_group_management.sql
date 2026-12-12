-- Reversible group archive; no chat or member data deleted by archive.
begin;
alter table riders.ride_groups add column if not exists archived_at timestamptz;
create or replace function riders.create_ride_group(gid uuid, uid uuid, group_name text)
returns uuid language plpgsql security invoker set search_path=pg_catalog,riders as $$
begin
  perform 1 from riders.users where id=uid for update;
  if not found or (select count(*) from riders.ride_groups where owner_id=uid and archived_at is null)>=20 then return null; end if;
  insert into riders.ride_groups(id,owner_id,name) values(gid,uid,group_name);
  insert into riders.ride_group_members(group_id,user_id) values(gid,uid);
  return gid;
end $$;

create or replace function riders.invite_ride_group(gid uuid, uid uuid, target uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,riders as $$
begin
  perform 1 from riders.ride_groups where id=gid and owner_id=uid and archived_at is null for update;
  if not found or uid=target or not exists(
    select 1 from riders.users actor join riders.users recipient on actor.smoke_group is not distinct from recipient.smoke_group
    where actor.id=uid and recipient.id=target and (recipient.purge_after is null or recipient.purge_after>now())
  ) or exists(select 1 from riders.ride_group_members where group_id=gid and user_id=target)
    or (select count(*) from riders.ride_group_members where group_id=gid)
       + (select count(*) from riders.ride_group_invites where group_id=gid and expires_at>now() and user_id<>target)>=24
    then return false; end if;
  insert into riders.ride_group_invites(group_id,user_id) values(gid,target)
    on conflict(group_id,user_id) do update set expires_at=excluded.expires_at;
  return true;
end $$;

create or replace function riders.answer_ride_group_invite(gid uuid, uid uuid, accept_invite boolean)
returns boolean language plpgsql security invoker set search_path=pg_catalog,riders as $$
declare joined bigint;
begin
  perform 1 from riders.users where id=uid for update;
  perform 1 from riders.ride_groups g join riders.users actor on actor.id=g.owner_id
    join riders.users recipient on recipient.id=uid and actor.smoke_group is not distinct from recipient.smoke_group
    where g.id=gid and g.archived_at is null for update of g;
  if not found then return false; end if;
  if accept_invite then
    select count(*) into joined from riders.ride_group_members where user_id=uid;
    if joined>=50 then return false; end if;
  end if;
  delete from riders.ride_group_invites where group_id=gid and user_id=uid and expires_at>now();
  if not found then return false; end if;
  if accept_invite then
    insert into riders.ride_group_members(group_id,user_id) values(gid,uid) on conflict do nothing;
  end if;
  return true;
end $$;

create or replace function riders.restore_ride_group(gid uuid, uid uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,riders as $$
begin
  perform 1 from riders.users where id=uid for update;
  if not found or (select count(*) from riders.ride_groups where owner_id=uid and archived_at is null)>=20 then return false; end if;
  update riders.ride_groups set archived_at=null where id=gid and owner_id=uid and archived_at is not null;
  return found;
end $$;
revoke all on function riders.restore_ride_group(uuid,uuid) from public;
commit;
