-- Staged, bounded media. Finalized files are never purged by the staging cleanup.
begin;
create table if not exists riders.ride_group_media (
  id uuid primary key,
  group_id uuid not null references riders.ride_groups(id) on delete cascade,
  uploader_id uuid not null references riders.users(id) on delete cascade,
  message_id uuid unique references riders.ride_group_messages(id) on delete cascade,
  label text not null check(char_length(label) between 3 and 120),
  mime text not null check(char_length(mime) between 3 and 100),
  bytes int not null check(bytes between 1 and 10000000),
  staged_at timestamptz not null default now(),
  check(message_id is null or message_id=id)
);
create index if not exists ride_group_media_by_uploader on riders.ride_group_media(uploader_id);
create index if not exists ride_group_media_expiry on riders.ride_group_media(staged_at) where message_id is null;
create table if not exists riders.ride_group_media_parts (
  media_id uuid not null references riders.ride_group_media(id) on delete cascade,
  part smallint not null check(part between 0 and 9),
  payload bytea not null check(octet_length(payload) between 1 and 1000000),
  primary key(media_id,part)
);
revoke all on riders.ride_group_media,riders.ride_group_media_parts from public;

create or replace function riders.reserve_ride_media(mid uuid,gid uuid,actor uuid,file_label text,media_type text,amount int)
returns text language plpgsql security invoker set search_path=pg_catalog,riders as $$
begin
  perform 1 from riders.ride_groups g join riders.ride_group_members m on m.group_id=g.id and m.user_id=actor
    where g.id=gid and g.archived_at is null for share of g,m;
  if not found then return 'group_media_not_available'; end if;
  if amount is null or amount not between 1 and 10000000 then return 'invalid_group_media'; end if;
  perform pg_advisory_xact_lock(2762739619);
  -- Expired, unfinished uploads only. The payload of accepted messages is kept.
  delete from riders.ride_group_media a where a.message_id is null and a.staged_at<now()-interval '30 minutes';
  if exists(select 1 from riders.ride_group_media a where a.id=mid and a.group_id=gid and a.uploader_id=actor
      and a.label=file_label and a.mime=media_type and a.bytes=amount) then return 'ok'; end if;
  if (select coalesce(sum(a.bytes),0) from riders.ride_group_media a where a.uploader_id=actor)+amount>25000000
    or (select coalesce(sum(a.bytes),0) from riders.ride_group_media a)+amount>80000000
    then return 'group_media_quota'; end if;
  insert into riders.ride_group_media(id,group_id,uploader_id,label,mime,bytes)
    values(mid,gid,actor,file_label,media_type,amount) on conflict(id) do nothing;
  return case when found then 'ok' else 'group_media_not_available' end;
end $$;

create or replace function riders.put_ride_media_part(mid uuid,gid uuid,actor uuid,idx int,b64 text,validated_mime text)
returns text language plpgsql security invoker set search_path=pg_catalog,riders as $$
declare entry riders.ride_group_media%rowtype; bin bytea;
begin
  if idx is null or idx not between 0 and 9 then return 'invalid_group_media'; end if;
  perform 1 from riders.ride_groups g join riders.ride_group_members m on m.group_id=g.id and m.user_id=actor
    where g.id=gid and g.archived_at is null for share of g,m;
  if not found then return 'group_media_not_available'; end if;
  select a.* into entry from riders.ride_group_media a where a.id=mid and a.group_id=gid and a.uploader_id=actor for update;
  if not found or (entry.message_id is null and entry.staged_at<now()-interval '30 minutes') then return 'group_media_not_available'; end if;
  if entry.message_id is not null then return 'ok'; end if;
  if idx*1000000>=entry.bytes or entry.mime is distinct from validated_mime then return 'invalid_group_media'; end if;
  bin:=decode(b64,'base64');
  if octet_length(bin)<>least(1000000,entry.bytes-idx*1000000) then return 'invalid_group_media'; end if;
  insert into riders.ride_group_media_parts(media_id,part,payload) values (mid,idx,bin)
    on conflict(media_id,part) do update set payload=excluded.payload;
  return 'ok';
end $$;

create or replace function riders.finish_ride_media(mid uuid,gid uuid,actor uuid,marker text,replied uuid default null)
returns text language plpgsql security invoker set search_path=pg_catalog,riders as $$
declare joined timestamptz; entry riders.ride_group_media%rowtype; sent bigint; parts int;
begin
  select m.joined_at into joined from riders.ride_groups g join riders.ride_group_members m on m.group_id=g.id and m.user_id=actor
    where g.id=gid and g.archived_at is null for share of g,m;
  if not found then return 'group_media_not_available'; end if;
  select a.* into entry from riders.ride_group_media a where a.id=mid and a.group_id=gid and a.uploader_id=actor for update;
  if not found or (entry.message_id is null and entry.staged_at<now()-interval '30 minutes') then return 'group_media_not_available'; end if;
  if entry.message_id is not null then return 'ok'; end if;
  if replied is not null and not exists(select 1 from riders.ride_group_messages m
    where m.id=replied and m.group_id=gid and m.created_at>=joined
    and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=m.id and h.user_id=actor))
    then return 'group_message_not_available'; end if;
  select coalesce(sum(octet_length(p.payload)),0),count(*)::int into sent,parts
    from riders.ride_group_media_parts p where p.media_id=mid;
  if sent<>entry.bytes or parts<>ceil(entry.bytes/1000000.0)::int then return 'group_media_incomplete'; end if;
  insert into riders.ride_group_messages(id,group_id,sender_id,body,reply_to)
    values(mid,gid,actor,marker,replied) on conflict(id) do nothing;
  if not found then return 'group_media_not_available'; end if;
  update riders.ride_group_media a set message_id=mid where a.id=mid;
  return 'ok';
end $$;

revoke all on function riders.reserve_ride_media(uuid,uuid,uuid,text,text,int) from public;
revoke all on function riders.put_ride_media_part(uuid,uuid,uuid,int,text,text) from public;
revoke all on function riders.finish_ride_media(uuid,uuid,uuid,text,uuid) from public;
commit;
