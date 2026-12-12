import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
import {createNotifier} from '../src/push';
import type {Database} from '../src/db';

const pg=new PGlite();
try {
 for(const file of ['schema.sql','migrations/001_invites.sql','migrations/002_private_groups.sql','migrations/003_group_management.sql','migrations/005_ride_meetups.sql']){
  await pg.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
 }
 const db:Database={async query(sql,values=[]){return (await pg.query(sql,values)).rows as any[];}};
 const ids=Array.from({length:7},()=>crypto.randomUUID());
 const [owner,member,guest,active,archived,bulk,unrelated]=ids;
 const tokens=['a'.repeat(64),'b'.repeat(64),'c'.repeat(64)];
 for(const [i,uid] of [owner,member,guest].entries()){
  await db.query('insert into riders.users(id,name) values($1,$2)',[uid,'Test '+i]);
  await db.query('insert into riders.sessions(token_hash,user_id) values($1,$2)',[await hash(tokens[i]),uid]);
 }
 async function seed(gid:string,manager:string,other:string,isArchived=false){
  await db.query('insert into riders.ride_groups(id,owner_id,name,archived_at) values($1,$2,$3,$4)',[gid,manager,'Test kortej',isArchived?new Date().toISOString():null]);
  await db.query('insert into riders.ride_group_members(group_id,user_id) values($1,$2),($1,$3)',[gid,manager,other]);
  await db.query('insert into riders.ride_group_invites(group_id,user_id) values($1,$2)',[gid,guest]);
  await db.query('insert into riders.ride_group_messages(id,group_id,sender_id,body) values($1,$2,$3,$4)',[crypto.randomUUID(),gid,other,'Synthetic convoy message']);
  await db.query('insert into riders.ride_meetups(group_id,starts_at,meeting_point,route) values($1,now()+interval \'1 day\',$2,$3)',[gid,'Test noktası','Test rotası']);
  await db.query('insert into riders.ride_meetup_attendance(group_id,user_id,going) values($1,$2,true)',[gid,other]);
 }
 await seed(active,owner,member);
 await seed(archived,owner,member,true);
 await seed(bulk,owner,member);
 await seed(unrelated,member,owner);
 await db.query('insert into riders.messages(id,sender_id,recipient_id,body) values($1,$2,$3,$4)',[crypto.randomUUID(),owner,member,'Unrelated synthetic DM']);
 const origin='https://riders-pilot.test';
 const handler=createApp(db,{inviteSigningKey:'only-synthetic-test-key',origins:[origin]},createNotifier(db,{status:{androidReady:false},async send(){throw new Error('Unexpected external send');}}));
 async function call(path:string,who:number|null,body?:unknown){
  const res=await handler(new Request('https://riders-api.test/v1/ride-groups'+path,{
    method:body===undefined?'GET':'POST',
    headers:{origin,'content-type':'application/json',...(who===null?{}:{authorization:'Bearer '+tokens[who]})},
    ...(body!==undefined?{body:JSON.stringify(body)}:{})
  }),{waitUntil(){throw new Error('Unexpected background task');}});
  return {status:res.status,data:await res.json() as any};
 }
 const deletion=(group:string,who:number|null,confirmDelete=true)=>call('/'+group+'/delete',who,{confirmDelete});
 const tables=['ride_group_members','ride_group_invites','ride_group_messages','ride_meetups','ride_meetup_attendance'];
 const count=async(table:string,group:string)=>Number((await db.query('select count(*) as n from riders.'+table+' where '+(table==='ride_groups'?'id':'group_id')+'=$1',[group]))[0].n);
 const gone=async(group:string)=>{for(const table of ['ride_groups',...tables]) assert.equal(await count(table,group),0,table);};
 assert.equal((await deletion(active,null)).status,401);
 assert.equal((await deletion(active,1)).status,404);
 assert.equal((await deletion(active,2)).status,404);
 assert.equal((await deletion(active,0,false)).status,400);
 assert.equal(await count('ride_groups',active),1);
 assert.equal((await deletion(active,0)).status,200);
 await gone(active);
 assert.equal((await deletion(active,0)).status,404);
 assert.equal((await call('/'+active+'/messages',1)).status,404);
 assert.equal((await call('/'+active+'/answer',2,{accept:true})).status,404);
 assert((await call('',0)).data.archived.some((g:any)=>g.id===archived),'archives untouched until individually confirmed');
 assert.equal((await deletion(archived,0)).status,200);
 await gone(archived);
 assert(!(await call('',0)).data.archived.some((g:any)=>g.id===archived));
 assert.equal((await call('/delete-or-leave',0,{deleteIds:[bulk],leaveIds:[],confirmDelete:false})).status,400);
 assert.equal((await call('/delete-or-leave',0,{deleteIds:[bulk],leaveIds:[bulk],confirmDelete:true})).status,400);
 const noAccess=await call('/delete-or-leave',0,{deleteIds:[unrelated],leaveIds:[],confirmDelete:true});
 assert.equal(noAccess.status,200);
 assert.deepEqual(noAccess.data.changed,[]);
 assert.equal(await count('ride_groups',unrelated),1);
 const both=await call('/delete-or-leave',0,{deleteIds:[bulk],leaveIds:[unrelated],confirmDelete:true});
 assert.equal(both.status,200);
 assert.deepEqual(both.data.changed.map((x:any)=>x.action).sort(),['deleted','left']);
 await gone(bulk);
 assert.equal(await count('ride_groups',unrelated),1);
 assert.equal(await count('ride_group_members',unrelated),1);
 assert.equal(await count('ride_group_messages',unrelated),1);
 assert.equal(await count('ride_meetups',unrelated),1);
 assert.equal((await db.query('select count(*)::int as n from riders.messages'))[0].n,1);
 console.log('PASS: authenticated permanent active/archived convoy deletion, cascade, bulk ownership, member leave, unrelated data intact');
} finally {await pg.close();}
