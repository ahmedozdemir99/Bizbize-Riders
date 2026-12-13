import {buildPushPayload} from '@block65/webcrypto-web-push';
import {validEndpoint,validateSubscription,androidEndpoint,type PushPayload} from '../../supabase/functions/push/core';
import {createFcmSender,parseFcmCredentials} from '../../supabase/functions/push/fcm';
import {first,rateLimit,type Database,type Row} from './db';

type Delivery={transport:'web'|'fcm';address:string;p256dh:string|null;auth:string|null};
type PushEnv={APP_ORIGINS?:string;FCM_SERVICE_ACCOUNT_JSON?:string;VAPID_PUBLIC_KEY?:string;VAPID_PRIVATE_KEY?:string;VAPID_SUBJECT?:string};
export type PushProvider={
  status:{androidReady:boolean;publicKey?:string};
  send(subscription:Delivery,payload:PushPayload,ttl:number):Promise<number>;
};
export interface Notifier {
  status: PushProvider['status'];
  request(uid:string,origin:string|null,body:Row):Promise<[number,Row]>;
  drain(retries?:boolean):Promise<void>;
}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const nativeOrigin='https://localhost';
function blocked(value:unknown) {
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>100||value.some(v=>typeof v!=='string'||!uuid.test(v)))throw new Error('invalid_preferences');
  return [...new Set(value.map(v=>v.toLowerCase()))];
}
function material(value:unknown,len:number):value is string {
  if(typeof value!=='string'||value.length>128||!/^[a-zA-Z0-9_-]+={0,2}$/.test(value))return false;
  try{return atob(value.replace(/-/g,'+').replace(/_/g,'/')).length===len;}catch{return false;}
}
// Safari 18.4+ can show this natively even if the service worker is asleep.
export function browserPayload(payload:PushPayload,address:string,origins:string|undefined) {
  const host=new URL(address).hostname;
  if(host!=='web.push.apple.com'&&!host.endsWith('.push.apple.com'))return payload;
  const origin=(origins||'').split(',').map(s=>s.trim()).find(s=>{
    try{const u=new URL(s);return u.protocol==='https:'&&u.hostname!=='localhost'&&u.origin===s;}catch{return false;}
  });
  if(!origin)return payload;
  const target=new URL('/',origin);
  if(payload.type==='call'&&payload.callId)target.searchParams.set('call',payload.callId);
  if(payload.type==='message'&&payload.chatId)target.searchParams.set('chat',payload.chatId);
  const tag=payload.callId?'call:'+payload.callId:'chat:'+(payload.chatId||'messages');
  return {...payload,web_push:8030,notification:{title:payload.title||'BizBize Riders',
    body:payload.body||'Yeni bildirimin var.',lang:'tr',navigate:target.href,tag,
    silent:payload.type==='call-ended',data:{type:payload.type,callId:payload.callId,chatId:payload.chatId,expiresAt:payload.expiresAt}}};
}
export function createProvider(env:PushEnv,fetcher=fetch):PushProvider {
  const serviceAccount=parseFcmCredentials(env.FCM_SERVICE_ACCOUNT_JSON||'');
  const fcm=serviceAccount&&createFcmSender(serviceAccount,fetcher);
  const {VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey,VAPID_SUBJECT:subject}=env;
  const vapid=material(publicKey,65)&&material(privateKey,32)&&typeof subject==='string'&&
    /^(mailto:[^\s@]+@[^\s@]+|https:\/\/[^\s]+)$/.test(subject)?{publicKey,privateKey,subject}:null;
  return {
    status:{androidReady:!!fcm,...(vapid?{publicKey:vapid.publicKey}:{})},
    async send(s,payload,ttl) {
      if(ttl<=0)return 408;
      if(s.transport==='fcm')return fcm?fcm(s.address.slice(4),payload,ttl):503;
      if(!vapid||!validEndpoint(s.address)||!s.p256dh||!s.auth)return 503;
      const request=await buildPushPayload({
        data:JSON.stringify(browserPayload(payload,s.address,env.APP_ORIGINS)),
        options:{ttl:Math.min(ttl,86400),urgency:payload.type==='call'?'high':'normal'},
      },{endpoint:s.address,expirationTime:null,keys:{p256dh:s.p256dh,auth:s.auth}},vapid);
      // Workers requires its fetch_redirect_error flag for redirect:'error'.
      // Keep redirects disabled so delivery credentials never leave the approved host.
      const response=await fetcher(s.address,{...request,redirect:'manual',signal:AbortSignal.timeout(4000)});
      return response.status>=300&&response.status<400?502:response.status;
    },
  };
}

