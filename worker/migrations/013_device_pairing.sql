begin;
create table if not exists riders.device_pairing (
 user_id uuid primary key references riders.users(id) on delete cascade,
 source_hash text not null references riders.sessions(token_hash) on delete cascade,
 code_hash text unique not null check (code_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null
);
revoke all on table riders.device_pairing from public;
commit;
