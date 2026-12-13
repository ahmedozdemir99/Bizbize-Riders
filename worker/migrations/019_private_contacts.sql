begin;
create table if not exists riders.contact_pairs(
  low_id uuid not null references riders.users(id) on delete cascade,
  high_id uuid not null references riders.users(id) on delete cascade,
  primary key(low_id,high_id),
  check(low_id<high_id)
);
create table if not exists riders.contact_links(
  digest text primary key check(digest ~ '^[a-f0-9]{64}$'),
  owner_id uuid not null references riders.users(id) on delete cascade,
  expires_at timestamptz not null default (now()+interval '24 hours')
);
create index if not exists riders_contact_links_expiry on riders.contact_links(expires_at);
revoke all on riders.contact_pairs,riders.contact_links from public;

create or replace function riders.can_contact(viewer_id uuid, target_id uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from riders.users a join riders.users b
    on a.smoke_group is not distinct from b.smoke_group
    where a.id=viewer_id and b.id=target_id
    and (b.purge_after is null or b.purge_after>now())
    and (a.id=b.id or a.smoke_group is not null
      or exists(select 1 from riders.contact_pairs p
        where p.low_id=least(a.id,b.id) and p.high_id=greatest(a.id,b.id))
      or exists(select 1 from riders.messages m where (m.sender_id=a.id and m.recipient_id=b.id)
        or (m.sender_id=b.id and m.recipient_id=a.id))
      or exists(select 1 from riders.calls c where (c.caller_id=a.id and c.callee_id=b.id)
        or (c.caller_id=b.id and c.callee_id=a.id))
      or exists(select 1 from riders.live_location l where (l.sender_id=a.id and l.recipient_id=b.id)
        or (l.sender_id=b.id and l.recipient_id=a.id))))
$$;
revoke all on function riders.can_contact(uuid,uuid) from public;
commit;
