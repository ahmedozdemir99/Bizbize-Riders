-- Riders-only additive migration. Keep quoted targets in the same group at DB level.
begin;
alter table riders.ride_group_messages add column if not exists reply_to uuid;
create unique index if not exists ride_group_messages_group_id_pair on riders.ride_group_messages(group_id,id);
do $$
begin
  if not exists(select 1 from pg_catalog.pg_constraint
    where conrelid='riders.ride_group_messages'::regclass and conname='ride_group_messages_same_group_reply') then
    alter table riders.ride_group_messages add constraint ride_group_messages_same_group_reply
    foreign key(group_id,reply_to) references riders.ride_group_messages(group_id,id) on delete set null(reply_to);
  end if;
end $$;
create table if not exists riders.ride_group_message_hides (
  message_id uuid not null references riders.ride_group_messages(id) on delete cascade,
  user_id uuid not null references riders.users(id) on delete cascade,
  primary key(message_id,user_id)
);
revoke all on table riders.ride_group_message_hides from public;
commit;
