import {canContact} from './contacts';
import {first,rateLimit,directMessageVisible,type Database,type Row} from './db';
export const attachmentSize=4*1024*1024;
export const attachmentJsonSize=Math.ceil(attachmentSize/3)*4+8192;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const signature: Record<string,(b:string)=>boolean> = {
  'image/jpeg':b=>b.startsWith('\xff\xd8\xff'),
  'image/png':b=>b.startsWith('\x89PNG\r\n\x1a\n'),
  'image/webp':b=>b.startsWith('RIFF')&&b.slice(8,12)==='WEBP',
  'image/gif':b=>b.startsWith('GIF87a')||b.startsWith('GIF89a'),
  'application/pdf':b=>b.startsWith('%PDF-'),
  'audio/ogg':b=>b.startsWith('OggS'),
  'audio/webm':b=>b.startsWith('\x1a\x45\xdf\xa3'),
  'video/webm':b=>b.startsWith('\x1a\x45\xdf\xa3'),
  'audio/mp4':b=>b.slice(4,8)==='ftyp',
  'video/mp4':b=>b.slice(4,8)==='ftyp',
  'audio/mpeg':b=>b.startsWith('ID3')||(b.charCodeAt(0)===255&&(b.charCodeAt(1)&0xE0)===0xE0)
};
export function inspectAttachment(data:Row){
  const raw=typeof data.base64==='string'?data.base64:'';
  const mime=typeof data.mime==='string'?data.mime.trim().toLowerCase().split(';')[0]:'';
  const label=typeof data.name==='string'?data.name.trim().replace(/[\u0000-\u001f\u007f/\\]/g,'_').slice(0,120):'';
  const peer=typeof data.peerId==='string'?data.peerId.toLowerCase():'';
  if(!raw||!label||!uuid.test(peer)||!Object.hasOwn(signature,mime)||raw.length%4||raw.length>Math.ceil(attachmentSize/3)*4||!/^[a-zA-Z0-9+/]+={0,2}$/.test(raw))return null;
  const bytes=(raw.length/4*3)-(raw.endsWith('==')?2:raw.endsWith('=')?1:0);
  try{if(bytes<1||bytes>attachmentSize||!signature[mime](atob(raw.slice(0,24))))return null;}catch{return null;}
  return {raw,mime,label,peer,bytes};
}
export async function postAttachment(db:Database,uid:string,body:Row) {
  const file=inspectAttachment(body);
  if(!file||file.peer===uid)return [400,{error:'invalid_attachment'}] as const;
  if(!await rateLimit(db,'direct-attachment:'+uid,6))return [429,{error:'rate_limited'}] as const;
  if(!await canContact(db,uid,file.peer))return [409,{error:'attachment_unavailable'}] as const;
  const row=await first(db.query(`select id,sender_id as "senderId",recipient_id as "recipientId",body as text,
    to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
    from riders.attach_direct_message($1,$2,$3,$4,$5,$6)`,[crypto.randomUUID(),uid,file.peer,file.label,file.mime,file.raw]));
  return row?[201,{message:row}] as const:[409,{error:'attachment_unavailable'}] as const;
}
export async function getAttachment(db:Database,uid:string,id:string){
  if(!uuid.test(id))return undefined;
  if(!await rateLimit(db,'direct-attachment-view:'+uid,20))return null;
  return first(db.query(`select d.label,d.media_type as "mime",encode(d.payload,'base64') as base64
    from riders.direct_attachments d join riders.messages m on m.id=d.id
    where d.id=$1 and $2 in(m.sender_id,m.recipient_id) and ${directMessageVisible('m','$2')}`,[id,uid]));
}
