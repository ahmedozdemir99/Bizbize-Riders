import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createECDH,randomBytes,createDecipheriv,hkdfSync} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
import {createNotifier,createProvider,type PushProvider} from '../src/push';
import type {Database} from '../src/db';
import {mintInvite,verifyInvite} from '../src/invites';

const storage=new PGlite();
const schema=await readFile(new URL('../schema.sql',import.meta.url),'utf8');
await storage.exec(schema);await storage.exec(schema);
const inviteMigration=await readFile(new URL('../migrations/001_invites.sql',import.meta.url),'utf8');
await storage.exec(inviteMigration);await storage.exec(inviteMigration);
const groupMigration=await readFile(new URL('../migrations/002_private_groups.sql',import.meta.url),'utf8');
await storage.exec(groupMigration);await storage.exec(groupMigration);
const groupManagement=await readFile(new URL('../migrations/003_group_management.sql',import.meta.url),'utf8');
await storage.exec(groupManagement);await storage.exec(groupManagement);
const groupMeetups=await readFile(new URL('../migrations/005_ride_meetups.sql',import.meta.url),'utf8');
await storage.exec(groupMeetups);await storage.exec(groupMeetups);
const mediaMigration=await readFile(new URL('../migrations/004_direct_attachments.sql',import.meta.url),'utf8');
await storage.exec(mediaMigration);await storage.exec(mediaMigration);
const directExtras=await readFile(new URL('../migrations/006_direct_chat_extras.sql',import.meta.url),'utf8');
await storage.exec(directExtras);await storage.exec(directExtras);
for(const file of ['007_personal_call_history.sql','008_live_location.sql','009_direct_chat_clear.sql','010_command_upcoming.sql','011_direct_message_hide.sql','012_group_message_tools.sql','019_private_contacts.sql']){
 const migration=await readFile(new URL('../migrations/'+file,import.meta.url),'utf8');
 await storage.exec(migration);await storage.exec(migration);
}
const db:Database={async query(text,values=[]){return (await storage.query(text,values)).rows as any[];}};
const deliveries:Array<{address:string;payload:Record<string,any>;ttl:number}>=[];
const fakePush:PushProvider={
 status:{androidReady:true,publicKey:'test-key'},
 async send(sub,payload,ttl){deliveries.push({address:sub.address,payload,ttl});return 201;}
};
const notifier=createNotifier(db,fakePush);
const accessCode='testing-ONLY-black-dry-snow-rain';
const app=createApp(db,{inviteSigningKey:accessCode,origins:['https://riders-pilot.test']},notifier);
const ctx={pending:[] as Promise<unknown>[],waitUntil(p:Promise<unknown>){this.pending.push(p);}};
async function call(path:string,method='GET',body?:unknown,token?:string,origin='https://localhost') {
 const res=await app(new Request('https://api-pilot.test/v1'+path,{
   method,headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
   ...(body!==undefined?{body:JSON.stringify(body)}:{})
 }),ctx);
 let value: any;
 try{value=await res.json();}catch{value=null;}
 return {status:res.status,value,headers:res.headers};
}
async function drain() {
 while(ctx.pending.length)await Promise.all(ctx.pending.splice(0));
}
assert.equal((await call('/health')).status,200);
assert.equal((await call('/peers')).status,401);
assert.equal((await call('/session','POST',{name:'Trial',accessCode:'wrong'})).status,401);
assert.equal((await call('/session','POST',{name:'Trial',accessCode},undefined,'https://attacker.test')).status,403);
assert.equal((await call('/session','POST',{name:'Trial',accessCode})).status,401,'admin secret must not create accounts');
const issued=()=>mintInvite(accessCode,Date.now()+600000);
const usedInvite=await issued();
const people=[];
for (const name of ['Aylin','Baran','Cem']) {
 const registration=await call('/session','POST',{name,accessCode:name==='Aylin'?usedInvite:await issued()});
 assert.equal(registration.status,201,JSON.stringify(registration));
 assert.match(registration.value.token,/^[a-f0-9]{64}$/);
 assert.equal(registration.value.user.name,name);
 people.push(registration.value);
}
assert.equal((await call('/session','POST',{name:'Second device',accessCode:usedInvite})).status,409);
const [a,b,c]=people;const aId=a.user.id,bId=b.user.id,cId=c.user.id;
// Fixture participants have already chosen to connect.
for(const [left,right] of [[aId,bId],[aId,cId],[bId,cId]])
  await db.query('insert into riders.contact_pairs values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid))',[left,right]);

const hashes=await db.query('select token_hash from riders.sessions');
assert.equal(hashes.length,3);assert(!hashes.some(x=>people.some(p=>x.token_hash===p.token)));
assert.equal((await call('/session','GET',undefined,a.token)).value.user.id,aId);
const list=await call('/peers','GET',undefined,a.token);
assert.deepEqual(list.value.peers.map(x=>x.name),['Baran','Cem']);

