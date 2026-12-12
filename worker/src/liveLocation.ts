import {DEFAULT_LIVE_LOCATION_MINUTES,isLiveLocationMinutes} from '../../shared/liveLocationDurations';
import {first,rateLimit,type Database,type Row} from './db';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const time=(column:string)=>`to_char(${column} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const columns=`id,sender_id as "senderId",recipient_id as "recipientId",latitude,longitude,${time('updated_at')} as "updatedAt",${time('expires_at')} as "expiresAt"`;
const validCoord=(n:unknown,inf:number,sup:number)=>typeof n==='number'&&Number.isFinite(n)&&n>=inf&&n<=sup;
const pair=(candidate:unknown,uid:string)=>typeof candidate==='string'&&uuid.test(candidate)&&candidate.toLowerCase()!==uid?candidate.toLowerCase():null;
export async function liveLocationRequest(db:Database,uid:string,path:string,method:string,url:URL,read:()=>Promise<Row>):Promise<[number,Row]|null>{
  if(path==='/v1/live-location'&&method==='GET'){
    const peer=pair(url.searchParams.get('peerId'),uid);
    if(!peer)return [400,{error:'invalid_peer'}];
    const locations=await db.query(`select ${columns} from riders.live_location where expires_at>now()
      and ((sender_id=$1 and recipient_id=$2) or(sender_id=$2 and recipient_id=$1))`,[uid,peer]);
    return [200,{locations}];
  }
  if(path==='/v1/live-location'&&method==='POST'){
    const data=await read();const peer=pair(data.peerId,uid);
    const duration=data.durationMinutes===undefined?DEFAULT_LIVE_LOCATION_MINUTES:data.durationMinutes;
    if(!isLiveLocationMinutes(duration))return [400,{error:'invalid_location_duration'}];
    if(!peer||!validCoord(data.latitude,-90,90)||!validCoord(data.longitude,-180,180))return [400,{error:'invalid_location'}];
    if(!await rateLimit(db,'live-location-start:'+uid,5))return [429,{error:'rate_limited'}];
    const result=await first(db.query(`insert into riders.live_location(id,sender_id,recipient_id,latitude,longitude,expires_at)
      select $1,$2,$3,$4,$5,now()+make_interval(mins=>$6::int) where exists(select 1 from riders.users a join riders.users b on a.smoke_group is not distinct from b.smoke_group
      where a.id=$2 and b.id=$3 and (b.purge_after is null or b.purge_after>now()))
      on conflict(sender_id,recipient_id) do update set id=excluded.id,latitude=excluded.latitude,longitude=excluded.longitude,updated_at=now(),expires_at=excluded.expires_at
      returning ${columns}`,[crypto.randomUUID(),uid,peer,data.latitude,data.longitude,duration]));
    return result?[201,{location:result}]:[404,{error:'location_unavailable'}];
  }
  const match=path.match(/^\/v1\/live-location\/([^/]+)$/);
  if(!match)return null;
  const id=match[1];if(!uuid.test(id))return [404,{error:'location_unavailable'}];
  if(method==='DELETE'){
    await db.query('delete from riders.live_location where id=$1 and sender_id=$2',[id,uid]);
    return [200,{ok:true}];
  }
  if(method==='PATCH'){
    const data=await read();
    if(!validCoord(data.latitude,-90,90)||!validCoord(data.longitude,-180,180))return [400,{error:'invalid_location'}];
    if(!await rateLimit(db,'live-location-update:'+uid,12))return [429,{error:'rate_limited'}];
    const result=await first(db.query(`update riders.live_location set latitude=$3,longitude=$4,updated_at=now()
      where id=$1 and sender_id=$2 and expires_at>now() returning ${columns}`,[id,uid,data.latitude,data.longitude]));
    return result?[200,{location:result}]:[404,{error:'location_unavailable'}];
  }
  return null;
}
