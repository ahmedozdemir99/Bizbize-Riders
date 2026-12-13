import contactMigration from '../migrations/019_private_contacts.sql';
import profileMigration from '../migrations/018_rider_profiles.sql';
import groupMediaMigration from '../migrations/017_group_private_media.sql';
import groupVoiceMigration from '../migrations/016_group_voice_messages.sql';
import groupLiveMapMigration from '../migrations/015_group_live_map.sql';
import groupVideoMigration from '../migrations/014_group_video.sql';
import {cleanGroupVideo} from './groupVideo';
import devicePairingMigration from '../migrations/013_device_pairing.sql';
import groupMessageToolsMigration from '../migrations/012_group_message_tools.sql';
import directMessageHideMigration from '../migrations/011_direct_message_hide.sql';
import commandUpcomingMigration from '../migrations/010_command_upcoming.sql';
import directChatClearMigration from '../migrations/009_direct_chat_clear.sql';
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
import {createTurnIssuer} from './turn';
import {createRidGeminiLoader,type RidGeminiEnv} from './ridGemini';
import {loadRidContext} from './ridContext';

type Env=RidGeminiEnv&{
  DATABASE_URL:string;
  RIDERS_INVITE_SIGNING_KEY:string;
  APP_ORIGINS?:string;
  FCM_SERVICE_ACCOUNT_JSON?:string;
  VAPID_PUBLIC_KEY?:string;
  VAPID_PRIVATE_KEY?:string;
  VAPID_SUBJECT?:string;
  RIDERS_TURN_ENABLED?:string;
  TURN_KEY_ID?:string;
  TURN_KEY_API_TOKEN?:string;
};
type Context={waitUntil(promise:Promise<unknown>):void};
let state:{envKey:string;app:ReturnType<typeof createApp>;db:Database;notifier:ReturnType<typeof createNotifier>}|undefined;
function setup(env:Env) {
  if(!env.DATABASE_URL)throw new Error('database_not_configured');
  // Strings are retained only in the Worker environment; never log or return them.
  const envKey=[env.DATABASE_URL,env.RIDERS_INVITE_SIGNING_KEY,env.APP_ORIGINS,env.FCM_SERVICE_ACCOUNT_JSON,env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,env.VAPID_SUBJECT,env.RIDERS_TURN_ENABLED,env.TURN_KEY_ID,env.TURN_KEY_API_TOKEN,env.RID_GEMINI_ENABLED,env.RID_GEMINI_API_KEY].join('\n');
  if(state?.envKey===envKey)return state;
  const origins=(env.APP_ORIGINS||'').split(',').map(v=>v.trim()).filter(v=>{
    try{const u=new URL(v);return u.protocol==='https:'&&u.origin===v;}catch{return false;}
  });
  const sql=neon(env.DATABASE_URL);
  const db:Database={query:async(text,params=[])=>await sql.query(text,params,{fetchOptions:{signal:AbortSignal.timeout(9000)}})};
  const notifier=createNotifier(db,createProvider(env));
  const app=createApp(db,{inviteSigningKey:env.RIDERS_INVITE_SIGNING_KEY||'',origins},notifier,createTurnIssuer(env),undefined,undefined,createRidGeminiLoader(env,undefined,loadRidContext));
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
  {sql:profileMigration,check:"to_regclass('riders.rider_profiles') is not null"},
  {sql:devicePairingMigration,check:"to_regclass('riders.device_pairing') is not null"},
  {sql:commandUpcomingMigration,check:`to_regclass('riders.command_upcoming_links') is not null`},
  {sql:directChatClearMigration,check:`to_regclass('riders.direct_chat_clears') is not null`},
  {sql:directExtraMigration,check:`to_regclass('riders.direct_reactions') is not null`},
  {sql:personalCallsMigration,check:`to_regclass('riders.hidden_call_history') is not null`},
  {sql:locationMigration,check:`to_regclass('riders.live_location') is not null`},
  {sql:groupMigration,check:`to_regclass('riders.ride_group_members') is not null`},
  {sql:managementMigration,check:`exists(select 1 from information_schema.columns where table_schema='riders' and table_name='ride_groups' and column_name='archived_at')`},
  {sql:mediaMigration,check:`to_regprocedure('riders.attach_direct_message(uuid,uuid,uuid,text,text,text)') is not null`},
  {sql:meetupMigration,check:`to_regclass('riders.ride_meetups') is not null and to_regclass('riders.ride_meetup_attendance') is not null`},
  {sql:directMessageHideMigration,check:`to_regclass('riders.direct_message_hides') is not null`},
  {sql:groupMessageToolsMigration,check:`to_regclass('riders.ride_group_message_hides') is not null and exists(select 1 from information_schema.columns where table_schema='riders' and table_name='ride_group_messages' and column_name='reply_to')`},
  {sql:groupLiveMapMigration,check:"to_regclass('riders.ride_group_live_locations') is not null"},
  {sql:groupVoiceMigration,check:"to_regclass('riders.ride_group_voice_messages') is not null"},
  {sql:groupMediaMigration,check:"to_regclass('riders.ride_group_media_parts') is not null"},
  {sql:groupVideoMigration,check:"to_regclass('riders.ride_video_signals') is not null"},
  {sql:contactMigration,check:"to_regprocedure('riders.can_contact(uuid,uuid)') is not null"},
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
// Reversible pilot pause: remove this gate and restore the prior Wrangler routes to resume.
const RIDERS_PAUSED=true;
export default {
  async fetch(request:Request,env:Env,ctx:Context) {
    if(RIDERS_PAUSED)return Response.json({error:'riders_paused'},{status:503,headers:{'cache-control':'no-store'}});
    try{
      const url=new URL(request.url);
      if(request.method==='GET'&&url.pathname==='/v1/health'&&['ride-groups','web-expansion','live-location','personal-controls','deletion-controls','command-upcoming','message-tools','device-pair','group-video'].includes(url.searchParams.get('feature')||'')){
        await initializeWebSchema(env);
        return Response.json({ok:true,rideGroups:true,webExpansion:true,liveLocation:true,personalControls:true,inbox:true,liveLocationDurations:true,directChatClear:true,groupPermanentDelete:true,commandUpcoming:false,directMessageHide:true,groupMessageTools:true,devicePairing:true,groupVideo:true},{headers:{'cache-control':'no-store'}});
      }
      if(url.pathname==='/v1/health'&&url.searchParams.get('feature')==='rider-profile'){
        await initializeWebSchema(env);
        return Response.json({ok:true,riderProfiles:true},{headers:{'cache-control':'no-store'}});
      }
      if(request.method==='GET'&&url.pathname==='/v1/health'&&url.searchParams.get('feature')==='private-contacts'){
        await initializeWebSchema(env);
        return Response.json({ok:true,privateContacts:true},{headers:{'cache-control':'no-store'}});
      }
      if(request.headers.has('authorization')||url.pathname.startsWith('/v1/profile')||url.pathname.startsWith('/v1/device-pair')||url.pathname.startsWith('/v1/command/')||url.pathname.startsWith('/v1/ride-groups')||url.pathname.startsWith('/v1/attachments')||url.pathname.startsWith('/v1/live-location')||url.pathname.startsWith('/v1/messages')||url.pathname.startsWith('/v1/call-history')||url.pathname==='/v1/inbox')await initializeWebSchema(env);
      return await setup(env).app(request,ctx);
    }
    catch{return Response.json({error:'service_unavailable'},{status:503,headers:{'cache-control':'no-store'}});}
  },
  scheduled(_controller:unknown,env:Env,ctx:Context) {
    if(RIDERS_PAUSED)return;
    ctx.waitUntil((async()=>{
      const {notifier,db}=setup(env);
      await notifier.drain();
      await cleanOutbox(db);
      await cleanGroupVideo(db).catch(()=>{});
      await db.query("delete from riders.ride_group_media where message_id is null and staged_at<now()-interval '30 minutes'").catch(()=>{});
      await db.query("delete from riders.ride_group_live_locations where expires_at<=now()").catch(()=>{});
      await db.query("delete from riders.live_location where expires_at<=now()").catch(()=>{});
      await db.query("delete from riders.command_upcoming_links where expires_at<=now()").catch(()=>{});
      await db.query("delete from riders.contact_links where expires_at<=now()").catch(()=>{});
      await db.query("delete from riders.device_pairing where expires_at<=now()").catch(()=>{});
    })().catch(()=>{}));
  }
};