const bFcm='test:BARAN_0123456789abcdef0123456789';
const cFcm='test:CEM_0123456789abcdef0123456789';
const key=createECDH('prime256v1');key.generateKeys();const webAuth=randomBytes(16).toString('base64url');
const bWeb='https://web.push.apple.com/fixture-device';
const bWebSub={endpoint:bWeb,expirationTime:null,keys:{p256dh:key.getPublicKey().toString('base64url'),auth:webAuth}};
const push=async(action:string,body:unknown,token:string,origin?:string)=>call('/push','POST',{action,...body},token,origin);
assert.equal((await push('android-subscribe',{token:bFcm,userId:aId},b.token)).status,200);
assert.equal((await push('android-subscribe',{token:bFcm},c.token)).status,409);
assert.equal((await push('android-test',{token:bFcm},c.token)).status,404);
assert.equal((await push('android-subscribe',{token:cFcm},c.token)).status,200);
assert.equal((await push('subscribe',{subscription:bWebSub},b.token,'https://riders-pilot.test')).status,200);
assert.equal((await push('android-status',{token:bFcm},c.token)).value.subscribed,false);
assert.equal((await push('android-unsubscribe',{token:bFcm},c.token)).status,200);
assert.equal((await push('android-status',{token:bFcm},b.token)).value.subscribed,true);
assert.equal((await push('android-test',{token:bFcm},b.token)).value.accepted,true);
assert.equal(deliveries.pop()!.payload.type,'test');

const sent=await call('/messages','POST',{peerId:bId,text:'Yola çıktım.',senderId:cId},a.token);
assert.equal(sent.status,201,JSON.stringify(sent));
assert.equal(sent.value.message.senderId,aId);
assert.equal(sent.value.message.recipientId,bId);
assert.equal((await call('/inbox')).status,401);
const sentInbox=(await call('/inbox','GET',undefined,a.token)).value.threads;
const readInbox=(await call('/inbox','GET',undefined,b.token)).value.threads;
assert.deepEqual(sentInbox.map(x=>[x.id,x.preview,x.mine,x.unread]),[[bId,'Yola çıktım.',true,false]]);
assert.deepEqual(readInbox.map(x=>[x.id,x.preview,x.mine,x.unread]),[[aId,'Yola çıktım.',false,true]]);
assert.deepEqual((await call('/inbox?userId='+aId,'GET',undefined,c.token)).value.threads,[]);
assert.deepEqual((await call('/inbox','GET',undefined,a.token)).value.recent,[{id:bId,name:'Baran'}]);
assert.deepEqual((await call('/inbox?userId='+aId,'GET',undefined,c.token)).value.recent,[]);

assert.match(sent.value.message.createdAt,/^\d{4}-\d\d-\d\dT.*Z$/);
await drain();
assert.deepEqual(deliveries.map(x=>x.address).sort(),['fcm:'+bFcm,bWeb].sort());
for(const x of deliveries){
 assert.equal(x.payload.type,'message');assert.equal(x.payload.chatId,'dm_'+[aId,bId].sort().join('_'));
 assert(!JSON.stringify(x.payload).includes('Yola çıktım.'));
}
assert.deepEqual((await call('/messages?peerId='+aId,'GET',undefined,b.token)).value.messages,[sent.value.message]);
assert.deepEqual((await call('/messages?peerId='+aId,'GET',undefined,c.token)).value.messages,[]);
assert.deepEqual((await call('/messages?peerId='+bId,'GET',undefined,c.token)).value.messages,[]);
assert.equal((await call('/messages?peerId='+aId,'GET',undefined,a.token)).status,400);
await push('android-preferences',{token:bFcm,blockedIds:[aId]},b.token);
await push('preferences',{endpoint:bWeb,blockedIds:[aId]},b.token,'https://riders-pilot.test');
deliveries.length=0;
assert.equal((await call('/messages','POST',{peerId:bId,text:'İkinci mesaj'},a.token)).status,201);
await drain();assert.equal(deliveries.length,0);
await push('android-preferences',{token:bFcm,blockedIds:[]},b.token);
await push('preferences',{endpoint:bWeb,blockedIds:[]},b.token,'https://riders-pilot.test');

