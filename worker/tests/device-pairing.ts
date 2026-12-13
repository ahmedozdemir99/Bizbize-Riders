import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
import type {Database} from '../src/db';
import type {Notifier} from '../src/push';

const storage=new PGlite();
try{
 for(const file of ['schema.sql','migrations/001_invites.sql','migrations/013_device_pairing.sql','migrations/013_device_pairing.sql']){
  await storage.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
 }
 const db:Database={async query(sql,values=[]){return (await storage.query(sql,values)).rows as any[];}};
 const original='ac'.repeat(32), id=crypto.randomUUID(), web='https://riders.test', android='https://localhost';
 const seed=async(token:string)=>db.query('insert into riders.sessions(token_hash,user_id) values($1,$2)',[await hash(token),id]);
 await db.query('insert into riders.users(id,name) values($1,$2)',[id,'Test Sürücü']);await seed(original);
 const notifier:Notifier={status:{androidReady:true},async request(){throw Error('No live push');},async drain(){}};
 const app=createApp(db,{inviteSigningKey:'pair-tests-use-a-fake-key',origins:[web]},notifier);
 async function req(path:string,origin:string,token?:string,body?:unknown){
  const r=await app(new Request('https://api.riders.test/v1'+path,{
   method:body===undefined?'GET':'POST',
   headers:{origin,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
   ...(body!==undefined?{body:JSON.stringify(body)}:{})
  }),{waitUntil(){}});
  return {status:r.status,data:await r.json(),cache:r.headers.get('cache-control')};
 }
 assert.equal((await req('/device-pair',web,undefined,{})).status,401);
 assert.equal((await req('/device-pair',android,original,{})).status,403);
 assert.equal((await req('/device-pair',web,'55'.repeat(32),{})).status,401);
 const first=await req('/device-pair',web,original,{});assert.equal(first.status,201);
 const latest=await req('/device-pair',web,original,{});assert.equal(latest.status,201);
 assert.equal(latest.cache,'no-store');assert.match(latest.data.code,/^[0-9a-f]{32}$/);
 const stored=(await db.query('select code_hash from riders.device_pairing where user_id=$1',[id]))[0];
 assert.equal(stored.code_hash,await hash('riders-pair-v1:'+latest.data.code));
 assert.equal((await req('/device-pair/redeem',web,undefined,{code:latest.data.code})).status,403);
 assert.equal((await req('/device-pair/redeem',android,undefined,{code:first.data.code})).status,401);
 const grouped=latest.data.code.match(/.{4}/g).join('-').toUpperCase();
 const simultaneous=await Promise.all([req('/device-pair/redeem',android,undefined,{code:grouped}),req('/device-pair/redeem',android,undefined,{code:grouped})]);
 assert.deepEqual(simultaneous.map(r=>r.status).sort(),[201,401]);
 const created=simultaneous.find(r=>r.status===201)!;
 assert.equal(created.data.user.id,id);assert.notEqual(created.data.token,original);
 assert.equal((await req('/session',web,original)).data.user.id,id);
 assert.equal((await req('/session',android,created.data.token)).data.user.id,id);
 assert.equal(Number((await db.query('select count(*) from riders.users'))[0].count),1);
 const expiring=await req('/device-pair',web,original,{});assert.equal(expiring.status,201);
 await db.query("update riders.device_pairing set expires_at=now()-interval '1 second' where user_id=$1",[id]);
 assert.equal((await req('/device-pair/redeem',android,undefined,{code:expiring.data.code})).status,401);
 await db.query('delete from riders.sessions where token_hash=$1',[await hash(original)]);
 assert.equal((await db.query('select * from riders.device_pairing')).length,0);
 assert.equal((await req('/session',android,created.data.token)).data.user.id,id);
 console.log('PASS: PostgreSQL and HTTP pairing: authenticated issue, native-only claim, hashed code, expiration, atomic single use, source revocation and unchanged user identity');
}finally{await storage.close();}
