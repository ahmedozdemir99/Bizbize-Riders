import {isLiveLocationMinutes} from '../../shared/liveLocationDurations';
import {first,rateLimit,type Database,type Row} from './db';

type Result=[number,Row];
const missing:Result=[404,{error:'group_not_available'}];
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const relevant=/^\/v1\/ride-groups\/([^/]+)\/live-map$/;
const fixed=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const allowed=(locking=false)=>`select g.id from riders.ride_groups g join riders.ride_group_members m on m.group_id=g.id
  where g.id=$1 and m.user_id=$2 and g.archived_at is null${locking?' for share of g,m':''}`;
const utc=(column:string)=>`to_char(${column} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const share=`jsonb_build_object('id',l.share_id,'plate',l.plate,'expiresAt',${utc('l.expires_at')})`;

export function convoyPlate(value:unknown):string|null|undefined {
  if(value===undefined||value===null||value==='')return null;
  if(typeof value!=='string'||value.length>24)return undefined;
  const text=value.trim();
  if(!text)return null;
  // Restrict accepted characters before case conversion; do not silently
  // translate look-alikes or accept other personal information as a plate.
  const m=text.match(/^(0[1-9]|[1-7][0-9]|8[01])[ ]*([a-zA-Z]{1,3})[ ]*([0-9]{2,4})$/);
  return m?m[1]+' '+m[2].toUpperCase()+' '+m[3]:undefined;
}

export async function groupLiveMapRequest(db:Database,uid:string,path:string,method:string,read:()=>Promise<Row>):Promise<Result|null>{
  const route=relevant.exec(path);
  if(!route)return null;
  const group=route[1];
  if(!uuid.test(group))return missing;
  const params=[group,uid];
  if(method==='GET'){
    // The viewer and every sharer must still be current members in this
    // statement. A stale fix is absent, even if the opt-in window remains.
    const row=await first(db.query(`with permitted as (${allowed()})
      select coalesce((select jsonb_agg(jsonb_build_object(
        'userId',l.user_id,'name',u.name,'plate',l.plate,'latitude',l.latitude,
        'longitude',l.longitude,'accuracy',l.accuracy,'capturedAt',${utc('l.captured_at')},
        'expiresAt',${utc('l.expires_at')}
      ) order by lower(u.name),u.id)
        from riders.ride_group_live_locations l
        join riders.ride_group_members m on m.group_id=l.group_id and m.user_id=l.user_id
        join riders.users u on u.id=l.user_id
        where l.group_id=p.id and l.expires_at>now() and l.captured_at>=now()-interval '120 seconds'
          and (u.purge_after is null or u.purge_after>now())), '[]'::jsonb) as locations,
        (select ${share} from riders.ride_group_live_locations l
         where l.group_id=p.id and l.user_id=$2 and l.expires_at>now()) as share
      from permitted p`,params));
    return row?[200,row]:missing;
  }
  if(method==='POST'){
    const data=await read();
    if(!isLiveLocationMinutes(data.durationMinutes))return [400,{error:'invalid_location_duration'}];
    const plate=convoyPlate(data.plate);
    if(plate===undefined)return [400,{error:'invalid_location_plate'}];
    if(!await rateLimit(db,'group-location-start:'+uid,5))return [429,{error:'rate_limited'}];
    const row=await first(db.query(`with permitted as (${allowed(true)})
      insert into riders.ride_group_live_locations as l(group_id,user_id,share_id,plate,expires_at)
      select id,$2,$3,$4,now()+make_interval(mins=>$5::int) from permitted
      on conflict(group_id,user_id) do update set share_id=excluded.share_id,plate=excluded.plate,
        started_at=excluded.started_at,expires_at=excluded.expires_at,
        latitude=null,longitude=null,accuracy=null,captured_at=null
      returning ${share} as share`,[...params,crypto.randomUUID(),plate,data.durationMinutes]));
    return row?[201,row]:missing;
  }
  if(method==='PATCH'){
    const data=await read();
    const {latitude,longitude,capturedAt,shareId}=data;
    const accuracy=data.accuracy??null;
    if(typeof shareId!=='string'||!uuid.test(shareId)||
       !fixed(latitude,-90,90)||!fixed(longitude,-180,180)||
       (accuracy!==null&&!fixed(accuracy,0,5000))||
       typeof capturedAt!=='number'||!Number.isSafeInteger(capturedAt))
      return [400,{error:'invalid_location'}];
    const now=Date.now();
    if(capturedAt<now-60000||capturedAt>now+10000)return [409,{error:'group_location_stale'}];
    if(!await rateLimit(db,'group-location-update:'+uid,20))return [429,{error:'rate_limited'}];
    const row=await first(db.query(`with permitted as (${allowed(true)}), updated as (
      update riders.ride_group_live_locations l set latitude=$4,longitude=$5,accuracy=$6,
        captured_at=to_timestamp($7::double precision/1000.0)
      from permitted p where l.group_id=p.id and l.user_id=$2 and l.share_id=$3
        and l.expires_at>now() and to_timestamp($7::double precision/1000.0)>=l.started_at-interval '10 seconds'
        and (l.captured_at is null or l.captured_at<to_timestamp($7::double precision/1000.0)) returning l.share_id
      ) select exists(select 1 from updated) as ok from permitted`,
      [...params,shareId,latitude,longitude,accuracy,capturedAt]));
    if(!row)return missing;
    return row.ok?[200,{ok:true}]:[409,{error:'group_location_stale'}];
  }
  if(method==='DELETE'){
    const row=await first(db.query(`with permitted as (${allowed(true)}), removed as (
       delete from riders.ride_group_live_locations l using permitted p where l.group_id=p.id and l.user_id=$2
       ) select true as ok from permitted`,params));
    return row?[200,{ok:true}]:missing;
  }
  return [405,{error:'method_not_allowed'}];
}