const attachmentInput={peerId:bId,name:'rotam.pdf',mime:'application/pdf',base64:btoa('%PDF-1.0 synthetic payload')};
assert.equal((await call('/attachments','POST',attachmentInput)).status,401);
assert.equal((await call('/attachments','POST',{...attachmentInput,mime:'text/html'},a.token)).status,400);
assert.equal((await call('/attachments','POST',{...attachmentInput,base64:btoa('<script>bad</script>')},a.token)).status,400);
assert.equal((await call('/attachments','POST',{...attachmentInput,peerId:crypto.randomUUID()},a.token)).status,409);
const fileSent=await call('/attachments','POST',{...attachmentInput,senderId:cId},a.token);
assert.equal(fileSent.status,201,JSON.stringify(fileSent.value));
assert.equal(fileSent.value.message.senderId,aId);
const fileId=fileSent.value.message.id;
assert.equal((await call('/attachments/'+fileId)).status,401);
assert.equal((await call('/attachments/'+fileId,'GET',undefined,c.token)).status,404);
for(const participant of [a,b]){
 const got=await call('/attachments/'+fileId,'GET',undefined,participant.token);
 assert.equal(got.status,200);assert.equal(got.value.label,'rotam.pdf');assert.equal(got.value.base64,attachmentInput.base64);
}
await drain();assert(deliveries.every(({payload})=>!JSON.stringify(payload).includes('rotam.pdf')));
deliveries.length=0;
console.log('PASS: authenticated direct attachment, MIME validation, participant-only download, and private push preview.');
const mid=sent.value.message.id;
const dm=(token:string,peer:string)=>call('/messages?peerId='+peer,'GET',undefined,token);
const read=(token:string|undefined,peer:string,ids:string[])=>call('/messages/read','POST',{peerId:peer,ids},token);
const react=(token:string|undefined,emoji:unknown)=>call('/messages/'+mid+'/reaction','POST',{emoji,userId:aId},token);
assert.equal((await read(undefined,aId,[mid])).status,401);
assert.equal((await read(a.token,bId,[mid])).status,200); // Sender cannot mark their own outgoing message.
assert.equal((await read(c.token,aId,[mid])).status,200); // No oracle for outsiders.
assert(!((await dm(a.token,bId)).value.messages.find(m=>m.id===mid).read));
assert.equal((await read(b.token,cId,[mid])).status,200); // Wrong conversation cannot mark it.
assert(!((await dm(a.token,bId)).value.messages.find(m=>m.id===mid).read));
assert.equal((await read(b.token,aId,[mid,mid])).status,200);
assert.equal((await dm(a.token,bId)).value.messages.find(m=>m.id===mid).read,true);
assert.equal((await read(b.token,aId,['invalid'])).status,400);
assert.equal((await react(undefined,'👍')).status,401);
assert.equal((await react(c.token,'👍')).status,404);
assert.equal((await react(b.token,'custom')).status,400);
assert.equal((await react(b.token,'❤️')).status,200);
assert.deepEqual((await dm(a.token,bId)).value.messages.find(m=>m.id===mid).reactions,[{emoji:'❤️',mine:false}]);
assert.deepEqual((await dm(b.token,aId)).value.messages.find(m=>m.id===mid).reactions,[{emoji:'❤️',mine:true}]);
assert.equal((await react(a.token,'❤️')).status,200);
assert.equal((await react(b.token,'😂')).status,200);
assert.equal((await react(b.token,null)).status,200);
assert.deepEqual((await dm(a.token,bId)).value.messages.find(m=>m.id===mid).reactions,[{emoji:'❤️',mine:true}]);
const quote=(token:string,peer:string,replyTo:string)=>call('/messages','POST',{peerId:peer,text:'Yanıt.',replyTo},token);
assert.equal((await quote(c.token,aId,mid)).status,404);
assert.equal((await quote(a.token,cId,mid)).status,404);
const reply=await quote(b.token,aId,mid);
assert.equal(reply.status,201,JSON.stringify(reply.value));
assert.deepEqual(reply.value.message.replyTo,{id:mid,senderId:aId,text:'Yola çıktım.'});
assert.deepEqual((await dm(a.token,bId)).value.messages.find(m=>m.id===reply.value.message.id).replyTo,reply.value.message.replyTo);
assert.deepEqual((await quote(b.token,aId,fileId)).value.message.replyTo,{id:fileId,senderId:aId,text:'Ek dosya',attachment:{label:'rotam.pdf',mime:'application/pdf'}});
const loc=(await call('/messages','POST',{peerId:bId,text:'[Riders konumu] 41.01000,39.71500'},a.token)).value.message;
assert.deepEqual((await quote(b.token,aId,loc.id)).value.message.replyTo,{id:loc.id,senderId:aId,text:'Konum',location:{latitude:41.01,longitude:39.715}});
await drain();
assert(deliveries.every(({payload})=>!JSON.stringify(payload).includes('Yola çıktım.')&&!JSON.stringify(payload).includes('Yanıt.')));
deliveries.length=0;
console.log('PASS: recipient-only read, six scoped reactions, same-pair replies and private quote sanitization.');

