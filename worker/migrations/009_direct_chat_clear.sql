-- Per-user history cutoff; does not delete messages or affect the other participant.
create table if not exists riders.direct_chat_clears (
 user_id uuid not null references riders.users(id) on delete cascade,
 peer_id uuid not null references riders.users(id) on delete cascade,
 cleared_at timestamptz not null,
 primary key (user_id,peer_id),
 check (user_id<>peer_id)
);
