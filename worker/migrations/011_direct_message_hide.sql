create table if not exists riders.direct_message_hides (
  user_id uuid not null references riders.users(id) on delete cascade,
  message_id uuid not null references riders.messages(id) on delete cascade,
  primary key (user_id,message_id)
);
create index if not exists direct_message_hides_message_idx on riders.direct_message_hides (message_id);