assert.equal((await call('/live-location','POST',{peerId:bId,latitude:41,longitude:39})).status,401);
assert.equal((await call('/live-location','POST',{peerId:bId,latitude:91,longitude:39},a.token)).status,400);
const live=await call('/live-location','POST',{peerId:bId,latitude:41,longitude:39,senderId:cId},a.token);
assert.equal(live.status,201);
const liveId=live.value.location.id;
assert.equal(live.value.location.senderId,aId);
assert.equal((await call('/live-location?peerId='+aId,'GET',undefined,c.token)).value.locations.length,0);
assert.equal((await call('/live-location?peerId='+aId,'GET',undefined,b.token)).value.locations[0].id,liveId);
assert.equal((await call('/live-location/'+liveId,'PATCH',{latitude:41.01,longitude:39.01},b.token)).status,404);
assert.equal((await call('/live-location/'+liveId,'DELETE',undefined,b.token)).status,200);
const changedLive=await call('/live-location/'+liveId,'PATCH',{latitude:41.01,longitude:39.01},a.token);
assert.equal(changedLive.value.location.latitude,41.01);
assert.equal(changedLive.value.location.expiresAt,live.value.location.expiresAt);
assert.equal((await call('/live-location/'+liveId,'DELETE',undefined,a.token)).status,200);
assert.equal((await call('/live-location/'+liveId,'PATCH',{latitude:41.01,longitude:39.01},a.token)).status,404);
assert.equal((await call('/live-location?peerId='+aId,'GET',undefined,b.token)).value.locations.length,0);
assert.equal((await call('/live-location','POST',{peerId:bId,latitude:41,longitude:39,durationMinutes:999},a.token)).status,400);
for(const minutes of [60,480]){
 const grant=await call('/live-location','POST',{peerId:bId,latitude:41,longitude:39,durationMinutes:minutes},a.token);
 assert.equal(grant.status,201);
 const elapsed=Date.parse(grant.value.location.expiresAt)-Date.parse(grant.value.location.updatedAt);
 assert.equal(elapsed,minutes*60000);
}
const expiredLive=await call('/live-location','POST',{peerId:bId,latitude:41,longitude:39},a.token);
await db.query("update riders.live_location set expires_at=now()-interval '1 second' where id=$1",[expiredLive.value.location.id]);
assert.equal((await call('/live-location?peerId='+aId,'GET',undefined,b.token)).value.locations.length,0);
console.log('PASS: live location owner-only, latest point, participant access, stop and expiry.');
const offer={type:'offer',sdp:'v=0\r\ns=example offer\r\n'};
const answer={type:'answer',sdp:'v=0\r\ns=example answer\r\n'};
const candidate={candidate:'candidate:1 1 UDP 2122252543 192.0.2.1 12345 typ host',sdpMid:'0',sdpMLineIndex:0};
const ringing=await call('/calls','POST',{peerId:bId,kind:'video',offer},a.token);
assert.equal(ringing.status,201,JSON.stringify(ringing));
const {id}=ringing.value.call;
assert.match(id,/^call_/);
assert.equal(ringing.value.call.status,'ringing');
await drain();
assert.deepEqual(deliveries.map(x=>x.payload.type),['call','call']);
assert(deliveries.every(x=>x.payload.callId===id&&x.ttl>0&&x.ttl<=45));
assert.deepEqual((await call('/calls','GET',undefined,c.token)).value.calls,[]);
assert.equal((await call('/calls','GET',undefined,b.token)).value.calls[0].id,id);
assert.equal((await call('/calls','POST',{peerId:bId,kind:'audio',offer},c.token)).status,409);
assert.equal((await call('/calls/'+id+'/signals','GET',undefined,c.token)).status,404);
assert.equal((await call('/calls/'+id+'/signals','POST',{candidate},c.token)).status,404);
assert.equal((await call('/calls/'+id+'/signals','POST',{candidate},a.token)).status,201);
assert.equal((await call('/calls/'+id+'/signals','POST',{candidate:{...candidate,usernameFragment:'reply'}},b.token)).status,201);
assert.deepEqual((await call('/calls/'+id+'/signals','GET',undefined,b.token)).value.signals[0].candidate.candidate,candidate.candidate);
assert.equal((await call('/calls/'+id+'/signals','GET',undefined,a.token)).value.signals[0].candidate.usernameFragment,'reply');
assert.equal((await call('/calls/'+id,'PATCH',{status:'connected',answer},c.token)).status,404);
assert.equal((await call('/calls/'+id,'PATCH',{status:'connected',answer},a.token)).status,404);
const accepted=await call('/calls/'+id,'PATCH',{status:'connected',answer},b.token);
assert.equal(accepted.status,200,JSON.stringify(accepted));
assert.deepEqual(accepted.value.call.answer,answer);
assert.equal((await call('/calls?peerId='+bId,'GET',undefined,a.token)).value.calls[0].status,'connected');
await drain();assert.equal(deliveries.filter(d=>d.payload.type==='call-ended').length,2);
assert.equal((await call('/calls/'+id,'PATCH',{status:'rejected'},b.token)).status,404);
assert.equal((await call('/calls/'+id,'PATCH',{status:'ended'},c.token)).status,404);
assert.equal((await call('/calls/'+id,'PATCH',{status:'ended'},a.token)).value.call.status,'ended');
await drain();
assert.equal((await call('/calls/'+id+'/signals','POST',{candidate},b.token)).status,404);
// Read-only history is session-scoped and excludes raw offer/answer/ICE material.
assert.equal((await call('/call-history')).status,401);
const historyA=(await call('/call-history','GET',undefined,a.token)).value.calls;
assert.deepEqual(historyA,[{id,peerId:bId,peerName:'Baran',kind:'video',direction:'outgoing',status:'ended',createdAt:ringing.value.call.createdAt}]);
assert.equal((await call('/call-history','GET',undefined,b.token)).value.calls[0].direction,'incoming');
assert.deepEqual((await call('/call-history?userId='+aId,'GET',undefined,c.token)).value.calls,[]);
assert.equal((await call('/call-history/'+id,'DELETE')).status,401);
assert.equal((await call('/call-history/'+id,'DELETE',undefined,c.token)).status,404);
assert.equal((await call('/call-history/'+id,'DELETE',undefined,a.token)).value.removed,1);
assert.equal((await call('/call-history/'+id,'DELETE',undefined,a.token)).value.removed,0);
assert.deepEqual((await call('/call-history','GET',undefined,a.token)).value.calls,[]);
assert.equal((await call('/call-history','GET',undefined,b.token)).value.calls[0].id,id);
assert.equal((await call('/calls?peerId='+bId,'GET',undefined,a.token)).value.calls[0].id,id);



