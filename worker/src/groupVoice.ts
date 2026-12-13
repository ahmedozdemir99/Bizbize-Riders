import {convoyVoiceBytes,convoyVoiceMarker,convoyVoiceMaxMs,convoyVoiceMime} from '../../shared/convoyVoice';
import {first,rateLimit,type Database,type Row} from './db';

const route=/^\/v1\/ride-groups\/([\da-f-]{36})\/voice-messages(?:\/([\da-f-]{36}))?$/i;
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const maxBase64=Math.ceil(convoyVoiceBytes/3)*4;
export const groupVoiceJsonSize=maxBase64+2048;
const unavailable={error:'group_voice_not_available'};
const signatures={
  'audio/webm':(s:string)=>s.startsWith('\x1a\x45\xdf\xa3'),
  'audio/mp4':(s:string)=>s.slice(4,8)==='ftyp',
  'audio/ogg':(s:string)=>s.startsWith('OggS'),
};

export function inspectGroupVoice(body:Row) {
  const {id,base64,durationMs,replyTo}=body;
  const mime=convoyVoiceMime(body.mime);
  if(typeof id!=='string'||!uuid.test(id)||!mime||
    typeof durationMs!=='number'||!Number.isInteger(durationMs)||durationMs<1||durationMs>convoyVoiceMaxMs||
    (replyTo!=null&&(typeof replyTo!=='string'||!uuid.test(replyTo)))||
    typeof base64!=='string'||!base64||base64.length%4||base64.length>maxBase64||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return null;
  const size=base64.length/4*3-(base64.endsWith('==')?2:base64.endsWith('=')?1:0);
  try{if(size<16||size>convoyVoiceBytes||!signatures[mime](atob(base64.slice(0,24))))return null;}catch{return null;}
  return {id,mime,base64,durationMs,replyTo:replyTo??null};
}

const visible=`from riders.ride_group_voice_messages a join riders.ride_group_messages m on m.id=a.message_id
  join riders.ride_groups g on g.id=m.group_id and g.archived_at is null
  join riders.ride_group_members member on member.group_id=g.id and member.user_id=$2 and m.created_at>=member.joined_at
  where m.group_id=$1 and m.id=$3 and not exists(
    select 1 from riders.ride_group_message_hides h where h.message_id=m.id and h.user_id=$2
  )`;

export async function groupVoiceRequest(
  db:Database,uid:string,path:string,method:string,read:()=>Promise<Row>,
):Promise<[number,Row]|null>{
  const matched=route.exec(path);
  if(!matched)return null;
  const [,gid,mid]=matched;
  if(!uuid.test(gid)||(mid&&!uuid.test(mid)))return [404,unavailable];
  if(method==='GET'&&mid){
    if(!await rateLimit(db,'ride-group-voice-view:'+uid,30))return [429,{error:'rate_limited'}];
    const audio=await first(db.query(`select a.media_type as mime,a.duration_ms as "durationMs",
      replace(encode(a.payload,'base64'),chr(10),'') as base64 ${visible}`,[gid,uid,mid]));
    return audio?[200,audio]:[404,unavailable];
  }
  if(method==='POST'&&!mid){
    if(!await rateLimit(db,'ride-group-voice-send:'+uid,8))return [429,{error:'rate_limited'}];
    // Reject outsiders and archived groups before loading/decoding a large body. The insert rechecks and locks.
    const access=await first(db.query(`select 1 from riders.ride_groups g
      join riders.ride_group_members m on m.group_id=g.id and m.user_id=$2
      where g.id=$1 and g.archived_at is null`,[gid,uid]));
    if(!access)return [404,unavailable];
    const file=inspectGroupVoice(await read());
    if(!file)return [400,{error:'invalid_group_voice'}];
    const result=await first(db.query('select riders.send_ride_group_voice($1,$2,$3,$4,$5,$6,$7,$8) as status',
      [file.id,gid,uid,convoyVoiceMarker,file.mime,file.durationMs,file.base64,file.replyTo]));
    if(result?.status==='group_voice_quota')return [409,{error:result.status}];
    if(result?.status!=='ok')return [404,unavailable];
    const message=await first(db.query(`select m.id,m.sender_id as "senderId",
      (select name from riders.users where id=m.sender_id) as "senderName",
      m.body as text,to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
      (select jsonb_build_object('id',q.id,'senderId',q.sender_id,'senderName',u.name,'text',left(q.body,160))
        from riders.ride_group_messages q left join riders.users u on u.id=q.sender_id
        where q.id=m.reply_to and q.group_id=m.group_id and q.created_at>=member.joined_at and
          not exists(select 1 from riders.ride_group_message_hides h where h.message_id=q.id and h.user_id=$2)) as "replyTo"
      ${visible}`,[gid,uid,file.id]));
    return message?[201,{message}]:[404,unavailable];
  }
  return [404,unavailable];
}
