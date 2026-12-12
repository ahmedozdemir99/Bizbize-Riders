-- Latest point only, time-limited and never publicly accessible.
begin;
create table if not exists riders.live_location (
  id uuid primary key,
  sender_id uuid not null references riders.users(id) on delete cascade,
  recipient_id uuid not null references riders.users(id) on delete cascade,
  latitude double precision not null check(latitude between -90 and 90),
  longitude double precision not null check(longitude between -180 and 180),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '15 minutes'),
  unique(sender_id,recipient_id),
  check(sender_id<>recipient_id)
);
create index if not exists riders_live_location_expiry on riders.live_location(expires_at);
revoke all on table riders.live_location from public;
commit;