// The native device resolves only an opaque caller ID with its local roster. The web payload stays private.
const identityTargets=deliveries.filter(d=>d.payload.type==='call'&&d.payload.callId===id);
assert.equal(identityTargets.find(d=>d.address==='fcm:'+bFcm)?.payload.callerId,aId);
assert.equal(identityTargets.find(d=>d.address===bWeb)?.payload.callerId,undefined);
assert(identityTargets.some(d=>d.address===bWeb));
const rejected=await call('/calls','POST',{peerId:bId,kind:'audio',offer},a.token);
assert.equal(rejected.status,201);
assert.equal((await call('/calls/'+rejected.value.call.id,'PATCH',{status:'rejected'},b.token)).value.call.status,'rejected');
await drain();
const expired=await call('/calls','POST',{peerId:bId,kind:'audio',offer},a.token);
assert.equal(expired.status,201);
assert.equal((await call('/call-history/'+expired.value.call.id,'DELETE',undefined,a.token)).status,404);
assert.equal((await call('/call-history','DELETE',undefined,a.token)).value.removed,1);
assert.equal((await call('/calls?peerId='+bId,'GET',undefined,a.token)).value.calls[0].status,'ringing');

await db.query(`update riders.calls set expires_at=now()-interval '1 second' where id=$1`,[expired.value.call.id]);
assert.equal((await call('/calls/'+expired.value.call.id,'PATCH',{status:'connected',answer},b.token)).status,404);
assert.equal((await call('/calls','GET',undefined,b.token)).value.calls[0].status,'ended');
await drain();
assert.equal((await call('/session','DELETE',undefined,c.token)).status,200);
assert.equal((await call('/peers','GET',undefined,c.token)).status,401);
assert.equal((await db.query('select id from riders.subscriptions where user_id=$1',[cId])).length,0);
console.log('PASS: invite-only hashed bearer sessions, peer isolation, native+iPhone push routing, block/unsubscribe scope, two-user voice/video signaling, accept/reject/end/expire');

const expiredInvite=await mintInvite(accessCode,Date.now()-2000);
const longInvite=await mintInvite(accessCode,Date.now()+90000000);
assert.equal(await verifyInvite(expiredInvite,accessCode),null);
assert.equal(await verifyInvite(longInvite,accessCode),null);
const tampered=usedInvite.slice(0,-7)+'AAAAAAA';
assert.equal(await verifyInvite(tampered,accessCode),null);
const group=crypto.randomUUID(), different=crypto.randomUUID();
const expiry=Date.now()+600000;
const smokeInvite=await mintInvite(accessCode,expiry,group);
const concurrent=await Promise.all([
  call('/session','POST',{name:'Smoke A',accessCode:smokeInvite}),
  call('/session','POST',{name:'Smoke Replay',accessCode:smokeInvite})
]);
assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
const x=concurrent.find(r=>r.status===201)!.value;
const y=(await call('/session','POST',{name:'Smoke B',accessCode:await mintInvite(accessCode,expiry,group)})).value;
const z=(await call('/session','POST',{name:'Smoke C',accessCode:await mintInvite(accessCode,expiry,different)})).value;
assert(x.token&&y.token&&z.token);
assert.deepEqual((await call('/peers','GET',undefined,x.token)).value.peers.map(u=>u.id),[y.user.id]);
assert.deepEqual((await call('/peers','GET',undefined,z.token)).value.peers,[]);
assert.deepEqual((await call('/peers','GET',undefined,a.token)).value.peers.map(u=>u.id).sort(),[bId,cId].sort());
assert.equal((await call('/messages','POST',{peerId:aId,text:'Isolated'},x.token)).status,404);
assert.equal((await call('/messages','POST',{peerId:x.user.id,text:'Isolated'},a.token)).status,404);
assert.equal((await call('/messages','POST',{peerId:z.user.id,text:'Isolated'},x.token)).status,404);
assert.equal((await call('/calls','POST',{peerId:aId,kind:'audio',offer},x.token)).status,409);
assert.equal((await call('/calls','POST',{peerId:x.user.id,kind:'audio',offer},a.token)).status,409);
assert.equal((await push('android-subscribe',{token:'test:smoke012345678901234'},x.token)).status,403);
assert.equal((await call('/messages','POST',{peerId:y.user.id,text:'Synthetic only'},x.token)).status,201);
const smokeCall=await call('/calls','POST',{peerId:y.user.id,kind:'audio',offer},x.token);
assert.equal(smokeCall.status,201);
await drain();
// Private group lifecycle with membership and cohort enforced by the API and SQL.
await db.query("delete from riders.rate_limits where rate_key like 'signup:%'"); // Isolated suite already exercised signup.
const d=(await call('/session','POST',{name:'Derya',accessCode:await issued()})).value;
assert(d.token);
await db.query('insert into riders.contact_pairs values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid))',[aId,d.user.id]);
assert.equal((await call('/ride-groups')).status,401);
assert.equal((await call('/ride-groups','POST',{name:' '},a.token)).status,400);
const createdGroup=await call('/ride-groups','POST',{name:'Özel Kortej',ownerId:cId},a.token);
assert.equal(createdGroup.status,201,JSON.stringify(createdGroup));
const gid=createdGroup.value.group.id;
const gc='/ride-groups/'+gid;
assert.equal((await call('/ride-groups','GET',undefined,a.token)).value.groups[0].owner,true);
assert.deepEqual((await call('/ride-groups','GET',undefined,b.token)).value.groups,[]);
assert.equal((await call(gc+'/messages','GET',undefined,b.token)).status,404);
assert.equal((await call(gc+'/messages','POST',{text:'Gizli yazma'},b.token)).status,404);
assert.equal((await call(gc+'/invite','POST',{peerId:bId},d.token)).status,404);
assert.equal((await call(gc+'/invite','POST',{peerId:x.user.id},a.token)).status,404);
assert.equal((await call(gc+'/invite','POST',{peerId:bId},a.token)).status,201);
assert.equal((await call('/ride-groups','GET',undefined,b.token)).value.invites[0].id,gid);
assert.equal((await call(gc+'/answer','POST',{accept:true},d.token)).status,404);
assert.equal((await call(gc+'/messages','POST',{text:'Katılmadan önce'},a.token)).status,201);
assert.equal((await call(gc+'/answer','POST',{accept:true},b.token)).status,200);
assert.equal((await call(gc+'/answer','POST',{accept:true},b.token)).status,404);
assert.deepEqual((await call(gc+'/messages','GET',undefined,b.token)).value.messages,[]);
assert.equal((await call('/ride-groups','GET',undefined,b.token)).value.groups[0].owner,false);
assert.equal((await call(gc+'/invite','POST',{peerId:d.user.id},b.token)).status,404);
assert.equal((await call(gc+'/invite','POST',{peerId:d.user.id},a.token)).status,201);
assert.equal((await call(gc+'/answer','POST',{accept:false},d.token)).status,200);
assert.deepEqual((await call('/ride-groups','GET',undefined,d.token)).value.invites,[]);
assert.equal((await call(gc+'/messages','GET',undefined,d.token)).status,404);
const groupText=await call(gc+'/messages','POST',{text:'Toplanma tamam',senderId:cId},b.token);
assert.equal(groupText.status,201);
assert.equal(groupText.value.message.senderId,bId);
assert.equal(groupText.value.message.senderName,'Baran');
assert.equal((await call(gc+'/messages','GET',undefined,a.token)).value.messages.at(-1).text,'Toplanma tamam');
assert.deepEqual((await call(gc+'/messages','GET',undefined,b.token)).value.messages,[groupText.value.message]);
assert.equal((await call(gc+'/messages','GET',undefined,x.token)).status,404);
assert.equal((await call(gc+'/messages','POST',{text:'x'.repeat(4001)},b.token)).status,400);

