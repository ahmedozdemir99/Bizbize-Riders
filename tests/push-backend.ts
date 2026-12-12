import assert from 'node:assert/strict';
import {createECDH,randomBytes,createDecipheriv,hkdfSync} from 'node:crypto';
import webpush from 'web-push';
import {createHandler} from '../supabase/functions/push/http.ts';
import {dispatchOne,makePayload,validEndpoint,validateSubscription,type Job,type PushRepository,type Subscription} from '../supabase/functions/push/core.ts';

const key=createECDH('prime256v1');key.generateKeys();const auth=randomBytes(16);
const subscription:Subscription={id:'s1',user_id:'recipient',endpoint:'https://fcm.googleapis.com/fcm/send/test',p256dh:key.getPublicKey().toString('base64url'),auth:auth.toString('base64url')};
const job:Job={id:'j1',source_table:'calls',source_id:'call1',event_type:'call',actor_uid:'sender',expires_at:new Date(Date.now()+45000).toISOString(),created_at:new Date().toISOString()};
let complete=false,released=false,removed=false,attempts=0,delivered=false;
const repo:PushRepository={async claimJob(){return job;},async getSource(){return {id:'call1',caller_id:'sender',callee_id:'recipient',status:'ringing',type:'video'};},async prepareDeliveries(){},async dueDeliveries(){return delivered?[]:[{subscription,attempts}];},async sent(){delivered=true;},async failed(_j,_s,n,permanent){attempts=n;if(permanent)delivered=true;},async removeSubscription(){removed=true;delivered=true;},async pending(){return !delivered;},async finish(){complete=true;},async release(){released=true;}};
assert(!validEndpoint('http://127.0.0.1/private'));assert(!validEndpoint('https://fcm.googleapis.com.attacker.test/push'));assert(!validEndpoint('https://fcm.googleapis.com:8443/push'));assert(!validEndpoint('https://user@web.push.apple.com/test'));
assert(validEndpoint('https://web.push.apple.com/endpoint'));
assert.throws(()=>validateSubscription({endpoint:subscription.endpoint,keys:{p256dh:'bad',auth:'bad'}}));
const payload=makePayload(job,await repo.getSource(job),Date.now())!;assert(payload);assert.equal(makePayload(job,{status:'connected'},Date.now()),null);
assert.equal(makePayload({...job,expires_at:new Date(0).toISOString()},await repo.getSource(job),Date.now()),null);
await dispatchOne(repo,async()=>503);assert.equal(attempts,1);assert(released);assert(!complete);
released=false;await dispatchOne(repo,async()=>201);assert(delivered&&complete);
let duplicate=0;await dispatchOne(repo,async()=>{duplicate++;return 201;});assert.equal(duplicate,0);
delivered=false;complete=false;await dispatchOne(repo,async()=>410);assert(removed&&complete);
const gateway=createHandler({origin:'https://riders.test',publicKey:'public',workerSecret:'worker-secret',repo,
 authenticate:async token=>token==='good'?'owner':null,
 save:async(user,s)=>{assert.equal(user,'owner');assert.equal(s.endpoint,subscription.endpoint);return 's1';},remove:async()=>{},own:async(user)=>user==='owner'?subscription:null,preferences:async()=>{},send:async()=>201});
const request=(body:unknown,token?:string,origin='https://riders.test')=>gateway(new Request('https://push.test/',{method:'POST',headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}));
assert.equal((await request({action:'subscribe'})).status,401);
assert.equal((await request({action:'dispatch'},'good')).status,401);
assert.equal((await request({action:'test',endpoint:subscription.endpoint},'good','https://evil.test')).status,403);
assert.equal((await request({action:'subscribe',userId:'victim',subscription:{endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},groupIds:['global']},'good')).status,200);
assert.equal((await request({action:'test',endpoint:subscription.endpoint},'good')).status,200);
assert.equal((await request({action:'subscribe',subscription:{endpoint:'https://127.0.0.1/secret',keys:{} }},'good')).status,400);
// Generate a real RFC 8291 request and decrypt it with the browser's private key.
const vapid=webpush.generateVAPIDKeys();
const encrypted=webpush.generateRequestDetails({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},JSON.stringify(payload),{TTL:45,vapidDetails:{subject:'mailto:test@example.com',...vapid}});
const body=Buffer.from(encrypted.body!);const salt=body.subarray(0,16),serverPublic=body.subarray(21,21+body[20]);
const shared=key.computeSecret(serverPublic);
const info=Buffer.concat([Buffer.from('WebPush: info\0'),key.getPublicKey(),serverPublic]);
const ikm=Buffer.from(hkdfSync('sha256',shared,auth,info,32));
const cek=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16));
const nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12));
const ciphertext=body.subarray(21+body[20]);const decipher=createDecipheriv('aes-128-gcm',cek,nonce);decipher.setAuthTag(ciphertext.subarray(-16));
const plaintext=Buffer.concat([decipher.update(ciphertext.subarray(0,-16)),decipher.final()]);
assert.equal(plaintext.at(-1),2);assert.deepEqual(JSON.parse(plaintext.subarray(0,-1).toString()),payload);
assert.equal(encrypted.headers.TTL,45);assert(String(encrypted.headers.Authorization).startsWith('vapid '));
console.log('PASS: push gateway authentication/origin/SSRF validation, durable retry, expired/revoked delivery, deduplication and real encrypted Web Push payload');

