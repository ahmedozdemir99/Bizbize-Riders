import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createApp,hash} from '../src/http';
import type {Database} from '../src/db';
import {createTurnIssuer} from '../src/turn';
import {createPilotTurnLookup} from '../../src/services/pilotTurn';
import type {Session} from '../../src/services/pilot';
import {directIceServer,type RiderTurnResponse} from '../../shared/ridersTurn';

const providerKey='synthetic-turn-broker-key-12345678900001';
const keyId='1234567890abcdef1234567890abcdef';
const realRelay='turns:turn.cloudflare.com:443?transport=tcp';
const malicious=[
  'turn:turn.cloudflare.com.bad.invalid:443?transport=tcp',
  'turn:127.0.0.1:80?transport=tcp',
  'https://turn.cloudflare.com/',
  'turns:turn.cloudflare.com:443?transport=tcp#injected',
  'turns:turn.cloudflare.com:443?transport=tcp&anything',
];
let providerRequests=0;
const fetcher=async (url:FetchRequestInfo,init?:RequestInit)=>{
  providerRequests++;
  assert.equal(url,`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`);
  assert.equal(init?.method,'POST');
  assert.equal(init?.redirect,'error');
  assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+providerKey);
  assert.deepEqual(JSON.parse(String(init?.body)),{ttl:3600});
  assert(init?.signal instanceof AbortSignal);
  return Response.json({iceServers:[
    {urls:[directIceServer,realRelay,...malicious],username:'ephemeral-user',credential:'ephemeral-pass',internalName:providerKey},
    {urls:['turn:turn.cloudflare.com:443?transport=udp'],username:'bad\r\n',credential:'unsafe'}
  ],secret:providerKey});
};
type FetchRequestInfo=Parameters<typeof fetch>[0];
const disabled=createTurnIssuer({TURN_KEY_ID:keyId,TURN_KEY_API_TOKEN:providerKey},fetcher);
assert.equal(disabled,null);
assert.equal(createTurnIssuer({RIDERS_TURN_ENABLED:'true',TURN_KEY_ID:'../../unsafe',TURN_KEY_API_TOKEN:providerKey},fetcher),null);
const enabled={RIDERS_TURN_ENABLED:'true',TURN_KEY_ID:keyId,TURN_KEY_API_TOKEN:providerKey};
const issuer=createTurnIssuer(enabled,fetcher)!;
const normal={id:'24b6aba6-ab2f-4e17-897c-79aadb78477e',name:'Pilot',smoke_group:null};
const smoke={id:'93e28697-e61d-4d08-94d8-a4157ba57952',name:'Synthetic',smoke_group:'99c21486-9f63-4490-a5cb-4bc0957abeb3'};
const normalToken='11'.repeat(32),smokeToken='22'.repeat(32);
const identities=new Map([[await hash(normalToken),normal],[await hash(smokeToken),smoke]]);
const rate=new Map<string,number>();
const db:Database={async query(sql,params=[]){
  if(sql.includes('from riders.sessions')){const user=identities.get(String(params[0]));return user?[user]:[];}
  if(sql.includes('riders.rate_limits')){
    const key=String(params[0]),count=(rate.get(key)||0)+1;
    if(count>Number(params[1]))return [];
    rate.set(key,count);return [{count}];
  }
  if(sql==='select id from riders.users limit 0')return [];
  throw Error('unexpected SQL');
}};
const notifier={status:{androidReady:false},async request():Promise<[number,Record<string,any>]>{throw Error('not used');},async drain(){}};
const ctx={waitUntil(){}};
const settings={inviteSigningKey:'test-only-signing-not-needed-here',origins:['https://riders.test']};
const app=createApp(db,settings,notifier,issuer);
const invoke=(token?:string,origin='https://riders.test',impl=app)=>{
  return impl(new Request('https://pilot.test/v1/turn',{method:'POST',headers:{origin,...(token?{authorization:'Bearer '+token}:{})}}),ctx);
};
const health=(impl=app)=>impl(new Request('https://pilot.test/v1/health?feature=call-reliability'),ctx);
assert.deepEqual(await (await health()).json(),{ok:true,codeReady:true,turnConfigured:true});
assert.deepEqual(await (await health(createApp(db,settings,notifier))).json(),{ok:true,codeReady:true,turnConfigured:false});
assert.equal((await invoke()).status,401);
assert.equal((await invoke(normalToken,'https://not-the-app.test')).status,403);
assert.deepEqual(await (await invoke(smokeToken)).json(),{iceServers:[],expiresIn:0});
assert.deepEqual(await (await invoke(normalToken,'https://riders.test',createApp(db,settings,notifier))).json(),{iceServers:[],expiresIn:0});
assert.equal(providerRequests,0);
for(let i=0;i<4;i++){
  const response=await invoke(normalToken);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(await response.json(),{iceServers:[
    {urls:[directIceServer]},
    {urls:[realRelay],username:'ephemeral-user',credential:'ephemeral-pass'}
  ],expiresIn:3600});
}
assert.equal((await invoke(normalToken)).status,429);
assert.equal(providerRequests,4);
for(const fail of [
  async()=>Response.json({iceServers:[{urls:[...malicious],username:'any',credential:'any'}]}),
  async()=>new Response('broken', {status:502}),
  async()=>new Response('X'.repeat(20_000)),
  async()=>{throw Error('never echo '+providerKey);}
]){
  assert.deepEqual(await createTurnIssuer(enabled,fail)!(),{iceServers:[],expiresIn:0});
}
console.log('PASS: exact TURN provider URL and relay allowlist, authenticated and rate-limited issuance, disabled/synthetic paths, bounded sanitized fallback');

const session:Session={token:normalToken,user:normal};
const other:Session={token:smokeToken,user:smoke};
const relay={urls:[realRelay],username:'cached-client-ephemeral',credential:'ephemeral-credential'};
let clientRequests=0;
const lookup=createPilotTurnLookup(async current=>{
  clientRequests++;
  return current.token===normalToken?{iceServers:[relay],expiresIn:3600}:{iceServers:[],expiresIn:0};
});
lookup.prefetch(session);
const config=await lookup.config(session);
assert.deepEqual(config,{iceServers:[{urls:directIceServer},relay]});
assert.deepEqual(await lookup.config(session),config);
assert.equal(clientRequests,1);
assert.deepEqual(await lookup.config(other),{iceServers:[{urls:directIceServer}]});
assert.equal(clientRequests,2);
const bogus=createPilotTurnLookup(async()=>({iceServers:[{...relay,urls:[...malicious]}],expiresIn:3600}));
assert.deepEqual(await bogus.config(session),{iceServers:[{urls:directIceServer}]});
let resolveSlow!:(response:RiderTurnResponse)=>void;
const slow=createPilotTurnLookup(async()=>await new Promise(resolve=>{resolveSlow=resolve;}));
const before=performance.now();
assert.deepEqual(await slow.config(session),{iceServers:[{urls:directIceServer}]});
assert(performance.now()-before<1000,'direct call setup must not wait for a slow provider');
resolveSlow({iceServers:[relay],expiresIn:3600});
assert.deepEqual(await slow.config(session),config,'prefetched credentials reused for next call');
const failure=createPilotTurnLookup(async()=>{throw Error('unreachable worker');});
assert.deepEqual(await failure.config(session),{iceServers:[{urls:directIceServer}]});
console.log('PASS: client TURN reuse and per-session isolation; unsafe or slow issue falls back to direct STUN within bounded call setup');
