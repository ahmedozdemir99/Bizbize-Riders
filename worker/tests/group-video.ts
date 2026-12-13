import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';

const storage=new PGlite();
await storage.exec(await readFile(new URL('../schema.sql',import.meta.url),'utf8'));
for(const name of ['001_invites','002_private_groups','003_group_management','014_group_video']){
 const code=await readFile(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8');
 await storage.exec(code);await storage.exec(code);
}
const db={query:async(sql:string,args:unknown[]=[])=> (await storage.query(sql,args).catch(e=>{console.error(e.message);throw e;})).rows as Record<string,any>[]};
const users=Array.from({length:6},(_,i)=>({id:crypto.randomUUID(),token:(i+1).toString(16).repeat(64),seat:crypto.randomUUID(),name:'Sürücü '+(i+1)}));
for(const u of users){
 await db.query('insert into riders.users(id,name) values($1,$2)',[u.id,u.name]);
 await db.query("insert into riders.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')",[await hash(u.token),u.id]);
}
const groupId=crypto.randomUUID(),group='/v1/ride-groups/'+groupId+'/video';
await db.query("insert into riders.ride_groups(id,owner_id,name) values($1,$2,'Kortej')",[groupId,users[0].id]);
for(const u of users.slice(0,5))await db.query('insert into riders.ride_group_members(group_id,user_id) values($1,$2)',[groupId,u.id]);
const push={status:{androidReady:false},request:async()=>[503,{error:'unused'}] as [number,Record<string,unknown>],drain:async()=>{}};
const app=createApp(db,{origins:['http://127.0.0.1:3080'],inviteSigningKey:'test-only'},push);
async function req(action:string,u?:typeof users[number],body?:Record<string,unknown>){
 const response=await app(new Request('https://riders.test'+group+action,{
  method:body?'POST':'GET',headers:{'content-type':'application/json',...(u?{authorization:'Bearer '+u.token}:{})},
  ...(body?{body:JSON.stringify(body)}:{})}),{waitUntil(){}});
 return {status:response.status,value:await response.json() as any};
}
assert.equal((await req('')).status,401);
assert.equal((await req('',users[5])).status,404);
assert.equal((await req('/join',users[5],{seat:users[5].seat})).status,404);
assert.equal((await req('',users[0])).value.count,0);
const joining=await Promise.all(users.slice(0,5).map(async u=>[u,await req('/join',u,{seat:u.seat})] as const));
const active=joining.filter(([,r])=>r.status===200).map(([u])=>u);
const denied=joining.find(([,r])=>r.status===409);
assert.equal(active.length,4);
assert.equal(denied?.[1].value.error,'video_full');
const [one,two,three]=active;
assert.equal((await req('/join',one,{seat:crypto.randomUUID()})).value.error,'video_already_joined');
assert.equal((await req('/join',one,{seat:one.seat})).status,200);
assert.equal((await req('/poll',one,{seat:two.seat})).status,404);
assert.equal((await req('/poll',one,{seat:one.seat})).value.members.length,4);
const event={seat:one.seat,to:two.seat,nonce:crypto.randomUUID(),kind:'offer',description:{type:'offer',sdp:'v=0\r\n'}};
assert.equal((await req('/signal',two,event)).status,404);
assert.equal((await req('/signal',one,event)).status,200);
assert.equal((await req('/signal',one,event)).status,200);
const inbox=(await req('/poll',two,{seat:two.seat})).value.signals;
assert.equal(inbox.length,1);assert.equal(inbox[0].fromId,one.seat);
assert.equal((await req('/poll',two,{seat:two.seat,after:inbox[0].seq})).value.signals.length,0);
assert.equal((await req('/poll',three,{seat:three.seat})).value.signals.length,0);
await db.query("update riders.ride_video_seats set seen_at=now()-interval '36 seconds' where id=$1",[one.seat]);
assert.equal((await req('/poll',one,{seat:one.seat})).status,404);
assert(denied);
assert.equal((await req('/join',denied[0],{seat:denied[0].seat})).status,200);
await req('/leave',two,{seat:two.seat});
assert.equal((await req('/poll',two,{seat:two.seat})).status,404);
await db.query('delete from riders.ride_group_members where group_id=$1 and user_id=$2',[groupId,three.id]);
assert.equal((await req('/poll',three,{seat:three.seat})).status,404);
await db.query('update riders.ride_groups set archived_at=now() where id=$1',[groupId]);
assert.equal((await req('/poll',denied[0],{seat:denied[0].seat})).status,404);
assert.equal((await req('/join',users[0],{seat:crypto.randomUUID()})).status,404);
await storage.close();
console.log('PASS: 4-seat parallel join, membership-only signals, idempotence, one account per seat, expiry, leave and archive.');
