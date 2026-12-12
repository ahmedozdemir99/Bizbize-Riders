-- Riders Neon only; apply after 003 (004 is independent). Additive and repeatable.
begin;
create table if not exists riders.ride_meetups (
  group_id uuid primary key references riders.ride_groups(id) on delete cascade,
  starts_at timestamptz not null,
  meeting_point text not null check(length(meeting_point) between 2 and 180),
  route text not null check(length(route) between 2 and 1200),
  revision integer not null default 1 check(revision>0)
);
create table if not exists riders.ride_meetup_attendance (
  group_id uuid not null references riders.ride_meetups(group_id) on delete cascade,
  user_id uuid not null,
  going boolean not null,
  primary key(group_id,user_id),
  foreign key(group_id,user_id) references riders.ride_group_members(group_id,user_id) on delete cascade
);
revoke all on table riders.ride_meetups,riders.ride_meetup_attendance from public;
commit;
