-- Ephemeral 4-seat WebRTC signaling. Only an accepted member can hold a seat.
begin;
create table if not exists riders.ride_video_seats (
  group_id uuid not null,
  user_id uuid not null unique,
  id uuid primary key,
  joined_at timestamptz not null default clock_timestamp(),
  seen_at timestamptz not null default clock_timestamp(),
  unique(group_id,id),
  foreign key(group_id,user_id) references riders.ride_group_members(group_id,user_id) on delete cascade
);
create index if not exists ride_video_seats_seen on riders.ride_video_seats(seen_at);
create table if not exists riders.ride_video_signals (
  seq bigint generated always as identity primary key,
  group_id uuid not null,
  from_id uuid not null,
  to_id uuid not null,
  nonce uuid not null,
  data jsonb not null,
  sent_at timestamptz not null default clock_timestamp(),
  check(from_id<>to_id),
  unique(from_id,nonce),
  foreign key(group_id,from_id) references riders.ride_video_seats(group_id,id) on delete cascade,
  foreign key(group_id,to_id) references riders.ride_video_seats(group_id,id) on delete cascade
);
create index if not exists ride_video_signals_inbox on riders.ride_video_signals(to_id,seq);
create index if not exists ride_video_signals_age on riders.ride_video_signals(sent_at);
create or replace function riders.join_ride_video(gid uuid, uid uuid, ticket uuid)
returns text language plpgsql security invoker set search_path=pg_catalog,riders as $$
declare existing uuid;
begin
  perform 1 from riders.users u where u.id=uid for update;
  if not found then return 'not_found'; end if;
  perform 1 from riders.ride_groups g where g.id=gid and g.archived_at is null for update;
  if not found or not exists(select 1 from riders.ride_group_members m where m.group_id=gid and m.user_id=uid)
     then return 'not_found'; end if;
  delete from riders.ride_video_seats s where (s.group_id=gid or s.user_id=uid)
    and s.seen_at<clock_timestamp()-interval '35 seconds';
  select s.id into existing from riders.ride_video_seats s where s.user_id=uid;
  if existing is not null then
    if exists(select 1 from riders.ride_video_seats s where s.user_id=uid and s.id=ticket and s.group_id=gid) then return 'ok'; end if;
    return 'video_already_joined';
  end if;
  if (select count(*) from riders.ride_video_seats s where s.group_id=gid)>=4 then return 'video_full'; end if;
  insert into riders.ride_video_seats(group_id,user_id,id) values(gid,uid,ticket)
    on conflict(id) do nothing;
  if not found then return 'video_unavailable'; end if;
  return 'ok';
end $$;
revoke all on table riders.ride_video_seats,riders.ride_video_signals from public;
revoke all on function riders.join_ride_video(uuid,uuid,uuid) from public;
commit;
