import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
const pg=new PGlite();
try{
 for(const f of ['schema.sql','migrations/001_invites.sql','migrations/018_rider_profiles.sql'])
  await pg.exec(await readFile(new URL('../'+f,import.meta.url),'utf8'));
 const db={query:async(sql:string,params:unknown[]=[]) => (await pg.query(sql,params)).rows as Record<string,any>[]};
 const people=Array.from({length:3},(_,i)=>({id:crypto.randomUUID(),token:String(i+1).repeat(64),name:['Ada','Deniz','Başka halka'][i]}));
 for(const [i,p] of people.entries()){
  await db.query('insert into riders.users(id,name,smoke_group) values($1,$2,$3)',[p.id,p.name,i===2?crypto.randomUUID():null]);
  await db.query("insert into riders.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')",[await hash(p.token),p.id]);
 }
 const app=createApp(db,{origins:['https://app.example.invalid'],inviteSigningKey:'synthetic'},{status:{androidReady:false},request:async()=>[503,{}] as [number,Record<string,unknown>],drain:async()=>{}});
 const req=(path:string,i:number|null,method='GET',body?:unknown)=>app(new Request('https://api.example.invalid/v1/profile'+path,{method,
  headers:{...(body?{'content-type':'application/json'}:{}),...(i!==null?{authorization:'Bearer '+people[i].token}:{})},
  ...(body?{body:JSON.stringify(body)}:{})}),{waitUntil(){}});
 assert.equal((await req('/'+people[0].id,null)).status,401);
 assert.equal((await req('/'+people[0].id,2)).status,404);
 assert.equal((await req('/'+people[1].id,0,'PATCH',{status:'tamper'})).status,404);
 assert.equal((await req('',0,'PATCH',{status:'no\ncontrols'})).status,400);
 assert.equal((await req('',0,'PATCH',{status:'bad picture',avatar:'PHN2Zz4='})).status,400);
 assert.equal((await req('',0,'PATCH',{status:'oversized',avatar:'A'.repeat(16388)})).status,400);
 const jpeg=Buffer.from([255,216,255,224,...Array(16).fill(0),255,217]).toString('base64');
 assert.equal((await req('',0,'PATCH',{status:'Yoldayım.',avatar:jpeg})).status,200);
 const read=await req('/'+people[0].id,1);
 assert.equal(read.headers.get('cache-control'),'no-store');
 assert.deepEqual((await read.json()).profile,{id:people[0].id,name:'Ada',status:'Yoldayım.',avatar:jpeg});
 assert.equal((await req('',0,'PATCH',{status:'Mola'})).status,200);
 assert.equal((await (await req('/'+people[0].id,1)).json()).profile.avatar,jpeg);
 assert.equal((await req('',0,'PATCH',{status:'',avatar:null})).status,200);
 assert.deepEqual((await (await req('/'+people[0].id,1)).json()).profile,{id:people[0].id,name:'Ada',status:'',avatar:null});
 console.log('PASS profile access, group isolation, ownership, limits, edit and remove');
}finally{await pg.close();}
