import {first,type Database} from './db';
export const commandPortalOrigin='https://dijital-evren.pages.dev';
export const commandUpcoming='/v1/command/upcoming';
export const commandLink='/v1/command/link';

export async function issueCommandLink(db:Database,userId:string,tokenHash:string) {
 return first(db.query(`insert into riders.command_upcoming_links(user_id,token_hash,expires_at)
  values($1,$2,now()+interval '60 days')
  on conflict(user_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at
  returning user_id`,[userId,tokenHash]));
}
export async function linkedUpcoming(db:Database,tokenHash:string) {
 return first(db.query(`select to_char(upcoming.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "startsAt"
   from riders.command_upcoming_links l join riders.users u on u.id=l.user_id
   left join lateral (
    select meeting.starts_at from riders.ride_group_members member
    join riders.ride_groups rg on rg.id=member.group_id and rg.archived_at is null
    join riders.ride_meetups meeting on meeting.group_id=member.group_id and meeting.starts_at>now()
    where member.user_id=l.user_id and not exists(select 1 from riders.ride_meetup_attendance a
      where a.group_id=member.group_id and a.user_id=l.user_id and not a.going)
    order by meeting.starts_at limit 1
   ) upcoming on true
   where l.token_hash=$1 and l.expires_at>now() and (u.purge_after is null or u.purge_after>now())`,[tokenHash]));
}
export async function unlinkCommand(db:Database,key:string,by:'user'|'token') {
 return db.query(by==='user'?'delete from riders.command_upcoming_links where user_id=$1':'delete from riders.command_upcoming_links where token_hash=$1',[key]);
}
