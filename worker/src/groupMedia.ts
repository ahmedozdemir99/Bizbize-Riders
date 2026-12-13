import {convoyMediaBytes,convoyMediaChunk,convoyMediaMarker,convoyMediaMime} from '../../shared/convoyMedia';
import {first,rateLimit,type Database,type Row} from './db';

const route=/^\/v1\/ride-groups\/([\da-f-]{36})\/media(?:\/([\da-f-]{36})(?:\/(finish|[0-9]))?)?$/i;
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const unavailable={error:'group_media_not_available'};
const invalid={error:'invalid_group_media'};
const maxBase64=Math.ceil(convoyMediaChunk/3)*4;
export const groupMediaJsonSize=maxBase64+1024;

export function mediaSignature(mime:string,binary:string) {
  switch(mime){
    case 'image/jpeg':return binary.startsWith('\xff\xd8\xff');
    case 'image/png':return binary.startsWith('\x89PNG\r\n\x1a\n');
    case 'image/gif':return binary.startsWith('GIF87a')||binary.startsWith('GIF89a');
    case 'image/webp':return binary.startsWith('RIFF')&&binary.slice(8,12)==='WEBP';
    case 'audio/wav':return binary.startsWith('RIFF')&&binary.slice(8,12)==='WAVE';
    case 'audio/ogg':return binary.startsWith('OggS');
    case 'audio/mp4':case 'video/mp4':case 'video/quicktime':return binary.slice(4,8)==='ftyp';
    case 'audio/webm':case 'video/webm':return binary.startsWith('\x1a\x45\xdf\xa3');
    case 'audio/aac':return binary.charCodeAt(0)===255&&(binary.charCodeAt(1)&0xf6)===0xf0;
    case 'audio/mpeg':return binary.startsWith('ID3')||(binary.charCodeAt(0)===255&&(binary.charCodeAt(1)&0xe0)===0xe0);
    case 'application/pdf':return binary.startsWith('%PDF-');
    case 'application/msword':case 'application/vnd.ms-excel':case 'application/vnd.ms-powerpoint':
      return binary.startsWith('\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1');
    case 'text/plain':{
      try {
        const text=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)),{stream:true});
        return !/[\u0000-\u0008\u000b-\u000c\u000e-\u001f]/.test(text)&&!/^\s*<(?:!doctype|html|svg|script)\b/i.test(text);
      }catch{return false;}
    }
    default:return /^(application\/vnd\.(?:openxmlformats-officedocument|oasis\.opendocument))/.test(mime)&&binary.startsWith('PK\x03\x04');
  }
}

const visible=`from riders.ride_group_media a join riders.ride_group_messages m on m.id=a.message_id
  join riders.ride_groups g on g.id=m.group_id and g.archived_at is null
  join riders.ride_group_members member on member.group_id=g.id and member.user_id=$2 and m.created_at>=member.joined_at`;
const canRead=`where a.group_id=$1 and a.id=$3 and not exists(
  select 1 from riders.ride_group_message_hides h where h.message_id=m.id and h.user_id=$2)`;
const activeGroup=`select 1 from riders.ride_groups g join riders.ride_group_members member on member.group_id=g.id
  where g.id=$1 and member.user_id=$2 and g.archived_at is null`;
function result(status:string|undefined):[number,Row] {
  if(status==='ok')return [200,{ok:true}];
  if(status==='invalid_group_media')return [400,invalid];
  if(status==='group_media_quota'||status==='group_media_incomplete')return [409,{error:status}];
  return [404,unavailable];
}

