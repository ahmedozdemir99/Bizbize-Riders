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
export default {
  async fetch(request:Request,env:Env,ctx:Context) {
    try{return await setup(env).app(request,ctx);}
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
