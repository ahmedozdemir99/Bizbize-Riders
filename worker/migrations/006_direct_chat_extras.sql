-- Riders Neon only. Additive; existing direct conversations remain untouched.
begin;
alter table riders.messages add column if not exists read_by_recipient boolean not null default false;
alter table riders.messages add column if not exists reply_to uuid references riders.messages(id) on delete set null;
create table if not exists riders.direct_reactions (
  message_id uuid not null references riders.messages(id) on delete cascade,
  user_id uuid not null references riders.users(id) on delete cascade,
  emoji text not null check(emoji in ('👍','❤️','😂','😮','😢','🙏')),
  primary key(message_id,user_id)
);
revoke all on table riders.direct_reactions from public;
commit;