const androidToken='test_token:abcdefghijklmnopqrstuvwxyz_1234567';
const nativeSubscription:Subscription={id:'fcm-1',user_id:'owner',endpoint:'fcm:'+androidToken,p256dh:'',auth:'',transport:'fcm'};
let nativeSaved=false,nativeRemoved=false,nativeTests=0;
const nativeGateway=createHandler({origin:'https://riders.test',androidOrigin:'https://localhost',publicKey:'',workerSecret:'worker-secret',androidReady:true,webReady:false,repo,
 authenticate:async token=>token==='good'?'owner':token==='other'?'other':null,
 save:async()=>{throw Error('not reached');},
 subscribeAndroid:async(user,endpoint,blocked)=>{assert.equal(user,'owner');assert.equal(endpoint,nativeSubscription.endpoint);assert.deepEqual(blocked,['blocked']);nativeSaved=true;return nativeSubscription.id;},
 remove:async(user,endpoint)=>{assert.equal(endpoint,nativeSubscription.endpoint);if(user==='owner')nativeRemoved=true;},
 own:async(user,endpoint)=>nativeSaved&&!nativeRemoved&&user==='owner'&&endpoint===nativeSubscription.endpoint?nativeSubscription:null,
 preferences:async()=>{},
 send:async(s,p,ttl)=>{assert.deepEqual(s,nativeSubscription);assert.equal(p.type,'test');assert.equal(p.chatId,undefined);assert.equal(ttl,60);nativeTests++;return 200;}
});
const nativeRequest=(action:string,token:string,origin='https://localhost',rawToken=androidToken)=>nativeGateway(new Request('https://push.test/',{
  method:'POST',headers:{origin,'authorization':'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({action,token:rawToken,blockedIds:['blocked'],userId:'forged'})
}));
assert.equal((await nativeRequest('android-subscribe','bad')).status,401);
assert.equal((await nativeRequest('android-subscribe','good','https://evil.test')).status,403);
assert.equal((await nativeRequest('android-subscribe','good','https://localhost','https://bad.invalid/')).status,400);
let accepted=await nativeRequest('android-subscribe','good');
assert.equal(accepted.status,200);assert.equal(accepted.headers.get('access-control-allow-origin'),'https://localhost');
assert.deepEqual(await accepted.json(),{id:'fcm-1',userId:'owner',subscribed:true,ok:true});
assert.deepEqual(await (await nativeRequest('android-status','other')).json(),{subscribed:false,userId:'other'});
assert.equal((await nativeRequest('android-test','other')).status,404);
assert.equal(nativeTests,0);
assert.deepEqual(await (await nativeRequest('android-test','good')).json(),{accepted:true});
assert.equal(nativeTests,1);
assert.equal((await nativeRequest('android-unsubscribe','other')).status,200);
assert(!nativeRemoved);
assert.equal((await nativeRequest('android-unsubscribe','good')).status,200);
assert.deepEqual(await (await nativeRequest('android-status','good')).json(),{subscribed:false,userId:'owner'});
console.log('PASS: Android-only credentials, exact native origin, authenticated token ownership and test alert contract');

// Same authorized account can receive a single invitation on Android and in
// the iPhone home-screen web app. The outbox selects a transport per device.
{
  const apple = {...subscription,id:'iphone',endpoint:'https://web.push.apple.com/endpoint'};
  const android = {...nativeSubscription,user_id:'recipient'};
  const sent=new Map<string,string>();
  const account:PushRepository={...repo,
    async dueDeliveries(){return [apple,android].filter(entry=>!sent.has(entry.id)).map(subscription=>({subscription,attempts:0}));},
    async sent(_j,target){assert(!sent.has(target.id));sent.set(target.id,'sent');},
    async pending(){return sent.size!==2;},
    async finish(){assert.equal(sent.size,2);},
  };
  const paths:string[]=[];
  await dispatchOne(account,async (target,notice,ttl)=>{
    assert.equal(target.user_id,'recipient');
    assert.equal(notice.type,'call');
    assert.equal(notice.callId,'call1');
    assert(ttl>0&&ttl<=45);
    paths.push(target.transport==='fcm'?'android':'iphone-web');
    return 201;
  });
  assert.deepEqual(paths,['iphone-web','android']);
  await dispatchOne(account,async()=>{throw Error('A previously delivered alert cannot be sent again');});
  console.log('PASS: Android FCM + iPhone Web Push dispatch and per-device deduplication');
}
