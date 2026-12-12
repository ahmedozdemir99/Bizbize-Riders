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
// Fixed additive migration for this isolated database. No SQL comes from a request.
const groupSchemaStatements=groupMigration.split(/(\$\$[\s\S]*?\$\$)/g).reduce((result:string[],piece:string,index:number)=>{
  if(index%2){result[result.length-1]+=piece;return result;}
  const parts=piece.split(';');
  result[result.length-1]+=parts.shift()||'';
  return result.concat(parts);
},['']).map((statement:string)=>statement.replace(/^\s*--[^\n]*(\n|$)/,'').trim()).filter((statement:string)=>statement&&!/^(begin|commit)$/i.test(statement));
let groupSchemaReady=false;
async function initializeGroupSchema(env:Env){
  if(groupSchemaReady)return;
  const sql=neon(env.DATABASE_URL);
  const [state]=await sql.query(`select to_regclass('riders.ride_groups') is not null and to_regclass('riders.ride_group_members') is not null
    and to_regclass('riders.ride_group_invites') is not null and to_regclass('riders.ride_group_messages') is not null
    and to_regprocedure('riders.answer_ride_group_invite(uuid,uuid,boolean)') is not null as ready`);
  if(!state?.ready){
    await sql.transaction([sql.query('select pg_catalog.pg_advisory_xact_lock(2578319927)'),...groupSchemaStatements.map(statement=>sql.query(statement))]);
  }
  groupSchemaReady=true;
}
export default {
  async fetch(request:Request,env:Env,ctx:Context) {
    try{
      const url=new URL(request.url);
      if(request.method==='GET'&&url.pathname==='/v1/health'&&url.searchParams.get('feature')==='ride-groups'){
        await initializeGroupSchema(env);
        return Response.json({ok:true,rideGroups:true},{headers:{'cache-control':'no-store'}});
      }
      return await setup(env).app(request,ctx);
    }
    catch{return Response.json({error:'service_unavailable'},{status:503,headers:{'cache-control':'no-store'}});}
  },
  scheduled(_controller:unknown,env:Env,ctx:Context) {
    ctx.waitUntil((async()=>{
      const {notifier,db}=setup(env);
      await notifier.drain();
      await cleanOutbox(db);
    })().catch(()=>{}));
  }
};
