import {canContact,useContactLink} from './contacts';
import {vinvinRequestBytes} from '../../shared/vinvinContext';
import {profileInput,readProfile,writeProfile} from './profiles';
import {groupMediaRequest,groupMediaJsonSize} from './groupMedia';
import {groupVoiceRequest,groupVoiceJsonSize} from './groupVoice';
import {groupLiveMapRequest} from './groupLiveMap';
import {groupVideo,groupVideoRoute} from './groupVideo';
import {issuePairCode,redeemPairCode} from './devicePairing';
import {commandPortalOrigin,commandUpcoming,commandLink} from './commandLink';
import {directInbox,recentRiders} from './inbox';
import {isDirectReaction} from '../../shared/directReactions';
import {liveLocationRequest} from './liveLocation';
import {attachmentJsonSize,getAttachment,postAttachment} from './attachments';
import {groupRequest} from './groups';
import type { Database, Row } from './db';
import * as dbCalls from './db';
import type { Notifier } from './push';
import {verifyInvite} from './invites';
import {noTurnCredentials,type TurnIssuer} from './turn';
import {isRidNewsSection,loadRidNews,type RidNewsLoader} from './ridNews';
import {ridReferenceQuery,loadRidReference,type RidReferenceLoader} from './ridReference';
import {ridGeminiRequest,type RidGeminiLoader} from './ridGemini';

