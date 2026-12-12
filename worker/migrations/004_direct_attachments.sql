-- Isolated Riders database. Adds only direct attachments; no other application storage.
begin;
create table if not exists riders.direct_attachments (
  id uuid primary key references riders.messages(id) on delete cascade,
  uploader_id uuid not null references riders.users(id) on delete cascade,
  label text not null check(length(label) between 1 and 120),
  media_type text not null check(length(media_type) between 1 and 64),
  payload bytea not null check(octet_length(payload) between 1 and 4194304),
  byte_count int generated always as (octet_length(payload)) stored
);
create index if not exists direct_attachments_uploader on riders.direct_attachments(uploader_id);
revoke all on table riders.direct_attachments from public;
create or replace function riders.attach_direct_message(mid uuid, actor uuid, recipient uuid, label text, media_type text, payload_b64 text)
returns setof riders.messages language plpgsql security invoker set search_path=pg_catalog,riders as $$
declare bin bytea;
begin
  bin:=decode(payload_b64,'base64');
  if octet_length(bin) not between 1 and 4194304 then return; end if;
  perform pg_advisory_xact_lock(2762739617);
  if not exists (select 1 from riders.users a join riders.users u on a.smoke_group is not distinct from u.smoke_group
    where a.id=actor and u.id=recipient and actor<>recipient and (u.purge_after is null or u.purge_after>now()))
    or (select coalesce(sum(d.byte_count),0) from riders.direct_attachments d where d.uploader_id=actor)+octet_length(bin)>26214400
    or (select coalesce(sum(d.byte_count),0) from riders.direct_attachments d)+octet_length(bin)>157286400 then return; end if;
  insert into riders.messages(id,sender_id,recipient_id,body) values(mid,actor,recipient,'[Riders eki] ' || label);
  insert into riders.direct_attachments(id,uploader_id,label,media_type,payload) values(mid,actor,label,media_type,bin);
  return query select m.* from riders.messages m where m.id=mid;
end $$;
revoke all on function riders.attach_direct_message(uuid,uuid,uuid,text,text,text) from public;
commit;