const admin=(action:string,body:unknown,token:string)=>call(gc+'/'+action,'POST',body,token);
const getMeetup=(token:string)=>call(gc+'/meetup','GET',undefined,token);
const startsAt=new Date(Date.now()+3600000).toISOString();
const plan={revision:0,startsAt,meetingPoint:'Meydan',route:'Yayla yolu'};
assert.deepEqual((await getMeetup(a.token)).value,{meetup:null});
assert.equal((await getMeetup(d.token)).status,404);
assert.equal((await admin('meetup',plan,b.token)).status,404);
assert.equal((await admin('meetup',{...plan,startsAt:'2020-04-01T10:00:00.000Z'},a.token)).status,400);
assert.equal((await admin('meetup',{...plan,meetingPoint:''},a.token)).status,400);
assert.equal((await admin('meetup',plan,a.token)).value.revision,1);
assert.equal((await getMeetup(b.token)).value.meetup.startsAt,startsAt);
assert.equal((await getMeetup(b.token)).value.meetup.meetingPoint,'Meydan');
assert.equal((await admin('meetup-rsvp',{revision:1,going:true},d.token)).status,404);
assert.equal((await admin('meetup-rsvp',{revision:1,going:true,userId:bId},a.token)).status,200);
assert.equal((await getMeetup(b.token)).value.meetup.going,false);
assert.equal((await admin('meetup-rsvp',{revision:1,going:true},b.token)).status,200);
assert.equal((await getMeetup(a.token)).value.meetup.attendeeCount,2);
assert.equal((await admin('meetup-rsvp',{revision:1,going:false},b.token)).status,200);
assert.equal((await getMeetup(a.token)).value.meetup.attendeeCount,1);
assert.equal((await admin('meetup',{...plan,revision:0,route:'Eski düzenleme'},a.token)).status,409);
assert.equal((await admin('meetup',{...plan,revision:1,route:'Yeni rota'},a.token)).value.revision,2);
assert.equal((await admin('meetup-rsvp',{revision:1,going:true},b.token)).status,409);
assert.equal((await admin('meetup-rsvp',{revision:2,going:true},b.token)).status,200);
assert.equal((await getMeetup(b.token)).value.meetup.route,'Yeni rota');
assert.equal((await getMeetup(b.token)).value.meetup.attendeeCount,2);
assert(!('members' in (await getMeetup(b.token)).value.meetup));

