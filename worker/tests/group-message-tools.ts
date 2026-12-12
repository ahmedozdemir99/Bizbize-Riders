import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
import {createNotifier} from '../src/push';
import type {Database} from '../src/db';

const storage=new PGlite();
try {
  async function apply(file:string) { await storage.exec(await readFile(new URL('../'+file,import.meta.url),'utf8')); }
  for(const file of ['schema.sql','migrations/001_invites.sql','migrations/002_private_groups.sql','migrations/003_group_management.sql','migrations/005_ride_meetups.sql','migrations/012_group_message_tools.sql','migrations/012_group_message_tools.sql'])await apply(file);
  const db:Database={async query(sql,values=[]){return (await storage.query(sql,values)).rows as any[];}};
  const [a,b,guest,late]=Array.from({length:4},()=>crypto.randomUUID());
  const tokens=['a','b','c','d'].map(value=>value.repeat(64));
  const [ride,other]=[crypto.randomUUID(),crypto.randomUUID()];
  for(const [i,id] of [a,b,guest,late].entries()){
    await db.query('insert into riders.users(id,name) values($1,$2)',[id,'Rider '+i]);
    await db.query('insert into riders.sessions(token_hash,user_id) values($1,$2)',[await hash(tokens[i]),id]);
  }
  for(const gid of [ride,other]){
    await db.query('insert into riders.ride_groups(id,owner_id,name) values($1,$2,$3)',[gid,a,'Synthetic ride group']);
    await db.query(`insert into riders.ride_group_members(group_id,user_id,joined_at) values
      ($1,$2,now()-interval '2 days'),($1,$3,now()-interval '2 days'),($1,$4,now()-interval '1 day')`,[gid,a,b,late]);
  }
  const original=crypto.randomUUID(), unrelated=crypto.randomUUID();
  const longBody='Private earlier route '+ 'a'.repeat(400);
  await db.query(`insert into riders.ride_group_messages(id,group_id,sender_id,body,created_at) values
    ($1,$2,$3,$4,now()-interval '36 hours'),($5,$6,$3,$4,now()-interval '36 hours')`,[original,ride,a,longBody,unrelated,other]);
  const origin='https://riders.test';
  const notify=createNotifier(db,{status:{androidReady:false},async send(){throw Error('no external sends');}});
  const app=createApp(db,{inviteSigningKey:'synthetic-test-signing-key-only',origins:[origin]},notify);
  async function request(gid:string,action:string,i:number|null,body?:unknown){
    const response=await app(new Request('https://pilot.test/v1/ride-groups/'+gid+'/'+action,{
      method:body===undefined?'GET':'POST',headers:{origin,'content-type':'application/json',...(i===null?{}:{authorization:'Bearer '+tokens[i]})},
      ...(body===undefined?{}:{body:JSON.stringify(body)})
    }),{waitUntil(){throw Error('no external tasks');}});
    return {status:response.status,data:await response.json() as any};
  }
  const message=(i:number,text:string,replyTo?:string,gid=ride)=>request(gid,'messages',i,{text,replyTo});
  const list=(i:number,gid=ride)=>request(gid,'messages',i);
  const hide=(i:number|null,id:string,gid=ride)=>request(gid,'message-hide',i,{messageId:id,ignoredUserId:b});
  assert.equal((await hide(null,original)).status,401);
  assert.equal((await list(2)).status,404);
  assert.equal((await hide(2,original)).status,404);
  assert.equal((await hide(3,original)).status,404);
  assert.equal((await hide(1,unrelated)).status,404);
  assert.equal((await hide(1,'invalid')).status,400);
  assert.equal((await message(1,'malformed target','invalid')).status,400);
  assert.equal((await message(2,'not a member',original)).status,404);
  assert.equal((await message(3,'source is before membership',original)).status,404);
  assert.equal((await message(1,'quote from another group',unrelated)).status,404);
  const quoted=await message(1,'Legitimate reply',original);
  assert.equal(quoted.status,201,JSON.stringify(quoted));
  const reply=quoted.data.message;
  assert.deepEqual(reply.replyTo,{id:original,senderId:a,senderName:'Rider 0',text:longBody.slice(0,160)});
  const unrestricted=await list(0);
  assert.deepEqual(unrestricted.data.messages.map((row:any)=>row.id),[original,reply.id]);
  assert.deepEqual(unrestricted.data.messages.at(-1).replyTo,reply.replyTo);
  const afterJoining=await list(3);
  assert.deepEqual(afterJoining.data.messages.map((row:any)=>row.id),[reply.id]);
  assert.equal(afterJoining.data.messages.at(-1).replyTo,null,'late member does not recover pre-join historical text through a quote');
  assert.equal((await hide(1,original)).status,200);
  assert.equal((await hide(1,original)).status,200,'hide idempotency');
  assert.equal((await message(1,'cannot quote hidden original',original)).status,404);
  const hidden=await list(1);
  assert.deepEqual(hidden.data.messages.map((row:any)=>row.id),[reply.id]);
  assert.equal(hidden.data.messages.at(-1).replyTo,null,'hidden target never leaks through a quote');
  assert.equal((await list(0)).data.messages.at(-1).replyTo.id,original,'another user still sees the original and quoted preview');
  assert.equal((await list(1,other)).data.messages[0].id,unrelated,'other group untouched');
  assert.equal((await hide(1,reply.id)).status,200,'sender can hide own message');
  assert.deepEqual((await list(1)).data.messages,[]);
  assert.equal((await list(0)).data.messages.length,2,'hiding original and reply never deletes either row');
  await assert.rejects(db.query('update riders.ride_group_messages set reply_to=$2 where id=$1',[reply.id,unrelated]),/ride_group_messages_same_group_reply/);
  await db.query('insert into riders.ride_meetups(group_id,starts_at,meeting_point,route) values($1,now()+interval \'1 day\',$2,$3)',[ride,'Test noktası','Test rotası']);
  assert.equal((await request(ride,'meetup',0)).status,200,'meetups unaffected');
  assert.equal((await request(ride,'archive',0,{})).status,200);
  assert.equal((await list(0)).status,404);
  assert.equal((await message(0,'archived')).status,404);
  assert.equal((await hide(0,original)).status,404);
  assert.equal((await request(ride,'restore',0,{})).status,200);
  assert.deepEqual((await list(1)).data.messages,[],'restore keeps the member’s personal hides');
  assert.equal((await list(0)).data.messages.length,2);
  assert.equal((await request(ride,'delete',0,{confirmDelete:true})).status,200);
  assert.equal((await db.query('select message_id from riders.ride_group_message_hides')).length,0,'permanent group delete cascades private hide markers');
  assert.equal((await list(1,other)).data.messages.length,1);
  console.log('PASS: private group-message hides, same-group quoted replies, no historical/hidden quote leak, membership+archive enforcement and deletion cascade.');
} finally {await storage.close();}