export type Settings={inviteSigningKey:string;origins:string[]};
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const callId=/^call_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const tokenFormat=/^[a-f0-9]{64}$/;
const nativeOrigin='https://localhost';
const plain=(value:unknown):value is Row=>!!value&&typeof value==='object'&&!Array.isArray(value);
type Context = {waitUntil(promise:Promise<unknown>):void};
class InputError extends Error {constructor(readonly status:number, message:string){super(message);}}
export async function hash(value:string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(value))));
}
const hex=(value:Uint8Array)=>Array.from(value,b=>b.toString(16).padStart(2,'0')).join('');
async function readBody(req:Request,size=102400) {
  if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers.get('content-type')||''))throw new InputError(415,'json_required');
  if(Number(req.headers.get('content-length')||0)>size)throw new InputError(413,'body_too_large');
  if(!req.body)throw new InputError(400,'invalid_json');
  const read=req.body.getReader();let length=0;const chunks:Uint8Array[]=[];
  while(true) {
    const {done,value}=await read.read();if(done)break;
    length+=value.length;
    if(length>size){await read.cancel().catch(()=>{});throw new InputError(413,'body_too_large');}
    chunks.push(value);
  }
  try {
    const bytes=new Uint8Array(length);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const value=JSON.parse(decoder.decode(bytes));if(!plain(value))throw Error();return value;
  } catch {throw new InputError(400,'invalid_json');}
}
const peerId=(raw:unknown,user:string)=>{
  if(typeof raw!=='string'||!uuid.test(raw)||raw.toLowerCase()===user)throw new InputError(400,'invalid_peer');
  return raw.toLowerCase();
};
function sdp(value:unknown,kind:'offer'|'answer') {
  if(!plain(value)||value.type!==kind||typeof value.sdp!=='string'||value.sdp.length>65536||!value.sdp.startsWith('v=0'))throw new InputError(400,'invalid_sdp');
  return {type:kind,sdp:value.sdp};
}
function ice(value:unknown) {
  if(!plain(value)||typeof value.candidate!=='string'||value.candidate.length>4096||
     !/^(?:candidate:|$)/.test(value.candidate))throw new InputError(400,'invalid_candidate');
  if(value.sdpMid!=null && (typeof value.sdpMid!=='string'||value.sdpMid.length>64))throw new InputError(400,'invalid_candidate');
  if(value.sdpMLineIndex!=null && (!Number.isInteger(value.sdpMLineIndex)||value.sdpMLineIndex<0||value.sdpMLineIndex>255))throw new InputError(400,'invalid_candidate');
  if(value.usernameFragment!=null && (typeof value.usernameFragment!=='string'||value.usernameFragment.length>256))throw new InputError(400,'invalid_candidate');
  return {candidate:value.candidate,sdpMid:value.sdpMid??null,sdpMLineIndex:value.sdpMLineIndex??null,usernameFragment:value.usernameFragment??null};
}
export function createApp(db:Database, settings:Settings, notifier:Notifier, turn:TurnIssuer|null=null, news:RidNewsLoader=loadRidNews, reference:RidReferenceLoader=loadRidReference, gemini:RidGeminiLoader|null=null) {
  const allow=new Set([nativeOrigin,...settings.origins]);
  return async (req:Request,ctx:Context):Promise<Response>=>{
    const origin=req.headers.get('origin');
    const url=new URL(req.url);const path=url.pathname;const method=req.method;
    const allowedOrigin=origin&&(allow.has(origin)||(origin===commandPortalOrigin&&path===commandUpcoming&&['GET','DELETE','OPTIONS'].includes(method)));
    const headers={'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','vary':'Origin',
      ...(allowedOrigin?{'access-control-allow-origin':origin,'access-control-allow-methods':'GET, POST, PATCH, DELETE, OPTIONS',
       'access-control-allow-headers':'authorization, content-type, apikey','access-control-max-age':'600'}:{})};
    const send=(data:unknown,code=200)=>new Response(JSON.stringify(data),{status:code,headers});
    if(origin&&!allowedOrigin)return send({error:'origin_not_allowed'},403);
    if(method==='OPTIONS'&&path.startsWith('/v1/'))return new Response(null,{status:204,headers});
    // Do not issue, exchange, or read old Komuta tokens, even from old installed versions.
    if(path===commandUpcoming||path===commandLink)return send({error:'command_integration_disabled'},410);
    try {
      if(path==='/v1/health'&&method==='GET'){
        await db.query('select id from riders.users limit 0');
        if(url.searchParams.get('feature')==='rid-guidance')return send({ok:true,ridNews:true,ridReference:true,ridConversationHistory:true,ridGeminiConfigured:!!gemini});
        if(url.searchParams.get('feature')==='android-signup')return send({ok:true,androidSignup:settings.inviteSigningKey.length>=24});
        if(url.searchParams.get('feature')==='chat-preview')return send({ok:true,chatPreview:true});
        if(url.searchParams.get('feature')==='call-reliability')return send({ok:true,codeReady:true,turnConfigured:!!turn});
        return send({ok:true});
      }
      if(path==='/v1/push'&&method==='GET')return send(notifier.status);
      if(path==='/v1/session/android-signup'&&method==='POST'){
        // Origin selects the Android UI; it is not proof that a caller is the official APK.
        // No existing session can be claimed here, even when a display name matches.
        if(origin!==nativeOrigin)return send({error:'android_app_required'},403);
        if(settings.inviteSigningKey.length<24)return send({error:'signup_not_configured'},503);
        const body=await readBody(req,512);
        const name=typeof body.name==='string'?body.name.normalize('NFC').trim().replace(/ +/g,' '):'';
        if(name.length<2||name.length>40||/[\p{C}]/u.test(name))return send({error:'invalid_name'},400);
        const ip=req.headers.get('CF-Connecting-IP')||'local';
        const scoped=(value:string)=>hash(settings.inviteSigningKey+'|android-signup|'+value);
        if(!await dbCalls.rateLimit(db,'android-signup:ip:'+await scoped(ip),2,'hour'))
          return send({error:'signup_rate_limited'},429);
        if(!await dbCalls.rateLimit(db,'android-signup:global',8,'hour'))
          return send({error:'signup_rate_limited'},429);
        const token=hex(crypto.getRandomValues(new Uint8Array(32)));
        // Reuse the existing atomic insert and its shared 200-account cap.
        const user=await dbCalls.register(db,name,await hash(token),{
          digest:await hash('android-signup:'+crypto.randomUUID()),
          expiresAt:new Date(Date.now()+60_000).toISOString(),smokeGroup:null,
        });
        return user?send({token,user},201):send({error:'signup_capacity'},409);
      }
      if(path==='/v1/session'&&method==='POST'){
        if(settings.inviteSigningKey.length<24)return send({error:'signup_not_configured'},503);
        const body=await readBody(req,2048);
        const invite=await verifyInvite(body.accessCode,settings.inviteSigningKey);
        // Invalid signatures and expired invites never wake Neon. Admin key is never accepted here.
        if(!invite)return send({error:'invalid_or_expired_invite'},401);
        const ip=req.headers.get('CF-Connecting-IP')||'local';
        if(!await dbCalls.rateLimit(db,'signup:'+await hash(settings.inviteSigningKey+'|'+ip),8))return send({error:'rate_limited'},429);
        const name=typeof body.name==='string'?body.name.trim():'';
        if(name.length<2||name.length>48||/[\x00-\x1f\x7f]/.test(name))return send({error:'invalid_name'},400);
        const token=hex(crypto.getRandomValues(new Uint8Array(32)));
        const user=await dbCalls.register(db,name,await hash(token),invite);
        return user ? send({token,user},201) : send({error:'invite_used_or_unavailable'},409);
      }
      if(path==='/v1/device-pair/redeem'&&method==='POST'){
        if(origin!==nativeOrigin)return send({error:'android_app_required'},403);
        const body=await readBody(req,256);
        const code=typeof body.code==='string'?body.code.toLowerCase().replace(/[\s-]/g,''):'';
        if(!/^[0-9a-f]{32}$/.test(code))return send({error:'invalid_pair_code'},400);
        const ip=req.headers.get('CF-Connecting-IP')||'local';
        if(!await dbCalls.rateLimit(db,'device-pair-redeem:'+await hash(settings.inviteSigningKey+'|'+ip),8))return send({error:'rate_limited'},429);
        const token=hex(crypto.getRandomValues(new Uint8Array(32)));
        const linkedUser=await redeemPairCode(db,await hash('riders-pair-v1:'+code),await hash(token));
        return linkedUser?send({token,user:linkedUser},201):send({error:'pair_code_expired_or_used'},401);
      }
      if(!path.startsWith('/v1/'))return send({error:'not_found'},404);
      const bearer=req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]||'';
      const tokenHash=tokenFormat.test(bearer)?await hash(bearer):null;
      const user=tokenHash&&await dbCalls.sessionOwner(db,tokenHash);
      if(!user)return send({error:'authentication_required'},401);
      const uid=user.id as string;
      if(path==='/v1/contacts/link'&&method==='POST'){
        if(!await dbCalls.rateLimit(db,'contact-link:'+uid,6,'hour'))return send({error:'rate_limited'},429);
        const code=hex(crypto.getRandomValues(new Uint8Array(16)));
        await db.query('insert into riders.contact_links(digest,owner_id) values($1,$2)',[await hash('contact-v1:'+code),uid]);
        return send({code},201);
      }
      if(path==='/v1/contacts/add'&&method==='POST'){
        const body=await readBody(req,512);
        if(typeof body.code!=='string'||!/^[a-f0-9]{32}$/.test(body.code))return send({error:'invalid_contact_link'},400);
        if(!await dbCalls.rateLimit(db,'contact-add:'+uid,12))return send({error:'rate_limited'},429);
        const peer=await useContactLink(db,uid,await hash('contact-v1:'+body.code));
        return peer?send({peer},201):send({error:'contact_link_unavailable'},404);
      }
      if(path==='/v1/profile'||path.startsWith('/v1/profile/')){
        if(method==='PATCH'&&path==='/v1/profile'){
          const input=profileInput(await readBody(req,18000));
          if(!input)return send({error:'invalid_profile'},400);
          if(!await dbCalls.rateLimit(db,'profile-write:'+uid,6))return send({error:'rate_limited'},429);
          return send({profile:await writeProfile(db,uid,input)});
        }
        if(method!=='GET')return send({error:'not_found'},404);
        const target=path==='/v1/profile'?uid:path.slice('/v1/profile/'.length);
        if(!uuid.test(target))return send({error:'not_found'},404);
        const profile=await readProfile(db,uid,target);
        return profile?send({profile}):send({error:'not_found'},404);
      }
      if(path==='/v1/device-pair'&&method==='POST'){
        if(!tokenHash||!origin||origin===nativeOrigin||!allow.has(origin))return send({error:'web_session_required'},403);
        if(!await dbCalls.rateLimit(db,'device-pair-issue:'+uid,3))return send({error:'rate_limited'},429);
        const code=hex(crypto.getRandomValues(new Uint8Array(16)));
        const issued=await issuePairCode(db,uid,tokenHash,await hash('riders-pair-v1:'+code));
        return issued?send({code,expiresAt:issued.expiresAt},201):send({error:'authentication_required'},401);
      }

      if(path==='/v1/rid/news'&&method==='GET'){
        const section=url.searchParams.get('section')??'gundem';
        if(!isRidNewsSection(section))return send({error:'invalid_rid_news_section'},400);
        if(!await dbCalls.rateLimit(db,'rid-news:'+uid,12))return send({error:'rate_limited'},429);
        const headlines=await news(section);
        return headlines?send({headlines}):send({error:'rid_news_unavailable'},503);
      }
      if(path==='/v1/rid/gemini'){
        if(method==='GET')return send({enabled:!!gemini&&!user.smoke_group});
        if(method!=='POST')return send({error:'not_found'},404);
        if(!gemini||user.smoke_group)return send({error:'rid_gemini_unavailable'},503);
        const question=ridGeminiRequest(await readBody(req,vinvinRequestBytes));
        if(!question)return send({error:'invalid_rid_gemini_prompt'},400);
        if(!await dbCalls.rateLimit(db,'rid-gemini:'+uid,3)||!await dbCalls.rateLimit(db,'rid-gemini:global',6))
          return send({error:'rate_limited'},429);
        const answer=await gemini(question.prompt,question.previous);
        return answer?send({answer}):send({error:'rid_gemini_unavailable'},503);
      }
      if(path==='/v1/rid/reference'&&method==='POST'){
        const query=ridReferenceQuery(await readBody(req,1536));
        if(!query)return send({error:'invalid_rid_reference_query'},400);
        if(!await dbCalls.rateLimit(db,'rid-reference:'+uid,8)||!await dbCalls.rateLimit(db,'rid-reference:global',24))
          return send({error:'rate_limited'},429);
        const articles=await reference(query);
        return articles?send({articles,kind:'encyclopedic'}):send({error:'rid_reference_unavailable'},503);
      }
      const wake=()=>{ctx.waitUntil(notifier.drain().catch(()=>{}));};
      if(path==='/v1/turn'&&method==='POST'){
        // Optional relay access is limited even for authenticated participants.
        if(!turn||user.smoke_group)return send(noTurnCredentials());
        if(!await dbCalls.rateLimit(db,'turn:'+uid,4)||!await dbCalls.rateLimit(db,'turn:global',40))
          return send({error:'rate_limited'},429);
        return send(await turn());
      }

      const videoRoute=path.match(groupVideoRoute);
      if(videoRoute){
        const [status,payload]=await groupVideo(db,uid,videoRoute[1],videoRoute[2]||'',method,()=>readBody(req,80000),body=>{
          if(body.kind==='offer'||body.kind==='answer')return {description:sdp(body.description,body.kind)};
          if(body.kind==='ice')return {candidate:ice(body.candidate)};
          return null;
        });
        return send(payload,status);
      }
      const liveMap=await groupLiveMapRequest(db,uid,path,method,()=>readBody(req,4096));
      if(liveMap)return send(liveMap[1],liveMap[0]);
      if(path.startsWith('/v1/ride-groups/')){
        const media=await groupMediaRequest(db,uid,path,method,()=>readBody(req,groupMediaJsonSize));
        if(media)return send(media[1],media[0]);
        const voice=await groupVoiceRequest(db,uid,path,method,()=>readBody(req,groupVoiceJsonSize));
        if(voice)return send(voice[1],voice[0]);
      }
      if(path.startsWith('/v1/ride-groups')){
        const result=await groupRequest(db,uid,path,method,()=>readBody(req,16384));
        return result?send(result[1],result[0]):send({error:'not_found'},404);
      }
      if(path==='/v1/session'){
        if(method==='GET')return send({user:{id:uid,name:user.name}});
        if(method==='DELETE') {
          await db.query(`with revoked as (delete from riders.sessions where token_hash=$1 returning user_id)
            delete from riders.subscriptions where user_id in(select user_id from revoked)`,[tokenHash]);
          return send({ok:true});
        }
      }
      if(path.startsWith('/v1/live-location')){
        const result=await liveLocationRequest(db,uid,path,method,url,()=>readBody(req,1024));
        if(result)return send(result[1],result[0]);
      }
      if(path==='/v1/attachments'&&method==='POST'){
        // Check the sender and bound the request before decoding the file.
        const [status,result]=await postAttachment(db,uid,await readBody(req,attachmentJsonSize));
        if(status===201)wake();
        return send(result,status);
      }
      const attachmentRoute=path.match(/^\/v1\/attachments\/([^/]+)$/);
      if(attachmentRoute&&method==='GET'){
        const item=await getAttachment(db,uid,attachmentRoute[1]);
        return item===null?send({error:'rate_limited'},429):item?send(item):send({error:'not_found'},404);
      }
      if(path==='/v1/inbox'&&method==='GET'){
        const [threads,recent]=await Promise.all([directInbox(db,uid),recentRiders(db,uid)]);
        return send({threads,recent});
      }
      if(path==='/v1/peers'&&method==='GET')return send({peers:await dbCalls.peers(db,uid)});
      if(path==='/v1/messages/clear'&&method==='POST'){
        const body=await readBody(req,2048);
        const peer=peerId(body.peerId,uid);
        if(!await dbCalls.rateLimit(db,'dm-clear:'+uid,15))return send({error:'rate_limited'},429);
        const saved=await dbCalls.clearDirectChat(db,uid,peer);
        return saved?send({ok:true}):send({error:'peer_not_found'},404);
      }
      if(path==='/v1/messages/read'&&method==='POST'){
        const body=await readBody(req,8192);
        const peer=peerId(body.peerId,uid);
        if(!Array.isArray(body.ids)||body.ids.length<1||body.ids.length>100||
           body.ids.some(id=>typeof id!=='string'||!uuid.test(id)))return send({error:'invalid_read_batch'},400);
        if(!await dbCalls.rateLimit(db,'dm-read:'+uid,30))return send({error:'rate_limited'},429);
        await dbCalls.markDirectRead(db,uid,peer,[...new Set<string>(body.ids)]);
        return send({ok:true});
      }
      const hideMessageRoute=path.match(/^\/v1\/messages\/([^/]+)$/);
      if(hideMessageRoute&&method==='DELETE'){
        const [,id]=hideMessageRoute;
        if(!uuid.test(id))return send({error:'message_not_found'},404);
        if(!await dbCalls.rateLimit(db,'dm-hide:'+uid,30))return send({error:'rate_limited'},429);
        return await dbCalls.hideDirectMessage(db,uid,id)?send({ok:true}):send({error:'message_not_found'},404);
      }
      const reactionRoute=path.match(/^\/v1\/messages\/([^/]+)\/reaction$/);
      if(reactionRoute&&method==='POST'){
        const [,id]=reactionRoute;
        if(!uuid.test(id))return send({error:'message_not_found'},404);
        const body=await readBody(req,2048);
        if(body.emoji!==null&&!isDirectReaction(body.emoji))return send({error:'invalid_reaction'},400);
        if(!await dbCalls.rateLimit(db,'dm-reaction:'+uid,30))return send({error:'rate_limited'},429);
        const saved=await dbCalls.setDirectReaction(db,uid,id,body.emoji);
        return saved?send({ok:true}):send({error:'message_not_found'},404);
      }
      if(path==='/v1/messages'){
        if(method==='GET')return send({messages:await dbCalls.messages(db,uid,peerId(url.searchParams.get('peerId'),uid))});
        if(method==='POST'){
          if(!await dbCalls.rateLimit(db,'message:'+uid,30))return send({error:'rate_limited'},429);
          const body=await readBody(req,16384);
          const text=typeof body.text==='string'?body.text.trim():'';
          if(!text||text.length>4000||text.includes('\x00'))return send({error:'invalid_message'},400);
          const replyTo=body.replyTo??null;
          if(replyTo!==null&&(typeof replyTo!=='string'||!uuid.test(replyTo)))return send({error:'invalid_reply'},400);
          const peer=peerId(body.peerId,uid);
          if(!await canContact(db,uid,peer))return send({error:'peer_not_found'},404);
          const message=await dbCalls.message(db,uid,peer,text,replyTo);
          if(!message)return send({error:replyTo?'reply_unavailable':'peer_not_found'},404);
          wake();return send({message},201);
        }
      }
      if(path==='/v1/call-history'&&method==='GET')return send({calls:await dbCalls.callHistory(db,uid)});
      if(method==='DELETE'&&(path==='/v1/call-history'||path.startsWith('/v1/call-history/'))){
        const id=path==='/v1/call-history'?null:path.slice('/v1/call-history/'.length);
        if(id!==null&&!callId.test(id))return send({error:'not_found'},404);
        const result=await dbCalls.hideCallHistory(db,uid,id);
        if(id!==null&&!result?.found)return send({error:'not_found'},404);
        return send({removed:result?.removed??0});
      }
      if(path==='/v1/calls'){
        if(method==='GET'){
          const raw=url.searchParams.get('peerId');
          return send({calls:await dbCalls.calls(db,uid,raw===null?null:peerId(raw,uid))});
        }
        if(method==='POST'){
          if(!await dbCalls.rateLimit(db,'call:'+uid,8))return send({error:'rate_limited'},429);
          const body=await readBody(req);
          if(!['audio','video'].includes(body.kind))return send({error:'invalid_call_kind'},400);
          const peer=peerId(body.peerId,uid);
          if(!await canContact(db,uid,peer))return send({error:'peer_unavailable'},409);
          const call=await dbCalls.createCall(db,uid,peer,body.kind,sdp(body.offer,'offer'));
          if(!call)return send({error:'peer_unavailable'},409);
          wake();return send({call},201);
        }
      }
      const callRoute=path.match(/^\/v1\/calls\/([^/]+)(\/signals)?$/);
      if(callRoute) {
        const [,id,suffix]=callRoute;
        if(!callId.test(id))return send({error:'not_found'},404);
        if(method==='PATCH'&&!suffix){
          const body=await readBody(req);
          if(!['connected','rejected','ended'].includes(body.status))return send({error:'invalid_call_status'},400);
          const call=await dbCalls.updateCall(db,uid,id,body.status,body.status==='connected'?sdp(body.answer,'answer'):null);
          if(!call)return send({error:'call_unavailable'},404);
          wake();return send({call});
        }
        if(method==='GET'&&suffix){
          const signals=await dbCalls.signals(db,uid,id);
          return signals===undefined?send({error:'call_unavailable'},404):send({signals});
        }
        if(method==='POST'&&suffix){
          const body=await readBody(req,16384);
          const signal=await dbCalls.addSignal(db,uid,id,ice(body.candidate));
          return signal?send({signal},201):send({error:'call_unavailable'},404);
        }
      }
      if(path==='/v1/push'&&method==='POST'){
        if(user.smoke_group)return send({error:'push_unavailable_in_smoke'},403);
        const body=await readBody(req,16384);
        const [status,result]=await notifier.request(uid,origin,body);
        return send(result,status);
      }
      return send({error:'not_found'},404);
    } catch(error) {
      if(error instanceof InputError)return send({error:error.message},error.status);
      return send({error:'service_unavailable'},503);
    }
  };
}
