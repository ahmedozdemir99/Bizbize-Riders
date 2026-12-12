import {readFile} from 'node:fs/promises';
import {mintInvite} from '../src/invites';

async function main() {
  const key=(process.env.RIDERS_INVITE_SIGNING_KEY ||
    (process.env.RIDERS_SIGNING_KEY_FILE?await readFile(process.env.RIDERS_SIGNING_KEY_FILE,'utf8'):'')).trim();
  const api=new URL(process.env.RIDERS_API_URL||'');
  if(api.protocol!=='https:'||api.username||api.password||api.search||api.hash||!['/','/v1','/v1/'].includes(api.pathname)||key.length<24)throw Error('configuration');
  const url=(path:string)=>new URL('/v1'+path,api);
  type Token={token:string;user:{id:string;name:string}};
  const tokens:Token[]=[];
  async function req(path:string,expected:number,method='GET',session?:Token,body?:unknown) {
    const response=await fetch(url(path),{method,redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{'content-type':'application/json',...(session?{authorization:'Bearer '+session.token}:{})},
      ...(body!==undefined?{body:JSON.stringify(body)}:{})});
    if(response.status!==expected)throw Error(`${method} ${path.split('?')[0].replace(/call_[a-f0-9-]+/g,':id')}: expected ${expected}, got ${response.status}`);
    return response.json();
  }
  const expiry=Date.now()+5*60_000;
  const group=crypto.randomUUID();
  try {
    await req('/health',200);
    await req('/peers',401);
    const invite=await mintInvite(key,expiry,group);
    const a:Token=await req('/session',201,'POST',undefined,{name:'Riders Synthetic A',accessCode:invite});
    tokens.push(a);
    await req('/session',409,'POST',undefined,{name:'Riders Synthetic Replay',accessCode:invite});
    const b:Token=await req('/session',201,'POST',undefined,{name:'Riders Synthetic B',accessCode:await mintInvite(key,expiry,group)});
    tokens.push(b);
    const c:Token=await req('/session',201,'POST',undefined,{name:'Riders Synthetic Separate',accessCode:await mintInvite(key,expiry,crypto.randomUUID())});
    tokens.push(c);
    const visibleA=(await req('/peers',200,'GET',a)).peers;
    const visibleC=(await req('/peers',200,'GET',c)).peers;
    if(visibleA.length!==1||visibleA[0].id!==b.user.id||visibleC.length)throw Error('isolation failed');
    await req('/push',403,'POST',a,{action:'android-subscribe',token:'synthetic_test_012345678901234'});
    await req('/messages',404,'POST',c,{peerId:a.user.id,text:'Cross-cohort rejection test'});
    await req('/messages',201,'POST',a,{peerId:b.user.id,text:'Synthetic smoke test'});
    const inbox=(await req('/messages?peerId='+a.user.id,200,'GET',b)).messages;
    if(inbox.length!==1||inbox[0].text!=='Synthetic smoke test')throw Error('message receipt');
    const {call}=await req('/calls',201,'POST',a,{peerId:b.user.id,kind:'audio',offer:{type:'offer',sdp:'v=0\r\ns=synthetic\r\n'}});
    await req('/calls/'+call.id+'/signals',404,'GET',c);
    await req('/calls/'+call.id+'/signals',201,'POST',a,{candidate:{candidate:'candidate:1 1 UDP 2122252543 192.0.2.1 12345 typ host',sdpMid:'0',sdpMLineIndex:0}});
    if((await req('/calls/'+call.id+'/signals',200,'GET',b)).signals.length!==1)throw Error('signaling delivery');
    const accepted=await req('/calls/'+call.id,200,'PATCH',b,{status:'connected',answer:{type:'answer',sdp:'v=0\r\ns=synthetic\r\n'}});
    if(accepted.call.status!=='connected')throw Error('call answer');
    const ended=await req('/calls/'+call.id,200,'PATCH',a,{status:'ended'});
    if(ended.call.status!=='ended')throw Error('call hangup');
    console.log('PASS: private synthetic invite replay, peer isolation, persisted message and call signaling. No provider push was sent.');
  } finally {
    // This revokes test sessions immediately; the next maintenance purges their rows.
    const gone=await Promise.allSettled(tokens.map(t=>req('/session',200,'DELETE',t)));
    if(gone.some(result=>result.status==='rejected')) {
      console.error('A synthetic logout could not be confirmed. Its token still expires within five minutes.');
      process.exitCode=1;
    }
  }
}
main().catch(error=>{
  // Network exceptions can contain raw request details on some clients; print only our own static step errors.
  const cause=error instanceof Error&&/^(?:(GET|POST|PATCH|DELETE) \/[a-z_:\/-]+: expected \d+, got \d+|isolation failed|message receipt|signaling delivery|call answer|call hangup|configuration)$/.test(error.message)?error.message:'transport or signup failure';
  console.error('Smoke failed: '+cause);process.exitCode=1;
});
