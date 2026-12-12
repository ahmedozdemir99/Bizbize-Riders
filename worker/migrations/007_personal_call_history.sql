-- Riders Neon only; additive, repeatable, and never deletes shared call rows.
begin;
create table if not exists riders.hidden_call_history (
  user_id uuid not null references riders.users(id) on delete cascade,
  call_id text not null references riders.calls(id) on delete cascade,
  primary key(user_id,call_id)
);
create index if not exists riders_hidden_call_history_call on riders.hidden_call_history(call_id);
revoke all on table riders.hidden_call_history from public;
commit;