assert.equal((await call(gc+'/roster','GET',undefined,d.token)).status,404);
assert.deepEqual((await call(gc+'/roster','GET',undefined,b.token)).value.members.map(x=>x.id),[aId,bId]);
assert.equal((await admin('rename',{name:'Yetkisiz'},b.token)).status,404);
assert.equal((await admin('rename',{name:'Yeni Kortej'},a.token)).value.name,'Yeni Kortej');
assert.equal((await call('/ride-groups','GET',undefined,b.token)).value.groups[0].name,'Yeni Kortej');
assert.equal((await admin('remove',{peerId:aId},a.token)).status,400);
assert.equal((await admin('remove',{peerId:bId},d.token)).status,404);
assert.equal((await admin('remove',{peerId:bId},a.token)).status,200);
assert.equal((await getMeetup(b.token)).status,404);
assert.equal((await getMeetup(a.token)).value.meetup.attendeeCount,1);
console.log('PASS: private meetup date/point/route, owner revisions, RSVP toggle, cross-member isolation and removal cascade.');
assert.equal((await call(gc+'/messages','GET',undefined,b.token)).status,404);
assert.equal((await call(gc+'/messages','POST',{text:'Çıkarıldıktan sonra'},b.token)).status,404);
assert.equal((await admin('leave',{},a.token)).status,404);
assert.equal((await admin('invite',{peerId:bId},a.token)).status,201);
assert.equal((await admin('answer',{accept:true},b.token)).status,200);
assert.deepEqual((await call(gc+'/messages','GET',undefined,b.token)).value.messages,[]);
assert.equal((await admin('leave',{},b.token)).status,200);
assert.equal((await call(gc+'/roster','GET',undefined,b.token)).status,404);
assert.equal((await admin('invite',{peerId:bId},a.token)).status,201);
assert.equal((await admin('archive',{},d.token)).status,404);
const independent=(await call('/ride-groups','POST',{name:'Başka Kortej'},d.token)).value.group;
assert(independent.id);
assert.equal((await call('/ride-groups/'+independent.id+'/archive','POST',{},a.token)).status,404);
assert.equal((await admin('archive',{},a.token)).status,200);
assert((await call(gc+'/messages','GET',undefined,a.token)).status===404);
assert.deepEqual((await call('/ride-groups','GET',undefined,b.token)).value.invites,[]);
assert.deepEqual((await call('/ride-groups','GET',undefined,a.token)).value.archived,[{id:gid,name:'Yeni Kortej'}]);
assert.equal((await admin('restore',{},b.token)).status,404);
assert.equal((await admin('restore',{},a.token)).status,200);
assert.equal((await call(gc+'/messages','GET',undefined,a.token)).value.messages.at(-1).text,'Toplanma tamam');
assert.deepEqual((await call('/ride-groups','GET',undefined,d.token)).value.groups.map(x=>x.id),[independent.id]);
console.log('PASS: rename, roster, remove, leave, private archive/restore and cross-group safety.');
const groupBulk=(token:string|undefined,archiveIds:string[],leaveIds:string[])=>call('/ride-groups/bulk-remove','POST',{archiveIds,leaveIds},token);
assert.equal((await groupBulk(undefined,[gid],[])).status,401);
assert.equal((await groupBulk(a.token,[gid],[gid])).status,400);
assert.deepEqual((await groupBulk(d.token,[gid],[])).value.changed,[]);
assert.deepEqual((await groupBulk(a.token,[gid],[independent.id])).value.changed,[{id:gid,action:'archived'}]);
assert.equal((await admin('restore',{},a.token)).status,200);
console.log('PASS: bulk group archive and leave authorization, same-ID rejection, restoration.');

console.log('PASS: private groups, creator-only invites, accepted membership, replay rejection, cohort and historical message isolation.');
await db.query(`update riders.users set purge_after=now()-interval '1 second' where smoke_group=$1`,[group]);
assert.equal((await call('/peers','GET',undefined,x.token)).status,401);
await db.query('select riders.purge_expired_smoke()');
assert.equal((await db.query('select id from riders.users where smoke_group=$1',[group])).length,0);
assert.equal((await db.query('select id from riders.calls where id=$1',[smokeCall.value.call.id])).length,0);
assert.equal((await call('/session','GET',undefined,a.token)).status,200);
assert.equal((await call('/session','GET',undefined,z.token)).status,200);
console.log('PASS: one-time expiring signed invite, concurrent replay rejected, cohort isolation, automatic synthetic expiry/purge');

const vapid=createECDH('prime256v1');vapid.generateKeys();
const privateKey=vapid.getPrivateKey().toString('base64url');
const publicKey=vapid.getPublicKey().toString('base64url');
const event={type:'message',title:'BizBize Riders',body:'Yeni mesajınız var.',eventId:'web-check',eventAt:Date.now(),chatId:'dm_a_b'};
let webSent=false;
const realProvider=createProvider({VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey,VAPID_SUBJECT:'mailto:contact@example.test',APP_ORIGINS:'https://riders-pilot.test'},async (url,req)=>{
 assert.equal(url,bWeb);
 assert.equal(req?.redirect,'manual');
 const headers=new Headers(req?.headers);
 assert.equal(headers.get('content-encoding'),'aes128gcm');
 assert.match(headers.get('authorization')||'',/^vapid /);
 assert.equal(headers.get('ttl'),'45');
 const packed=Buffer.from(await new Response(req?.body).arrayBuffer());
 const salt=packed.subarray(0,16),serverPublic=packed.subarray(21,21+packed[20]);
 const shared=key.computeSecret(serverPublic);
 const ikm=Buffer.from(hkdfSync('sha256',shared,Buffer.from(webAuth,'base64url'),Buffer.concat([Buffer.from('WebPush: info\0'),key.getPublicKey(),serverPublic]),32));
 const cek=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16));
 const nonce=Buffer.from(hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12));
 const ct=packed.subarray(21+packed[20]);
 const decipher=createDecipheriv('aes-128-gcm',cek,nonce);decipher.setAuthTag(ct.subarray(-16));
 const clear=Buffer.concat([decipher.update(ct.subarray(0,-16)),decipher.final()]);
 const marker=clear.lastIndexOf(2);assert(marker>0);assert(clear.subarray(marker+1).every(n=>n===0));
 const decoded=JSON.parse(clear.subarray(0,marker).toString());
 assert.equal(decoded.web_push,8030);
 assert.equal(decoded.notification.navigate,'https://riders-pilot.test/?chat=dm_a_b');
 assert.equal(decoded.notification.data.chatId,event.chatId);
 assert.equal(decoded.type,'message');
 assert.equal(decoded.body,event.body);
 webSent=true;return new Response(null,{status:201});
});
assert.equal((await realProvider.send({transport:'web',address:bWeb,...bWebSub.keys},event,45)),201);assert(webSent);
console.log('PASS: actual RFC 8291 encryption, VAPID header and HTTPS fixed allowlist Apple Web Push request');
const redirecting=createProvider({VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey,VAPID_SUBJECT:'mailto:contact@example.test'},async (url,req)=>{
 assert.equal(url,bWeb);assert.equal(req?.redirect,'manual');
 return new Response(null,{status:307,headers:{location:'https://example.test/never-follow'}});
});
assert.equal(await redirecting.send({transport:'web',address:bWeb,...bWebSub.keys},event,45),502);