export function createNotifier(db:Database,provider:PushProvider):Notifier {
  const known=['subscribe','preferences','unsubscribe','status','test'];
  async function owned(uid:string,address:string,transport:string) {
    return first(db.query('select * from riders.subscriptions where user_id=$1 and address=$2 and transport=$3',[uid,address,transport]));
  }
  async function once() {
    if(!provider.status.androidReady&&!provider.status.publicKey)return false;
    const pending=await db.query(`with ready as (
      select o.id from riders.outbox o join riders.subscriptions s on s.id=o.subscription_id
      where not o.delivered and o.expiry>now() and o.available_at<=now() and (o.lease_until is null or o.lease_until<=now())
        and s.user_id=o.recipient_id
        and (($1::bool and s.transport='fcm') or ($2::bool and s.transport='web'))
      order by case when o.payload->>'type'='call' then 0 else 1 end,o.id
      limit 8 for update of o skip locked
    ), leased as (
      update riders.outbox o set lease_until=now()+interval '22 seconds',attempt=o.attempt+1
      from ready where o.id=ready.id returning o.*
    ) select l.id,l.subscription_id,l.actor_id,l.payload,l.attempt,l.expiry,s.transport,s.address,s.p256dh,s.auth,
       (l.actor_id=any(s.blocked_ids)) as blocked,
       (l.payload->>'type'<>'call' or exists(select 1 from riders.calls c where c.id=l.payload->>'callId'
       and c.status='ringing' and c.expires_at>now())) as current_call
       from leased l join riders.subscriptions s on s.id=l.subscription_id`,
       [provider.status.androidReady,!!provider.status.publicKey]);
    let retry=false;
    await Promise.all(pending.map(async job=>{
      const setDone=(done:boolean)=>db.query(`update riders.outbox set delivered=$2,lease_until=null,
        available_at=now()+make_interval(secs=>least(8,power(2,attempt-1)::integer))
        where id=$1 and attempt=$3`,[job.id,done,job.attempt]);
      if(job.blocked||!job.current_call){await setDone(true);return;}
      let status:number;
      const ttl=Math.ceil((Date.parse(job.expiry)-Date.now())/1000);
      if(ttl<=0){await setDone(true);return;}
      // Only the user's Android device receives an opaque caller ID; names stay in the local roster.
      const payload=job.transport==='fcm'&&job.payload.type==='call'
        ? {...job.payload,callerId:job.actor_id}:job.payload;
      try {status=await provider.send(job as Delivery,payload,ttl);}catch{status=503;}
      if(status===404||status===410){
        await db.query('delete from riders.subscriptions where id=$1',[job.subscription_id]);
        return;
      }
      const transient=[408,429].includes(status)||status>=500;
      const again=transient&&job.attempt<4;
      await setDone(!again);retry ||= again;
    }));
    return retry||pending.length===8;
  }
  return {
    status:provider.status,
    async request(uid,origin,body){
      if(typeof body.action!=='string')return [400,{error:'invalid_action'}];
      const native=body.action.startsWith('android-');
      const action=native?body.action.slice(8):body.action;
      if(!known.includes(action))return [400,{error:'unknown_action'}];
      if(native&&origin&&origin!==nativeOrigin)return [403,{error:'origin_not_allowed'}];
      if(native?!provider.status.androidReady:!provider.status.publicKey)return [503,{error:'push_not_configured'}];
      const transport=native?'fcm':'web';let address:string;let p256dh:string|null=null;let auth:string|null=null;let blockedIds:string[]=[];
      try {
        if(action==='subscribe'||action==='preferences')blockedIds=blocked(body.blockedIds);
        if(native)address=androidEndpoint(body.token);
        else if(action==='subscribe'){
          const sub=validateSubscription(body.subscription);address=sub.endpoint;p256dh=sub.p256dh;auth=sub.auth;
        } else {
          if(!validEndpoint(body.endpoint))return [400,{error:'invalid_endpoint'}];
          address=body.endpoint;
        }
        if(address.length>2048)return [400,{error:'invalid_endpoint'}];
      }catch{return [400,{error:'invalid_subscription'}];}
      if(action==='subscribe'){
        if(!await rateLimit(db,'subscribe:'+uid,12))return [429,{error:'rate_limited'}];
        const data=await first(db.query('select riders.add_subscription($1,$2,$3,$4,$5,$6,$7::uuid[]) as id',
          [uid,crypto.randomUUID(),transport,address,p256dh,auth,blockedIds]));
        if(!data?.id)return [409,{error:'subscription_unavailable'}];
        return [200,{id:data.id,userId:uid,subscribed:true,ok:true}];
      }
      if(action==='unsubscribe'){
        await db.query('delete from riders.subscriptions where user_id=$1 and address=$2 and transport=$3',[uid,address,transport]);
        return [200,{subscribed:false,ok:true}];
      }
      if(action==='preferences'){
        await db.query('update riders.subscriptions set blocked_ids=$4::uuid[] where user_id=$1 and address=$2 and transport=$3',
          [uid,address,transport,blockedIds]);
        return [200,{updated:true,ok:true}];
      }
      const subscription=await owned(uid,address,transport);
      if(action==='status')return [200,{subscribed:!!subscription,userId:uid}];
      if(!subscription)return [404,{error:'subscription_not_found'}];
      if(!await rateLimit(db,'push-test:'+uid,3))return [429,{error:'rate_limited'}];
      const now=Date.now();
      let response:number;
      try{response=await provider.send(subscription as Delivery,{type:'test',eventId:crypto.randomUUID(),eventAt:now,
        title:'Bildirim denemesi',body:'BizBize Riders bildirim gönderimi çalışıyor.',expiresAt:now+60000},60);}catch{response=503;}
      if(response===410||response===404)await db.query('delete from riders.subscriptions where id=$1 and user_id=$2',[subscription.id,uid]);
      const accepted=response>=200&&response<300;
      if(accepted)return [200,{accepted}];
      const error=response===404||response===410?'push_subscription_expired':
        response===401||response===403?'push_provider_auth':
        response===400||response===413?'push_provider_format':'push_delivery_failed';
      return [502,{error,accepted}];
    },
    async drain(retries=true){
      const next=await once();
      if(next && retries){
        await new Promise(resolve=>setTimeout(resolve,1300));
        await once();
      }
    },
  };
}
export async function cleanOutbox(db:Database) {
  await db.query('select riders.purge_expired_smoke()');
  await db.query(`with outbox as (
    delete from riders.outbox where id in(select id from riders.outbox where expiry<now()-interval '1 hour' limit 500)
  ), limits as (
    delete from riders.rate_limits where rate_key in(select rate_key from riders.rate_limits where minute<now()-interval '6 hours' limit 500)
  ), expired_sessions as (
    delete from riders.sessions where token_hash in(select token_hash from riders.sessions where expires_at<now() limit 500) returning user_id
  ), unsubscribed as (
    delete from riders.subscriptions where user_id in(select user_id from expired_sessions)
  ) delete from riders.signals where id in(select id from riders.signals where created_at<now()-interval '2 days' limit 500)`);
}
