import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
import {mintInvite} from '../src/invites';
import type {Database} from '../src/db';
import type {Notifier} from '../src/push';

const pg=new PGlite();
for (const p of ['schema.sql','migrations/001_invites.sql','migrations/006_direct_chat_extras.sql','migrations/009_direct_chat_clear.sql','migrations/011_direct_message_hide.sql','migrations/004_direct_attachments.sql','migrations/008_live_location.sql','migrations/018_rider_profiles.sql','migrations/019_private_contacts.sql'])
  await pg.exec(await readFile(new URL('../'+p,import.meta.url),'utf8'));
const db:Database={async query(sql,args){return (await pg.query(sql,args)).rows as Record<string,any>[];}};
const key='test-only-signing-key-for-isolated-fixture';
const app=createApp(db,{inviteSigningKey:key,origins:['https://pilot.example']},{status:{},drain:async()=>{}} as Notifier);
const ctx={waitUntil(){}};
async function call(path:string,body?:unknown,token?:string,origin='https://localhost',ip='192.0.2.1'){
  const response=await app(new Request('https://api.example/v1'+path,{method:body===undefined?'GET':'POST',
    headers:{origin,'cf-connecting-ip':ip,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)}),ctx);
  return {status:response.status,body:await response.json() as any};
}
const invite=()=>mintInvite(key,Date.now()+600_000);
const a=await call('/session',{name:'Ahmet',accessCode:await invite()});
const b=await call('/session',{name:'Veli',accessCode:await invite()});
assert.equal(a.status,201); assert.equal(b.status,201);
await pg.query("insert into riders.messages(id,sender_id,recipient_id,body) values(gen_random_uuid(),$1,$2,'private fixture')",[a.body.user.id,b.body.user.id]);
const route='/session/android-signup';
assert.equal((await call(route,{name:'Misafir'},undefined,'https://pilot.example')).status,403);
assert.equal((await call(route,{name:'A'})).status,400);
assert.equal((await call(route,{name:'AHMET'},undefined,'https://localhost','192.0.2.80')).status,201,'display name does not reveal whether a member exists');
const c=await call(route,{name:'Deniz',id:a.body.user.id,token:a.body.token});
assert.equal(c.status,201,JSON.stringify(c));assert.notEqual(c.body.user.id,a.body.user.id);
assert.equal((await call('/session',undefined,c.body.token)).body.user.name,'Deniz');
assert.ok((await db.query('select user_id from riders.sessions where token_hash=$1',[await hash(c.body.token)]))[0]?.user_id===c.body.user.id);
assert.equal((await call(route,{name:'İkinci'})).status,201);
assert.equal((await call(route,{name:'Üçüncü'})).status,429);
assert.deepEqual((await call('/peers',undefined,c.body.token)).body.peers,[]);
assert.equal((await call('/profile/'+b.body.user.id,undefined,c.body.token)).status,404);
assert.equal((await call('/messages',{peerId:b.body.user.id,text:'Not sent'},c.body.token)).status,404);
assert.equal((await call('/calls',{peerId:b.body.user.id,kind:'audio',offer:{type:'offer',sdp:'v=0'}},c.body.token)).status,409);
assert.equal((await call('/live-location',{peerId:b.body.user.id,latitude:1,longitude:2},c.body.token)).status,404);
const link=await call('/contacts/link',{},a.body.token);
assert.equal(link.status,201);
assert.equal((await call('/contacts/add',{code:link.body.code},a.body.token)).status,404);
const added=await call('/contacts/add',{code:link.body.code},c.body.token);
assert.equal(added.status,201,JSON.stringify(added));
assert.equal(added.body.peer.id,a.body.user.id);
assert.equal((await call('/contacts/add',{code:link.body.code},b.body.token)).status,404);
assert.deepEqual((await call('/peers',undefined,c.body.token)).body.peers.map((p:any)=>p.id),[a.body.user.id]);
assert.equal((await call('/profile/'+b.body.user.id,undefined,c.body.token)).status,404);
assert.equal((await call('/messages',{peerId:a.body.user.id,text:'hello fixture'},c.body.token)).status,201);
assert.equal((await call('/profile/'+a.body.user.id,undefined,c.body.token)).status,200);
assert.equal((await call('/messages?peerId='+b.body.user.id,undefined,a.body.token)).body.messages[0].text,'private fixture');
assert.deepEqual((await call('/messages?peerId='+b.body.user.id,undefined,c.body.token)).body.messages,[]);
for(let i=0;i<5;i++)assert.equal((await call(route,{name:'Misafir '+i},undefined,'https://localhost','192.0.2.'+(i+2))).status,201);
assert.equal((await call(route,{name:'Bir Fazla'},undefined,'https://localhost','192.0.2.20')).status,429);
assert.equal((await call('/session',{name:'Davetli',accessCode:await invite()})).status,201);
console.log('PASS: code-free Android signup, web invites unchanged, no account takeover, conversation isolation, throttling');
await pg.close();