const denied=createNotifier(db,{status:{androidReady:false,publicKey},send:async()=>403});
assert.deepEqual(await denied.request(bId,'https://riders-pilot.test',{action:'subscribe',subscription:bWebSub}).then(r=>r[0]),200);
assert.deepEqual(await denied.request(bId,'https://riders-pilot.test',{action:'test',endpoint:bWeb}),[502,{error:'push_provider_auth',accepted:false}]);
console.log('PASS: sanitized provider-denial diagnostic');
const hideSeed=(await call('/messages','POST',{peerId:bId,text:'Bana özel gizleme.'},a.token)).value.message;
const hideReply=(await quote(b.token,aId,hideSeed.id)).value.message;
const hidePath='/messages/'+hideSeed.id;
assert.equal((await call(hidePath,'DELETE')).status,401);
assert.equal((await call('/messages/00000000-0000-4000-8000-000000000000','DELETE',undefined,b.token)).status,404);
assert.equal((await call(hidePath,'DELETE',undefined,b.token)).status,200);
assert.equal((await call(hidePath,'DELETE',undefined,b.token)).status,200);
assert(!(await dm(b.token,aId)).value.messages.some(m=>m.id===hideSeed.id));
assert.equal((await dm(b.token,aId)).value.messages.find(m=>m.id===hideReply.id).replyTo,undefined);
assert((await dm(a.token,bId)).value.messages.some(m=>m.id===hideSeed.id));
assert((await dm(a.token,bId)).value.messages.find(m=>m.id===hideReply.id).replyTo);
assert.equal((await quote(b.token,aId,hideSeed.id)).status,404);
const clear=(token:string|undefined,peer:string)=>call('/messages/clear','POST',{peerId:peer},token);
assert.equal((await clear(undefined,bId)).status,401);
assert.equal((await clear(a.token,aId)).status,400);
assert.equal((await clear(a.token,'b362d20f-a056-4d6f-a8fa-16c98a079c2e')).status,404);
assert.equal((await clear(a.token,bId)).status,200);
assert.deepEqual((await dm(a.token,bId)).value.messages,[]);
assert((await dm(b.token,aId)).value.messages.some(m=>m.id===mid));
assert.equal((await call('/attachments/'+fileId,'GET',undefined,a.token)).status,404);
assert.equal((await call('/attachments/'+fileId,'GET',undefined,b.token)).status,200);
assert.equal((await react(a.token,'👍')).status,404);
assert.equal((await quote(a.token,bId,mid)).status,404);
assert(!(await call('/inbox','GET',undefined,a.token)).value.threads.some(m=>m.id===bId));
assert((await call('/inbox','GET',undefined,b.token)).value.threads.some(m=>m.id===aId));
const postClear=await quote(b.token,aId,mid);
assert.equal(postClear.status,201);
const visibleAfter=(await dm(a.token,bId)).value.messages;
assert.equal(visibleAfter.length,1);
assert.equal(visibleAfter[0].id,postClear.value.message.id);
assert.equal(visibleAfter[0].replyTo,undefined,'a post-clear quote cannot expose the cleared message');
await drain();
console.log('PASS: personal chat clear, inbox and attachment filtering, other participant intact and new messages visible.');
const home='https://dijital-evren.pages.dev';
const reader='a'.repeat(64);
await db.query("insert into riders.command_upcoming_links(user_id,token_hash,expires_at) values ($1,$2,now()+interval '1 hour') on conflict(user_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at",[aId,await hash(reader)]);
for(const [path,method,token,origin] of [
  ['/command/upcoming','GET',reader,home],
  ['/command/upcoming','DELETE',reader,home],
  ['/command/link','POST',a.token,'https://localhost']
]){
  const disabled=await call(path,method,undefined,token,origin);
  assert.equal(disabled.status,410);
  assert.deepEqual(disabled.value,{error:'command_integration_disabled'});
}
assert.equal((await call('/command/upcoming','GET',undefined,reader,'https://foreign.example')).status,403);
assert.equal((await call('/messages?peerId='+bId,'GET',undefined,a.token,home)).status,403);
console.log('PASS: Komuta cannot issue links or read data through pre-existing valid tokens.');
await storage.close();
