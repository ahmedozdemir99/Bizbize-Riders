import directExtraMigration from '../migrations/006_direct_chat_extras.sql';
import personalCallsMigration from '../migrations/007_personal_call_history.sql';
import locationMigration from '../migrations/008_live_location.sql';
import managementMigration from '../migrations/003_group_management.sql';
import mediaMigration from '../migrations/004_direct_attachments.sql';
import meetupMigration from '../migrations/005_ride_meetups.sql';
import groupMigration from '../migrations/002_private_groups.sql';
import {neon} from '@neondatabase/serverless';
import type {Database} from './db';
import {createApp} from './http';
import {cleanOutbox,createNotifier,createProvider} from './push';

type Env={
  DATABASE_URL:string;
  RIDERS_INVITE_SIGNING_KEY:string;
  APP_ORIGINS?:string;
  FCM_SERVICE_ACCOUNT_JSON?:string;
  VAPID_PUBLIC_KEY?:string;
  VAPID_PRIVATE_KEY?:string;
  VAPID_SUBJECT?:string;
};
type Context={waitUntil(promise:Promise<unknown>):void};
let state:{envKey:string;app:ReturnType<typeof createApp>;db:Database;notifier:ReturnType<typeof createNotifier>}|undefined;
function setup(env:Env) {
  if(!env.DATABASE_URL)throw new Error('database_not_configured');
  // Strings are retained only in the Worker environment; never log or return them.
  const envKey=[env.DATABASE_URL,env.RIDERS_INVITE_SIGNING_KEY,env.APP_ORIGINS,env.FCM_SERVICE_ACCOUNT_JSON,env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,env.VAPID_SUBJECT].join('\n');
  if(state?.envKey===envKey)return state;
  const origins=(env.APP_ORIGINS||'').split(',').map(v=>v.trim()).filter(v=>{
    try{const u=new URL(v);return u.protocol==='https:'&&u.origin===v;}catch{return false;}
  });
  const sql=neon(env.DATABASE_URL);
  const db:Database={query:async(text,params=[])=>await sql.query(text,params,{fetchOptions:{signal:AbortSignal.timeout(9000)}})};
  const notifier=createNotifier(db,createProvider(env));
  const app=createApp(db,{inviteSigningKey:env.RIDERS_INVITE_SIGNING_KEY||'',origins},notifier);
  return state={envKey,app,db,notifier};
}
// Each fixed migration belongs only to this isolated Riders database.
const splitMigration=(migration:string)=>migration.replace(/^\s*--.*$/gm,'').split(/(\$\$[\s\S]*?\$\$)/g).reduce((result:string[],piece:string,index:number)=>{
  if(index%2){result[result.length-1]+=piece;return result;}
  const parts=piece.split(';');
  result[result.length-1]+=parts.shift()||'';
  return result.concat(parts);
},['']).map((statement:string)=>statement.replace(/^\s*--[^\n]*(\n|$)/,'').trim()).filter((statement:string)=>statement&&!/^(begin|commit)$/i.test(statement));
const migrations=[
  {sql:directExtraMigration,check:`to_regclass('riders.direct_reactions') is not null`},
  {sql:personalCallsMigration,check:`to_regclass('riders.hidden_call_history') is not null`},
  {sql:locationMigration,check:`to_regclass('riders.live_location') is not null`},
  {sql:groupMigration,check:`to_regclass('riders.ride_group_members') is not null`},
  {sql:managementMigration,check:`exists(select 1 from information_schema.columns where table_schema='riders' and table_name='ride_groups' and column_name='archived_at')`},
  {sql:mediaMigration,check:`to_regprocedure('riders.attach_direct_message(uuid,uuid,uuid,text,text,text)') is not null`},
  {sql:meetupMigration,check:`to_regclass('riders.ride_meetups') is not null and to_regclass('riders.ride_meetup_attendance') is not null`},
];
let webSchemaReady=false;
async function initializeWebSchema(env:Env){
  if(webSchemaReady)return;
  const sql=neon(env.DATABASE_URL);
  const [st]=await sql.query('select '+migrations.map((migration,i)=>`${migration.check} as v${i}`).join(','));
  const pending=migrations.filter((_migration,i)=>!st?.['v'+i]);
  if(pending.length){
    await sql.transaction([sql.query('select pg_catalog.pg_advisory_xact_lock(2578319927)'),...pending.flatMap(m=>splitMigration(m.sql)).map(statement=>sql.query(statement))]);
  }
  webSchemaReady=true;
}
// Short-lived service check: a random synthetic user and its test group
// are both removed in the same transaction. No existing account is read.
async function checkGroupWrites(req:Request,env:Env){
  const token=req.headers.get('x-riders-check')||'';
  if(!/^[a-f0-9]{64}$/.test(token))return new Response(null,{status:404});
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!=='1aa0cd24e3b53da7a0a222483947f0fb24889358518181f4cdd46bc7ddbd9f8f')return new Response(null,{status:404});
  try{
    await initializeWebSchema(env);
    const sql=neon(env.DATABASE_URL);const uid=crypto.randomUUID(),gid=crypto.randomUUID();
    const results=await sql.transaction([
      sql.query(`insert into riders.users(id,name,smoke_group,purge_after) values($1,'Kortej yazma testi',$1,now()+interval '10 minutes')`,[uid]),
      sql.query(`select riders.create_ride_group($1,$2,'Yazma testi') as id`,[gid,uid]),
      sql.query('select 1 from riders.ride_group_members where group_id=$1 and user_id=$2',[gid,uid]),
      sql.query('delete from riders.users where id=$1',[uid])
    ]);
    const ok=results[1]?.[0]?.id===gid&&results[2]?.length===1;
    return Response.json({ok,groupWrite:ok},{status:ok?200:503,headers:{'cache-control':'no-store'}});
  }catch(error){
    const raw=typeof (error as {code?:unknown})?.code==='string'?(error as {code:string}).code:'';
    return Response.json({ok:false,diagnostic:/^[A-Z0-9]{5}$/.test(raw)?raw:'write_failed'},{status:503,headers:{'cache-control':'no-store'}});
  }
}
export default {
  async fetch(request:Request,env:Env,ctx:Context) {
    try{
      const url=new URL(request.url);
      if(request.method==='POST'&&url.pathname==='/v1/diagnostic/group-write')return await checkGroupWrites(request,env);
      if(request.method==='GET'&&url.pathname==='/v1/health'&&['ride-groups','web-expansion','live-location','personal-controls'].includes(url.searchParams.get('feature')||'')){
        await initializeWebSchema(env);
        return Response.json({ok:true,rideGroups:true,webExpansion:true,liveLocation:true,personalControls:true},{headers:{'cache-control':'no-store'}});
      }
      if(url.pathname.startsWith('/v1/ride-groups')||url.pathname.startsWith('/v1/attachments')||url.pathname.startsWith('/v1/live-location')||url.pathname.startsWith('/v1/messages')||url.pathname.startsWith('/v1/call-history'))await initializeWebSchema(env);
      return await setup(env).app(request,ctx);
    }
    catch{return Response.json({error:'service_unavailable'},{status:503,headers:{'cache-control':'no-store'}});}
  },
  scheduled(_controller:unknown,env:Env,ctx:Context) {
    ctx.waitUntil((async()=>{
      const {notifier,db}=setup(env);
      await notifier.drain();
      await cleanOutbox(db);
      await db.query("delete from riders.live_location where expires_at<=now()").catch(()=>{});
    })().catch(()=>{}));
  }
};
