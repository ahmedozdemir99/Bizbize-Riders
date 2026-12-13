import {first,rateLimit,type Database,type Row} from './db';

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fresh="seen_at >= clock_timestamp()-interval '35 seconds'";
const liveGroup='exists(select 1 from riders.ride_groups g where g.id=$1 and g.archived_at is null)';
export const groupVideoRoute=/^\/v1\/ride-groups\/([a-f0-9-]{36})\/video(?:\/(join|poll|signal|leave))?$/i;
type Validate=(body:Row)=>unknown;
export async function groupVideo(
 db:Database,uid:string,gid:string,action:string,method:string,read:()=>Promise<Row>,validate:Validate
):Promise<[number,Row]> {
 const fail=(status:number,error:string):[number,Row]=>[status,{error}];
 if(!uuid.test(gid))return fail(404,'not_found');
 if(action===''&&method==='GET'){
   const row=await first(db.query(`select (
     select count(*)::int from riders.ride_video_seats where group_id=$1 and ${fresh}
   ) as count where ${liveGroup} and exists(select 1 from riders.ride_group_members where group_id=$1 and user_id=$2)`,[gid,uid]));
   return row?[200,row]:fail(404,'not_found');
 }
 if(!action||method!=='POST')return fail(404,'not_found');
 const body=await read(),seat=body.seat;
 if(typeof seat!=='string'||!uuid.test(seat))return fail(400,'invalid_video_seat');
 if(action==='join'){
   if(!await rateLimit(db,'video-join:'+uid,10))return fail(429,'rate_limited');
   const row=await first(db.query('select riders.join_ride_video($1,$2,$3) as result',[gid,uid,seat]));
   return row?.result==='ok'?[200,{ok:true}]:fail(row?.result==='not_found'?404:409,row?.result||'video_unavailable');
 }
 if(action==='leave'){
   await db.query('delete from riders.ride_video_seats where group_id=$1 and user_id=$2 and id=$3',[gid,uid,seat]);
   return [200,{ok:true}];
 }
 if(action==='poll'){
   const after=body.after??0;
   if(typeof after!=='number'||!Number.isSafeInteger(after)||after<0)return fail(400,'invalid_video_cursor');
   const poll=await first(db.query(`with own as (
     update riders.ride_video_seats set seen_at=clock_timestamp()
     where group_id=$1 and user_id=$2 and id=$3 and ${fresh} and ${liveGroup} returning id
   ) select
     (select coalesce(jsonb_agg(m order by m.slot,m.id),'[]'::jsonb) from
       (select s.id,u.name,s.joined_at as slot from riders.ride_video_seats s join riders.users u on u.id=s.user_id
        where s.group_id=$1 and s.${fresh} and (u.purge_after is null or u.purge_after>clock_timestamp())) m) as members,
     (select coalesce(jsonb_agg(v order by v.seq),'[]'::jsonb) from
       (select seq,from_id as "fromId",data from riders.ride_video_signals
        where to_id=$3 and seq>$4 and sent_at>clock_timestamp()-interval '90 seconds'
        order by seq limit 100) v) as signals
     from own`,[gid,uid,seat,after]));
   return poll?[200,poll]:fail(404,'video_ended');
 }
 if(action==='signal'){
   const {to,nonce}=body;
   if(typeof to!=='string'||!uuid.test(to)||to===seat||typeof nonce!=='string'||!uuid.test(nonce))
     return fail(400,'invalid_video_signal');
   const data=validate(body);
   if(!data)return fail(400,'invalid_video_signal');
   if(!await rateLimit(db,'video-signal:'+uid,160))return fail(429,'rate_limited');
   const row=await first(db.query(`with pair as (
     select a.id as source,b.id as dest from riders.ride_video_seats a join riders.ride_video_seats b
       on a.group_id=b.group_id where a.group_id=$1 and a.user_id=$2 and a.id=$3 and b.id=$4
       and a.${fresh} and b.${fresh} and ${liveGroup} for key share of a,b
   ), sent as (
     insert into riders.ride_video_signals(group_id,from_id,to_id,nonce,data)
       select $1,source,dest,$5,$6::jsonb from pair on conflict(from_id,nonce) do nothing returning seq
   ) select source from pair`,[gid,uid,seat,to,nonce,JSON.stringify(data)]));
   return row?[200,{ok:true}]:fail(404,'video_peer_left');
 }
 return fail(404,'not_found');
}

export async function cleanGroupVideo(db:Database) {
 await db.query(`delete from riders.ride_video_seats where id in (
   select id from riders.ride_video_seats where seen_at<clock_timestamp()-interval '35 seconds' limit 100)
 `);
 await db.query(`delete from riders.ride_video_signals where seq in (
   select seq from riders.ride_video_signals where sent_at<clock_timestamp()-interval '90 seconds' limit 1000)
 `);
}
