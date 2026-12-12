import {first,rateLimit,type Database,type Row} from './db';

const iso=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const unavailable:[number,Row]=[404,{error:'group_not_available'}];
const conflict:[number,Row]=[409,{error:'meetup_changed_or_finished'}];
const validRev=(value:unknown,minimum:number)=>typeof value==='number'&&Number.isInteger(value)&&value>=minimum&&value<2147483647;

export async function meetupRequest(db:Database,uid:string,groupId:string,action:string,method:string,read:()=>Promise<Row>):Promise<[number,Row]|null> {
  if(action==='meetup'&&method==='GET'){
    const row=await first(db.query(`select m.group_id as "meetupId",
      to_char(m.starts_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "startsAt",
      m.meeting_point as "meetingPoint",m.route,m.revision,
      coalesce(a.going,false) as going,
      (select count(*)::int from riders.ride_meetup_attendance t where t.group_id=m.group_id and t.going) as "attendeeCount"
      from riders.ride_groups g join riders.ride_group_members gm on gm.group_id=g.id
      left join riders.ride_meetups m on m.group_id=g.id
      left join riders.ride_meetup_attendance a on a.group_id=g.id and a.user_id=gm.user_id
      where g.id=$1 and gm.user_id=$2 and g.archived_at is null`,[groupId,uid]));
    if(!row)return unavailable;
    const {meetupId,...meetup}=row;
    return [200,{meetup:meetupId?meetup:null}];
  }
  if(action==='meetup'&&method==='POST'){
    const body=await read();
    const owner=await first(db.query('select 1 from riders.ride_groups where id=$1 and owner_id=$2 and archived_at is null',[groupId,uid]));
    if(!owner)return unavailable;
    const startsAt=typeof body.startsAt==='string'?body.startsAt:'';
    const time=iso.test(startsAt)?Date.parse(startsAt):NaN;
    const now=Date.now();
    const meetingPoint=typeof body.meetingPoint==='string'?body.meetingPoint.trim():'';
    const route=typeof body.route==='string'?body.route.trim():'';
    if(!validRev(body.revision,0)||!Number.isFinite(time)||new Date(time).toISOString()!==startsAt||time<=now||time>now+366*86400000||
      meetingPoint.length<2||meetingPoint.length>180||/[\u0000-\u001f\u007f]/.test(meetingPoint)||
      route.length<2||route.length>1200||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(route))return [400,{error:'invalid_meetup'}];
    if(!await rateLimit(db,'ride-meetup-edit:'+uid,12))return [429,{error:'rate_limited'}];
    const saved=await first(db.query(`with owner as (
      select id from riders.ride_groups where id=$1 and owner_id=$2 and archived_at is null for share
    )
    insert into riders.ride_meetups(group_id,starts_at,meeting_point,route)
      select id,$3::timestamptz,$4,$5 from owner
      where $6::int=0 or exists(select 1 from riders.ride_meetups where group_id=owner.id and revision=$6)
    on conflict(group_id) do update set starts_at=excluded.starts_at,meeting_point=excluded.meeting_point,
      route=excluded.route,revision=ride_meetups.revision+1 where ride_meetups.revision=$6
    returning revision`,[groupId,uid,startsAt,meetingPoint,route,body.revision]));
    return saved?[200,{ok:true,revision:saved.revision}]:conflict;
  }
  if(action==='meetup-rsvp'&&method==='POST'){
    const body=await read();
    const member=await first(db.query(`select 1 from riders.ride_group_members gm join riders.ride_groups g on g.id=gm.group_id
      where g.id=$1 and gm.user_id=$2 and g.archived_at is null`,[groupId,uid]));
    if(!member)return unavailable;
    if(!validRev(body.revision,1)||typeof body.going!=='boolean')return [400,{error:'invalid_rsvp'}];
    if(!await rateLimit(db,'ride-meetup-rsvp:'+uid,24))return [429,{error:'rate_limited'}];
    const saved=await first(db.query(`with active as (
      select g.id from riders.ride_groups g join riders.ride_group_members gm on gm.group_id=g.id
      join riders.ride_meetups m on m.group_id=g.id
      where g.id=$1 and g.archived_at is null and gm.user_id=$2 and m.revision=$3
        and m.starts_at>now() for share of g,gm,m
    )
    insert into riders.ride_meetup_attendance(group_id,user_id,going)
      select id,$2,$4 from active
      on conflict(group_id,user_id) do update set going=excluded.going returning going`,[groupId,uid,body.revision,body.going]));
    return saved?[200,{ok:true,going:saved.going}]:conflict;
  }
  return null;
}
