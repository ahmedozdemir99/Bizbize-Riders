-- Apply in the isolated Riders database only. This migration is repeatable.
begin;
create schema if not exists riders;
revoke all on schema riders from public;
create table if not exists riders.users (
  id uuid primary key,
  name text not null check (char_length(name) between 2 and 48),
  created_at timestamptz not null default now()
);
create table if not exists riders.sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid not null references riders.users(id) on delete cascade,
  expires_at timestamptz not null default (now()+interval '180 days')
);
create index if not exists riders_session_expiry on riders.sessions(expires_at);
create table if not exists riders.messages (
  id uuid primary key, sender_id uuid not null references riders.users(id), recipient_id uuid not null references riders.users(id),
  body text not null check (char_length(body) between 1 and 4000), created_at timestamptz not null default now(),
  check(sender_id<>recipient_id)
);
create index if not exists riders_message_pair on riders.messages(sender_id,recipient_id,created_at desc,id desc);
create table if not exists riders.calls (
  id text primary key check (id ~ '^call_[0-9a-f-]{36}$'),
  caller_id uuid not null references riders.users(id), callee_id uuid not null references riders.users(id),
  kind text not null check(kind in ('audio','video')),
  status text not null default 'ringing' check(status in ('ringing','connected','rejected','ended')),
  offer jsonb not null, answer jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default(now()+interval '45 seconds'),
  check(caller_id<>callee_id)
);
create index if not exists riders_calls_caller on riders.calls(caller_id,created_at desc);
create index if not exists riders_calls_callee on riders.calls(callee_id,created_at desc);
create table if not exists riders.signals (
  id bigint generated always as identity primary key, call_id text not null references riders.calls(id) on delete cascade,
  sender_id uuid not null references riders.users(id),
  candidate jsonb not null, created_at timestamptz not null default now()
);
create index if not exists riders_signal_call on riders.signals(call_id,id);
create table if not exists riders.subscriptions (
  id uuid primary key, user_id uuid not null references riders.users(id) on delete cascade,
  transport text not null check(transport in ('web','fcm')),
  address text not null unique check(length(address)<=2048), p256dh text, auth text,
  blocked_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);
create index if not exists riders_subscriptions_owner on riders.subscriptions(user_id);
create table if not exists riders.rate_limits (
  rate_key text primary key, minute timestamptz not null, count integer not null
);
create table if not exists riders.outbox (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references riders.subscriptions(id) on delete cascade,
  event_id text not null,
  recipient_id uuid not null references riders.users(id) on delete cascade,
  actor_id uuid not null references riders.users(id) on delete cascade,
  payload jsonb not null, expiry timestamptz not null, attempt integer not null default 0,
  available_at timestamptz not null default now(), lease_until timestamptz, delivered boolean not null default false,
  unique(subscription_id,event_id)
);
create index if not exists riders_outbox_due on riders.outbox(available_at) where not delivered;

create or replace function riders.add_subscription(uid uuid, new_id uuid, medium text, endpoint text,
  key_p256dh text, key_auth text, blocked uuid[]) returns uuid
language plpgsql set search_path='' as $$
declare old_owner uuid; old_id uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,4887));
  select s.user_id,s.id into old_owner,old_id from riders.subscriptions s where s.address=endpoint;
  if old_owner is not null and old_owner<>uid then
    return null;
  end if;
  if old_id is not null then
    update riders.subscriptions set p256dh=key_p256dh,auth=key_auth,blocked_ids=blocked,updated_at=now()
      where id=old_id and user_id=uid and transport=medium;
    if found then return old_id; end if;
    return null;
  end if;
  if (select count(*) from riders.subscriptions s where s.user_id=uid and s.transport=medium)>=5 then
    return null;
  end if;
  insert into riders.subscriptions(id,user_id,transport,address,p256dh,auth,blocked_ids)
    values(new_id,uid,medium,endpoint,key_p256dh,key_auth,blocked)
    on conflict(address) do nothing returning id into old_id;
  return old_id;
end $$;

create or replace function riders.start_call(cid text, caller uuid, callee uuid, modality text, call_offer jsonb)
returns setof riders.calls language plpgsql set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(least(caller,callee)::text,9923));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(greatest(caller,callee)::text,9923));
  if not exists(select 1 from riders.users u where u.id=callee)
    or exists(select 1 from riders.calls c where
      (c.caller_id in(caller,callee) or c.callee_id in(caller,callee))
      and ((c.status='ringing' and c.expires_at>now())
           or (c.status='connected' and c.updated_at>now()-interval '6 hours'))) then
    return;
  end if;
  return query insert into riders.calls(id,caller_id,callee_id,kind,offer)
    values(cid,caller,callee,modality,call_offer) returning *;
end $$;

-- Queue rows are inserted atomically with the underlying message/call.
-- Never include a message preview, SDP, user name, or token in notifications.
create or replace function riders.enqueue_event() returns trigger
language plpgsql set search_path='' as $$
declare
  target_id uuid; actor uuid; key text; until_at timestamptz; immutable_event_at timestamptz;
  event_payload jsonb;
begin
  if tg_table_name='messages' then
    target_id:=new.recipient_id; actor:=new.sender_id;
    key:='message:'||new.id::text; until_at:=new.created_at+interval '24 hours'; immutable_event_at:=new.created_at;
    event_payload:=jsonb_build_object('type','message','title','BizBize Riders','body','Yeni mesajınız var.',
      'chatId','dm_'||least(actor,target_id)::text||'_'||greatest(actor,target_id)::text);
  elsif tg_op='INSERT' then
    target_id:=new.callee_id; actor:=new.caller_id;
    key:='call:'||new.id; until_at:=new.expires_at; immutable_event_at:=new.created_at;
    event_payload:=jsonb_build_object('type','call','callId',new.id,
      'title',case new.kind when 'video' then 'Gelen görüntülü arama' else 'Gelen sesli arama' end,
      'body','Bir sürücü sizi arıyor.');
  elsif old.status='ringing' and new.status in('connected','rejected','ended') then
    target_id:=new.callee_id; actor:=new.caller_id;
    key:='call-ended:'||new.id; until_at:=new.updated_at+interval '2 minutes'; immutable_event_at:=new.updated_at;
    event_payload:=jsonb_build_object('type','call-ended','callId',new.id,'title','Arama kapandı',
      'body','Arama artık açık değil.');
  else return new; end if;

  event_payload:=event_payload||jsonb_build_object('eventId',key,
    'eventAt',floor(extract(epoch from immutable_event_at)*1000)::bigint,
    'expiresAt',floor(extract(epoch from until_at)*1000)::bigint);
  insert into riders.outbox(subscription_id,event_id,recipient_id,actor_id,payload,expiry)
    select s.id,key,target_id,actor,event_payload,until_at
    from riders.subscriptions s where s.user_id=target_id and not(actor=any(s.blocked_ids))
    on conflict(subscription_id,event_id) do nothing;
  return new;
end $$;
drop trigger if exists riders_message_push on riders.messages;
create trigger riders_message_push after insert on riders.messages for each row execute function riders.enqueue_event();
drop trigger if exists riders_call_push on riders.calls;
create trigger riders_call_push after insert or update on riders.calls for each row execute function riders.enqueue_event();
revoke all on all tables in schema riders from public;
revoke all on all sequences in schema riders from public;
revoke all on all functions in schema riders from public;
commit;
