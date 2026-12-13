-- Isolated Riders storage. Voice data follows the original group's message lifetime.
begin;
create table if not exists riders.ride_group_voice_messages (
  message_id uuid primary key references riders.ride_group_messages(id) on delete cascade,
  uploader_id uuid not null references riders.users(id) on delete cascade,
  media_type text not null check(media_type in ('audio/webm','audio/mp4','audio/ogg')),
  duration_ms int not null check(duration_ms between 1 and 30000),
  payload bytea not null check(octet_length(payload) between 1 and 524288),
  byte_count int generated always as (octet_length(payload)) stored
);
create index if not exists ride_group_voice_by_uploader on riders.ride_group_voice_messages(uploader_id);
revoke all on table riders.ride_group_voice_messages from public;
create or replace function riders.send_ride_group_voice(
  mid uuid,gid uuid,actor uuid,marker text,media text,elapsed int,b64 text,replied uuid default null
) returns text language plpgsql security invoker set search_path=pg_catalog,riders as $$
declare bin bytea; joined timestamptz;
begin
  select mem.joined_at into joined from riders.ride_groups g
    join riders.ride_group_members mem on mem.group_id=g.id and mem.user_id=actor
    where g.id=gid and g.archived_at is null for share of g,mem;
  if not found then return 'group_not_available'; end if;

  bin:=decode(b64,'base64');
  if octet_length(bin) not between 1 and 524288 or elapsed is null or elapsed not between 1 and 30000
      or media is null or media not in ('audio/webm','audio/mp4','audio/ogg') then return 'invalid_group_voice'; end if;
  -- Serialize voice writes so parallel requests cannot exceed private pilot quotas.
  perform pg_advisory_xact_lock(2762739618);
  if exists(select 1 from riders.ride_group_messages m join riders.ride_group_voice_messages a on a.message_id=m.id
      where m.id=mid and m.group_id=gid and m.sender_id=actor and m.created_at>=joined
        and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=m.id and h.user_id=actor)) then return 'ok'; end if;

  if replied is not null and not exists(select 1 from riders.ride_group_messages m
    where m.id=replied and m.group_id=gid and m.created_at>=joined
    and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=m.id and h.user_id=actor))
    then return 'group_message_not_available'; end if;

  if (select coalesce(sum(a.byte_count),0) from riders.ride_group_voice_messages a where a.uploader_id=actor)+octet_length(bin)>10485760
    or (select coalesce(sum(a.byte_count),0) from riders.ride_group_voice_messages a)+octet_length(bin)>41943040
    then return 'group_voice_quota'; end if;

  insert into riders.ride_group_messages(id,group_id,sender_id,body,reply_to)
    values(mid,gid,actor,marker,replied) on conflict(id) do nothing;
  if not found then return 'group_voice_not_available'; end if;
  insert into riders.ride_group_voice_messages(message_id,uploader_id,media_type,duration_ms,payload)
    values(mid,actor,media,elapsed,bin);
  return 'ok';
end $$;
revoke all on function riders.send_ride_group_voice(uuid,uuid,uuid,text,text,int,text,uuid) from public;
commit;
