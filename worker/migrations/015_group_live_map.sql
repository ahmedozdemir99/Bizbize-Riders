begin;
-- Opt-in convoy location: one latest fix per share, never a location history.
-- Physical deletion on membership revocation, group archival/deletion or expiry.
create table if not exists riders.ride_group_live_locations (
  group_id uuid not null,
  user_id uuid not null,
  share_id uuid not null unique,
  plate text check(plate is null or plate ~ '^(0[1-9]|[1-7][0-9]|8[01]) [A-Z]{1,3} [0-9]{2,4}$'),
  latitude double precision check(latitude between -90 and 90),
  longitude double precision check(longitude between -180 and 180),
  accuracy double precision check(accuracy between 0 and 5000),
  captured_at timestamptz,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key(group_id,user_id),
  foreign key(group_id,user_id) references riders.ride_group_members(group_id,user_id) on delete cascade,
  check(expires_at>started_at and expires_at<=started_at+interval '8 hours'),
  check((latitude is null and longitude is null and captured_at is null and accuracy is null) or
        (latitude is not null and longitude is not null and captured_at is not null))
);
create index if not exists ride_group_live_expiry on riders.ride_group_live_locations(expires_at);
revoke all on table riders.ride_group_live_locations from public;
create or replace function riders.clear_archived_group_live_locations()
returns trigger language plpgsql security invoker set search_path=pg_catalog,riders as $$
begin
  if new.archived_at is not null then
    delete from riders.ride_group_live_locations where group_id=new.id;
  end if;
  return new;
end $$;
revoke all on function riders.clear_archived_group_live_locations() from public;
drop trigger if exists clear_archived_group_live_locations on riders.ride_groups;
create trigger clear_archived_group_live_locations after update of archived_at on riders.ride_groups
  for each row when (old.archived_at is distinct from new.archived_at)
  execute function riders.clear_archived_group_live_locations();
commit;
