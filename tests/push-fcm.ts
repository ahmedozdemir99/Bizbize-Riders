import assert from 'node:assert/strict';
import {generateKeyPairSync,verify} from 'node:crypto';
import {buildFcmMessage,createFcmSender,parseFcmCredentials} from '../supabase/functions/push/fcm.ts';
import {makePayload} from '../supabase/functions/push/core.ts';

const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'pem'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});
const creds=parseFcmCredentials(JSON.stringify({project_id:'riders-test-project',client_email:'fcm@riders-test-project.iam.gserviceaccount.com',private_key:privateKey,token_uri:'https://never-used.invalid'}))!;
assert(creds);
assert.equal(parseFcmCredentials('{not json'),null);
assert.equal(parseFcmCredentials(JSON.stringify({...creds,project_id:'=invalid-path/'})),null);
const now=1_800_000_000_000;
const job={id:'j1',source_table:'calls',source_id:'call_123',event_type:'call',actor_uid:'sender',expires_at:new Date(now+45000).toISOString(),created_at:new Date(now).toISOString()};
const payload=makePayload(job,{id:job.source_id,caller_id:'sender',status:'ringing',type:'audio'},now)!;
const token='fcm-test:abcdefghijklmnopqrstuvwxyz123456789';
const incoming=buildFcmMessage(token,payload,600).message;
assert.equal(incoming.data.type,'call');assert.equal(incoming.data.callId,'call_123');
assert.equal(incoming.data.expiresAt,String(now+45000));assert.deepEqual(incoming.android,{ttl:'45s',priority:'high'});
assert(!('notification' in incoming));
const cancel=makePayload({...job,event_type:'android-call-accepted',actor_uid:'callee'},{status:'connected',callee_id:'callee',id:job.source_id},now)!;
assert.equal(cancel.type,'call-ended');
assert.equal(buildFcmMessage(token,cancel,35).message.android.priority,'normal');
let calls=0, oauth=0, outcome='ok', current=now;
const send=createFcmSender(creds,async (url,init)=>{
  assert.equal(init?.redirect,'manual');
  if (url==='https://oauth2.googleapis.com/token') {
    const assertion=(init.body as URLSearchParams).get('assertion')!;
    const [header,claims,signature]=assertion.split('.');
    assert(verify('RSA-SHA256',Buffer.from(header+'.'+claims),publicKey,Buffer.from(signature,'base64url')));
    assert.equal(JSON.parse(Buffer.from(claims,'base64url').toString()).scope,'https://www.googleapis.com/auth/firebase.messaging');
    return Response.json({access_token:'short-lived-'+(++oauth),expires_in:3600});
  }
  assert.equal(url,'https://fcm.googleapis.com/v1/projects/riders-test-project/messages:send');
  assert.equal(new Headers(init.headers).get('authorization'),'Bearer short-lived-'+oauth);
  const request=JSON.parse(init.body as string);
  assert.equal(request.message.token,token);
  assert.equal(request.message.android.ttl,'43s');
  calls++;
  if(outcome==='unregistered')return Response.json({error:{details:[{'@type':'type.googleapis.com/google.firebase.fcm.v1.FcmError',errorCode:'UNREGISTERED'}]}},{status:404});
  if(outcome==='wrong-path')return new Response(null,{status:404});
  if(outcome==='redirect')return Response.redirect('https://never-used.invalid/',307);
  return Response.json({name:'messages/test'});
},()=>current);
current+=2000;
assert.deepEqual(await Promise.all([send(token,payload,45),send(token,payload,45)]),[200,200]);
assert.equal(oauth,1);assert.equal(calls,2);
outcome='unregistered';assert.equal(await send(token,payload,45),410);
outcome='wrong-path';assert.equal(await send(token,payload,45),503);
outcome='redirect';assert.equal(await send(token,payload,45),502);
let redirectedOAuth=0;
const rejectRedirect=createFcmSender(creds,async (url,init)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token');
  assert.equal(init?.redirect,'manual');
  redirectedOAuth++;
  return Response.redirect('https://never-used.invalid/',307);
},()=>current);
await assert.rejects(rejectRedirect(token,payload,45),/fcm_oauth_failed/);
assert.equal(redirectedOAuth,1);
current=now+45000;
assert.equal(await send(token,payload,45),408);
assert.equal(calls,5);
console.log('PASS: real OAuth JWT signing, token cache, data-only alert, short TTL, expired and revoked FCM tokens');

const {repository}=await import('../supabase/functions/push/repository.ts');
const receiver='33333333-3333-4333-8333-333333333333';
const caller='11111111-1111-4111-8111-111111111111';
const subscriptions=[
  {id:'fcm-recipient',user_id:receiver,transport:'fcm',group_ids:[],blocked_ids:[]},
  {id:'fcm-caller',user_id:caller,transport:'fcm',group_ids:[],blocked_ids:[]},
  {id:'web-recipient',user_id:receiver,transport:'web',group_ids:['global'],blocked_ids:[]},
  {id:'fcm-blocked',user_id:receiver,transport:'fcm',group_ids:[],blocked_ids:[caller]},
];
let queued:string[]=[];
const fakeDb={from(table:string){
  if(table==='push_deliveries') return {upsert(rows:Array<{subscription_id:string}>){queued=rows.map(x=>x.subscription_id);return {data:null};}};
  if(table!=='push_subscriptions')throw new Error('unexpected '+table);
  let rows=[...subscriptions] as Array<Record<string,any>>;
  const q={
    select(){return q;},
    eq(key:string,value:string){rows=rows.filter(x=>x[key]===value);return q;},
    neq(key:string,value:string){rows=rows.filter(x=>x[key]!==value);return q;},
    not(key:string,op:string,value:string){assert.equal(op,'cs');rows=rows.filter(x=>!x[key].includes(value.slice(1,-1)));return q;},
    contains(key:string,value:string[]){rows=rows.filter(x=>value.every(v=>x[key].includes(v)));return q;},
    order(){return q;},
    limit(max:number){return Promise.resolve({data:rows.slice(0,max)});}
  };
  return q;
}};
const repo=repository(fakeDb);
const event={...job,actor_uid:caller,source_table:'messages',event_type:'message'};
await repo.prepareDeliveries(event,{recipient_id:receiver,group_id:'dm_'+[caller,receiver].sort().join('_')});
assert.deepEqual(queued,['fcm-recipient','web-recipient']);
await repo.prepareDeliveries(event,{recipient_id:receiver,group_id:'dm_forged-route'});
assert.deepEqual(queued,['web-recipient']);
await repo.prepareDeliveries(event,{recipient_id:null,group_id:'global'});
assert.deepEqual(queued,['web-recipient']);
await repo.prepareDeliveries({...job,actor_uid:receiver,event_type:'android-call-accepted'},{callee_id:receiver});
assert.deepEqual(queued,['fcm-recipient','fcm-blocked']);
console.log('PASS: FCM direct-only outbox fan-out, blocked recipients and multi-device call dismissal');
