import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {groupVoiceRequest,inspectGroupVoice} from '../src/groupVoice';
import {groupMediaRequest,mediaSignature} from '../src/groupMedia';
import {groupRequest} from '../src/groups';
import {createApp,hash} from '../src/http';
import {createNotifier} from '../src/push';
import type {Database,Row} from '../src/db';
import {convoyVoiceMarker} from '../../shared/convoyVoice';
import {convoyMediaBytes,convoyMediaChunk,convoyMediaMarker} from '../../shared/convoyMedia';

const pg=new PGlite();
const db:Database={async query(sql,params=[]){return (await pg.query(sql,params)).rows as Row[];}};
const migrate=async (path:string)=>{await pg.exec(await readFile(new URL('../'+path,import.meta.url),'utf8'));};
try{
  for(const migration of ['schema.sql','migrations/001_invites.sql','migrations/002_private_groups.sql',
    'migrations/003_group_management.sql','migrations/005_ride_meetups.sql','migrations/012_group_message_tools.sql',
    'migrations/016_group_voice_messages.sql','migrations/017_group_private_media.sql',
    'migrations/016_group_voice_messages.sql','migrations/017_group_private_media.sql'])await migrate(migration);
  const [owner,member,outsider,late,group,other]=Array.from({length:6},()=>crypto.randomUUID());
  for(const [i,id] of [owner,member,outsider,late].entries())await db.query('insert into riders.users(id,name) values($1,$2)',[id,'Deneme '+i]);
  await db.query("insert into riders.ride_groups(id,owner_id,name) values($1,$3,'Test Korteji'),($2,$3,'Öteki Kortej')",[group,other,owner]);
  await db.query(`insert into riders.ride_group_members(group_id,user_id,joined_at) values
    ($1,$3,now()-interval '1 day'),($1,$4,now()-interval '1 day'),($2,$3,now()-interval '1 day')`,[group,other,owner,member]);
  const voice=(who:string,suffix:string,body?:Row,gid=group)=>groupVoiceRequest(db,who,'/v1/ride-groups/'+gid+'/voice-messages'+suffix,body?'POST':'GET',async()=>body??{});
  const media=(who:string,suffix:string,body?:Row,gid=group)=>groupMediaRequest(db,who,'/v1/ride-groups/'+gid+'/media'+suffix,body?'POST':'GET',async()=>body??{});
  const text=(who:string,action:string,body?:Row)=>groupRequest(db,who,'/v1/ride-groups/'+group+'/'+action,body?'POST':'GET',async()=>body??{});
  const token='a'.repeat(64);
  await db.query('insert into riders.sessions(token_hash,user_id) values($1,$2)',[await hash(token),owner]);
  const origin='https://riders.test';
  const notify=createNotifier(db,{status:{androidReady:false},async send(){throw Error('no external sends');}});
  const app=createApp(db,{inviteSigningKey:'synthetic-media-signing-key',origins:[origin]},notify);
  const getHttp=(suffix:string,auth:boolean)=>app(new Request('https://pilot.test/v1/ride-groups/'+group+suffix,{
    headers:{origin,...(auth?{authorization:'Bearer '+token}:{})},
  }),{waitUntil(){throw Error('no external tasks');}});
  const id=crypto.randomUUID(), sound=btoa('OggS'+'test entropy'.repeat(5));
  const clip={id,durationMs:340,mime:'audio/ogg',base64:sound};
  assert(inspectGroupVoice(clip));
  assert.equal(inspectGroupVoice({...clip,durationMs:30_001}),null);
  assert.equal(inspectGroupVoice({...clip,mime:'image/png'}),null);
  assert.equal((await getHttp('/voice-messages/'+id,false)).status,401);
  assert.equal((await getHttp('/media/'+id,false)).status,401);
  assert.equal((await voice(outsider,'',clip))?.[0],404);
  assert.equal((await voice(owner,'',clip))?.[0],201);
  assert.equal((await voice(owner,'',clip))?.[0],201,'safe retry');
  assert.equal((await voice(member,'/'+id))?.[1].base64,sound);
  const voiceHttp=await getHttp('/voice-messages/'+id,true);
  assert.equal(voiceHttp.status,200);
  assert.equal(voiceHttp.headers.get('cache-control'),'no-store');
  assert.equal((await voiceHttp.json()).base64,sound);
  assert.equal((await voice(owner,'/'+id,undefined,other))?.[0],404);
  assert.equal((await voice(outsider,'/'+id))?.[0],404);
  await db.query('insert into riders.ride_group_members(group_id,user_id,joined_at) values($1,$2,now()+interval \'1 second\')',[group,late]);
  assert.equal((await voice(late,'/'+id))?.[0],404,'no pre-join audio retrieval');
  assert.equal((await text(member,'messages',{text:convoyVoiceMarker}))?.[0],400,'reserved marker cannot be spoofed in plain text');
  assert.equal((await text(member,'messages',{text:convoyMediaMarker}))?.[0],400);
  assert.equal((await text(member,'message-hide',{messageId:id}))?.[0],200);
  assert.equal((await voice(member,'/'+id))?.[0],404);
  assert.equal((await voice(owner,'/'+id))?.[0],200);

  const doc=crypto.randomUUID();
  const input={id:doc,name:'Kılavuz.pdf',mime:'application/pdf',bytes:convoyMediaBytes};
  assert.equal((await media(outsider,'',input))?.[0],404);
  assert.equal((await media(owner,'',{...input,bytes:convoyMediaBytes+1}))?.[0],400);
  assert.equal((await media(owner,'',{...input,name:'script.svg',mime:'image/svg+xml'}))?.[0],400);
  assert.equal((await media(owner,'',input))?.[0],200);
  assert.equal((await media(owner,'/'+doc))?.[0],404,'staging does not make a message readable');
  assert.equal((await media(owner,'/'+doc+'/finish',{}))?.[1].error,'group_media_incomplete');
  assert.equal((await media(member,'/'+doc+'/0',{base64:btoa('do not upload')}))?.[0],404,'another member cannot overwrite an upload');
  assert.equal((await media(owner,'/'+doc+'/0',{base64:Buffer.alloc(convoyMediaChunk,65).toString('base64')}))?.[0],400,'must match permitted file signature');
  assert.equal((await media(owner,'/'+doc+'/0',{base64:btoa('%PDF-nope')}))?.[0],400,'must match reserved part size');
  const bytes=Buffer.alloc(convoyMediaChunk,65);
  bytes.write('%PDF-');
  const firstChunk=bytes.toString('base64');
  for(let i=0;i<convoyMediaBytes/convoyMediaChunk;i++){
    assert.equal((await media(owner,'/'+doc+'/'+i,{base64:firstChunk}))?.[0],200);
  }
  assert.equal((await media(owner,'/'+doc+'/finish',{replyTo:id}))?.[1].message.replyTo.id,id);
  assert.equal((await media(owner,'/'+doc+'/finish',{replyTo:id}))?.[0],201);
  assert.equal((await media(member,'/'+doc))?.[1].bytes,10_000_000);
  const mediaHttp=await getHttp('/media/'+doc+'/0',true);
  assert.equal(mediaHttp.status,200);
  assert.equal(mediaHttp.headers.get('cache-control'),'no-store');
  assert.equal((await mediaHttp.json()).base64,firstChunk);
  assert.equal((await media(member,'/'+doc+'/9'))?.[1].base64,firstChunk);
  assert.equal((await media(outsider,'/'+doc+'/0'))?.[0],404);
  assert.equal((await media(owner,'/'+doc+'/0',undefined,other))?.[0],404);
  assert.equal((await text(owner,'messages'))?.[1].messages.filter((m:Row)=>m.id===doc).length,1);
  await db.query('update riders.ride_group_members set joined_at=now()+interval \'1 second\' where group_id=$1 and user_id=$2',[group,late]);
  assert.equal((await media(late,'/'+doc+'/0'))?.[0],404);
  assert.equal((await text(member,'message-hide',{messageId:doc}))?.[0],200);
  assert.equal((await media(member,'/'+doc+'/0'))?.[0],404);

  const staged=crypto.randomUUID();
  assert.equal((await media(owner,'',{...input,id:staged}))?.[0],200);
  assert.equal((await media(owner,'',{...input,id:crypto.randomUUID()}))?.[1].error,'group_media_quota');
  await db.query("update riders.ride_group_media set staged_at=now()-interval '31 minutes' where id in($1,$2)",[staged,doc]);
  assert.equal((await media(owner,'',{...input,id:crypto.randomUUID()}))?.[0],200);
  assert.equal((await db.query('select id from riders.ride_group_media where id=$1',[staged])).length,0);
  assert.equal((await db.query('select id from riders.ride_group_media where id=$1',[doc])).length,1);
  await db.query('update riders.ride_groups set archived_at=now() where id=$1',[group]);
  assert.equal((await voice(owner,'/'+id))?.[0],404);
  assert.equal((await media(owner,'/'+doc+'/0'))?.[0],404);
  assert.equal((await media(owner,'',{...input,id:crypto.randomUUID()}))?.[0],404);
  await db.query('delete from riders.ride_groups where id=$1',[group]);
  assert.equal((await db.query('select 1 from riders.ride_group_voice_messages')).length,0);
  assert.equal((await db.query('select 1 from riders.ride_group_media_parts')).length,0);
  assert(!mediaSignature('text/plain','<!doctype html>'));
  console.log('PASS: private recorded voice and exact 10 MB chunked media, membership/invite, joins, hidden rows, archive/delete, retry, quotas and pending-only cleanup');
}finally{await pg.close();}
