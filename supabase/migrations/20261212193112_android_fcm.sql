-- Apply after web push. Retains subscriptions, delivery leases and all web defaults.
alter table public.push_subscriptions add column if not exists transport text not null default 'web';
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid='public.push_subscriptions'::regclass and conname='riders_valid_push_transport'
  ) then
    alter table public.push_subscriptions add constraint riders_valid_push_transport check (
      (transport='web' and endpoint like 'https://%')
      or
      (transport='fcm' and length(endpoint) between 24 and 1028 and endpoint ~ '^fcm:[A-Za-z0-9_:-]+$' and p256dh='' and auth='' and cardinality(group_ids)=0)
    );
  end if;
end $$;
revoke all on public.push_subscriptions from public, anon, authenticated;

-- Serialize registrations per authenticated owner; never transfer an existing token.
-- The Edge Function supplies the owner only after verifying its session JWT with Auth.
create or replace function public.riders_register_android_push(owner_uid uuid, target text, blocked text[])
returns uuid language plpgsql security invoker set search_path = '' as $$
declare selected_id uuid; selected_owner uuid;
begin
  if owner_uid is null or target is null or length(target) not between 24 and 1028 or target !~ '^fcm:[A-Za-z0-9_:-]+$' or blocked is null or cardinality(blocked)>100 then
    raise exception using message='invalid_android_subscription',errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_uid::text, 17439));
  select s.id,s.user_id into selected_id,selected_owner
    from public.push_subscriptions as s where s.endpoint=target and s.transport='fcm';
  if selected_id is not null then
    if selected_owner<>owner_uid then
      raise exception using message='subscription_owned_by_another_user',errcode='23505';
    end if;
    update public.push_subscriptions set blocked_ids=blocked,updated_at=now()
      where id=selected_id and user_id=owner_uid and transport='fcm';
    if found then return selected_id; end if;
  end if;
  if (select count(*) from public.push_subscriptions where user_id=owner_uid and transport='fcm')>=5 then
    raise exception using message='subscription_limit',errcode='P0001';
  end if;
  insert into public.push_subscriptions(user_id,endpoint,p256dh,auth,transport,blocked_ids)
    values(owner_uid,target,'','','fcm',blocked)
    on conflict(endpoint) do nothing returning id into selected_id;
  if selected_id is null then
    raise exception using message='subscription_owned_by_another_user',errcode='23505';
  end if;
  return selected_id;
end $$;
revoke all on function public.riders_register_android_push(uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.riders_register_android_push(uuid,text,text[]) to service_role;

-- Stop ringing on the recipient's other Android devices after an authenticated accept.
create or replace function public.riders_enqueue_android_accepted() returns trigger language plpgsql security definer
set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is not null and actor::text=new.callee_id and old.status='ringing' and new.status='connected' then
    insert into public.push_outbox(source_table,source_id,event_type,actor_uid,expires_at)
    values('calls',new.id::text,'android-call-accepted',actor,now()+interval '2 minutes') on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function public.riders_enqueue_android_accepted() from public,anon,authenticated;
drop trigger if exists riders_android_call_accepted on public.calls;
create trigger riders_android_call_accepted after update on public.calls
  for each row execute function public.riders_enqueue_android_accepted();
