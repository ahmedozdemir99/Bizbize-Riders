-- Dedicated, expiring, read-only grant for the next Kortej date in Komuta Merkezi.
create table if not exists riders.command_upcoming_links (
 user_id uuid primary key references riders.users(id) on delete cascade,
 token_hash text unique not null check (token_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null
);
revoke all on table riders.command_upcoming_links from public;