export async function groupMediaRequest(db:Database, uid:string,path:string,method:string,read:()=>Promise<Row>):Promise<[number,Row]|null>{
  const matched=route.exec(path);
  if(!matched)return null;
  const [,gid,mid,part]=matched;
  if(!uuid.test(gid)||(mid&&!uuid.test(mid)))return [404,unavailable];
  if(method==='GET'&&mid&&part!=='finish'){
    if(!await rateLimit(db,'ride-media-read:'+uid,150))return [429,{error:'rate_limited'}];
    const data=part===undefined
      ? await first(db.query(`select a.label,a.mime,a.bytes ${visible} ${canRead}`,[gid,uid,mid]))
      : await first(db.query(`select replace(encode(p.payload,'base64'),chr(10),'') as base64
        ${visible} join riders.ride_group_media_parts p on p.media_id=a.id and p.part=$4 ${canRead}`,[gid,uid,mid,Number(part)]));
    return data?[200,data]:[404,unavailable];
  }
  if(method!=='POST')return [404,unavailable];
  if(!mid){
    if(!await rateLimit(db,'ride-media-reserve:'+uid,10))return [429,{error:'rate_limited'}];
    if(!await first(db.query(activeGroup,[gid,uid])))return [404,unavailable];
    const body=await read();
    const name=typeof body.name==='string'?body.name.normalize('NFC').trim().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\/\\]/g,'_'):'';
    const mime=name&&convoyMediaMime(name,body.mime);
    if(typeof body.id!=='string'||!uuid.test(body.id)||name.length<3||name.length>120||!mime||
      !Number.isInteger(body.bytes)||body.bytes<1||body.bytes>convoyMediaBytes)return [400,invalid];
    const reserved=await first(db.query('select riders.reserve_ride_media($1,$2,$3,$4,$5,$6) as status',[body.id,gid,uid,name,mime,body.bytes]));
    return result(reserved?.status);
  }
  if(part==='finish'){
    const body=await read();
    if(body.replyTo!=null&&(typeof body.replyTo!=='string'||!uuid.test(body.replyTo)))return [400,invalid];
    if(!await rateLimit(db,'ride-media-finish:'+uid,20))return [429,{error:'rate_limited'}];
    const finished=await first(db.query('select riders.finish_ride_media($1,$2,$3,$4,$5) as status',[mid,gid,uid,convoyMediaMarker,body.replyTo??null]));
    if(finished?.status!=='ok')return result(finished?.status);
    const message=await first(db.query(`select m.id,m.sender_id as "senderId",
      (select name from riders.users where id=m.sender_id) as "senderName",
      m.body as text,to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
      (select jsonb_build_object('id',q.id,'senderId',q.sender_id,'senderName',u.name,'text',left(q.body,160))
        from riders.ride_group_messages q left join riders.users u on u.id=q.sender_id
        where q.id=m.reply_to and q.group_id=m.group_id and q.created_at>=member.joined_at
          and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=q.id and h.user_id=$2)) as "replyTo"
      ${visible} ${canRead}`,[gid,uid,mid]));
    return message?[201,{message}]:[404,unavailable];
  }
  if(part===undefined)return [404,unavailable];
  if(!await rateLimit(db,'ride-media-part:'+uid,100))return [429,{error:'rate_limited'}];
  const info=await first(db.query(`select a.mime,a.bytes from riders.ride_group_media a
    join riders.ride_group_members m on m.group_id=a.group_id and m.user_id=a.uploader_id
    join riders.ride_groups g on g.id=a.group_id and g.archived_at is null
    where a.group_id=$1 and a.uploader_id=$2 and a.id=$3 and (a.message_id is not null or a.staged_at>=now()-interval '30 minutes')`,[gid,uid,mid]));
  if(!info)return [404,unavailable];
  const {base64}=await read();
  if(typeof base64!=='string'||!base64||base64.length%4||base64.length>maxBase64||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return [400,invalid];
  const size=base64.length/4*3-(base64.endsWith('==')?2:base64.endsWith('=')?1:0);
  const index=Number(part);
  if(size!==Math.min(convoyMediaChunk,info.bytes-index*convoyMediaChunk))return [400,invalid];
  try{if(index===0&&!mediaSignature(info.mime,atob(base64.slice(0,1024))))return [400,invalid];}catch{return [400,invalid];}
  const wrote=await first(db.query('select riders.put_ride_media_part($1,$2,$3,$4,$5,$6) as status',[mid,gid,uid,index,base64,info.mime]));
  return result(wrote?.status);
}
