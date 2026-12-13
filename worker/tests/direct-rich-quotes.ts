import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp,hash} from '../src/http';
import {createNotifier} from '../src/push';
import type {Database} from '../src/db';

const pg=new PGlite();
const db:Database={async query(sql,params=[]){return (await pg.query(sql,params)).rows as any[];}};
try {
  for(const file of ['schema.sql','migrations/001_invites.sql','migrations/004_direct_attachments.sql','migrations/006_direct_chat_extras.sql',
    'migrations/009_direct_chat_clear.sql','migrations/011_direct_message_hide.sql']){
    await pg.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
  }
  const ids=Array.from({length:3},()=>crypto.randomUUID()),[a,b,c]=ids;
  const tokens=['a','b','c'].map(value=>value.repeat(64));
  for(const [i,id] of ids.entries()){
    await db.query('insert into riders.users(id,name) values($1,$2)',[id,'Synthetic '+i]);
    await db.query('insert into riders.sessions(user_id,token_hash) values($1,$2)',[id,await hash(tokens[i])]);
  }
  const origin='https://riders.test';
  const app=createApp(db,{inviteSigningKey:'synthetic-rich-quote-test-key',origins:[origin]},
    createNotifier(db,{status:{androidReady:false},async send(){throw Error('not requested');}}));
  async function request(path:string,viewer:number|null,method='GET',data?:unknown){
    const response=await app(new Request('https://pilot.test/v1'+path,{method,
      headers:{origin,...(viewer===null?{}:{authorization:'Bearer '+tokens[viewer]}),...(data===undefined?{}:{'content-type':'application/json'})},
      ...(data===undefined?{}:{body:JSON.stringify(data)})
    }),{waitUntil(){}});
    return {status:response.status,cache:response.headers.get('cache-control'),data:await response.json() as any};
  }
  const pair=(viewer:number,peerId:string)=>request('/messages?peerId='+peerId,viewer);
  const send=(viewer:number,peerId:string,text:string,replyTo?:string)=>request('/messages',viewer,'POST',{peerId,text,replyTo});
  const photo64=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,1]).toString('base64');
  const photo=(await request('/attachments',0,'POST',{peerId:b,name:'Kask.png',mime:'image/png',base64:photo64})).data.message;
  const reply=await send(1,a,'Kaskı gördüm',photo.id);
  assert.equal(reply.status,201,JSON.stringify(reply));
  const expected={id:photo.id,senderId:a,text:'Ek dosya',attachment:{label:'Kask.png',mime:'image/png'}};
  assert.deepEqual(reply.data.message.replyTo,expected);
  assert(!JSON.stringify(reply.data.message).includes(photo64),'reply never duplicates media bytes');
  assert.deepEqual((await pair(0,b)).data.messages.find((m:any)=>m.id===reply.data.message.id).replyTo,expected);
  assert.equal((await request('/attachments/'+photo.id,null)).status,401);
  assert.equal((await request('/attachments/'+photo.id,2)).status,404);
  assert.equal((await send(2,a,'cross-peer',photo.id)).status,404);
  const file=await request('/attachments/'+photo.id,1);
  assert.deepEqual(file.data,{label:'Kask.png',mime:'image/png',base64:photo64});
  assert.equal(file.cache,'no-store');

  const forgery=(await send(0,b,'[Riders eki] sahte.png')).data.message;
  const fakeQuote=(await send(1,a,'bu bir metin',forgery.id)).data.message.replyTo;
  assert.deepEqual(fakeQuote,{id:forgery.id,senderId:a,text:'Ek dosya'});
  assert.equal((await request('/attachments/'+forgery.id,1)).status,404);

  const location=(await send(0,b,'[Riders konumu] 41.00123,39.00456')).data.message;
  const locationReply=(await send(1,a,'Haritayı gördüm',location.id)).data.message;
  assert.deepEqual(locationReply.replyTo,{id:location.id,senderId:a,text:'Konum',location:{latitude:41.00123,longitude:39.00456}});
  assert(!Object.hasOwn(locationReply,'quoteLocationSource'));
  const invalidLocation=(await send(0,b,'[Riders konumu] 142.00123,39.00456')).data.message;
  assert.deepEqual((await send(1,a,'Geçersiz',invalidLocation.id)).data.message.replyTo,{id:invalidLocation.id,senderId:a,text:'Konum'});

  assert.equal((await request('/messages/'+photo.id,1,'DELETE')).status,200);
  assert.equal((await request('/attachments/'+photo.id,1)).status,404);
  assert.equal((await request('/attachments/'+photo.id,0)).status,200);
  assert.equal((await pair(1,a)).data.messages.find((m:any)=>m.id===reply.data.message.id).replyTo,undefined);
  assert.deepEqual((await pair(0,b)).data.messages.find((m:any)=>m.id===reply.data.message.id).replyTo,expected);
  assert.equal((await request('/messages/'+location.id,1,'DELETE')).status,200);
  assert.equal((await pair(1,a)).data.messages.find((m:any)=>m.id===locationReply.id).replyTo,undefined);
  await db.query('delete from riders.messages where id=$1',[photo.id]);
  assert.equal((await pair(0,b)).data.messages.find((m:any)=>m.id===reply.data.message.id).replyTo,undefined);
  assert.equal((await request('/attachments/'+photo.id,0)).status,404);
  await db.query("update riders.sessions set expires_at=now()-interval '1 second' where user_id=$1",[b]);
  assert.equal((await pair(1,a)).status,401);
  console.log('PASS: real direct quote metadata, private original download, static-only validated map location, hidden/deleted/expired session exclusions.');
}finally{await pg.close();}
