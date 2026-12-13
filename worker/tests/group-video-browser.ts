import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {chromium} from 'playwright';
import {createApp,hash} from '../src/http';

const origin='http://127.0.0.1:3080',apiOrigin='http://127.0.0.1:3081';
const db0=new PGlite();
await db0.exec(await readFile(new URL('../schema.sql',import.meta.url),'utf8'));
for(const name of ['001_invites','002_private_groups','003_group_management','014_group_video'])
 await db0.exec(await readFile(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
const db={query:async(sql:string,args:unknown[]=[])=> (await db0.query(sql,args)).rows as Record<string,any>[]};
const users=Array.from({length:5},(_,i)=>({id:crypto.randomUUID(),token:(i+1).toString(16).repeat(64),name:'Sürücü '+(i+1)}));
const gid=crypto.randomUUID();
for(const u of users){
 await db.query('insert into riders.users(id,name) values($1,$2)',[u.id,u.name]);
 await db.query("insert into riders.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')",[await hash(u.token),u.id]);
}
await db.query("insert into riders.ride_groups(id,owner_id,name) values($1,$2,'Sahil')",[gid,users[0].id]);
for(const u of users)await db.query('insert into riders.ride_group_members(group_id,user_id) values($1,$2)',[gid,u.id]);
const app=createApp(db,{origins:[origin],inviteSigningKey:'testing-only'},{
 status:{androidReady:false},request:async()=>[503,{}] as [number,Record<string,unknown>],drain:async()=>{},
});
const http=createServer(async (req,res)=>{
 const bytes:Buffer[]=[];for await(const chunk of req)bytes.push(Buffer.from(chunk));
 const request=new Request(apiOrigin+(req.url||'/'),{method:req.method,
  headers:Object.fromEntries(Object.entries(req.headers).filter(([,v])=>typeof v==='string') as [string,string][]),
  ...(!['GET','HEAD','OPTIONS'].includes(req.method||'GET')?{body:Buffer.concat(bytes)}:{})});
 const result=await app(request,{waitUntil(){}});
 res.writeHead(result.status,Object.fromEntries(result.headers.entries()));
 res.end(Buffer.from(await result.arrayBuffer()));
});
await new Promise<void>(resolve=>http.listen(3081,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:[
 '--no-sandbox','--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required',
]});
try{
 const pages=await Promise.all(users.map(async u=>{
  const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  await p.addInitScript(({u,apiOrigin,turn})=>{
   (window as any).testTurn=turn;
   const Original=window.RTCPeerConnection;
   (window as any).meshPeers=[];
   window.RTCPeerConnection=class extends Original{constructor(config?:RTCConfiguration){super((window as any).testTurn?{iceTransportPolicy:'relay',iceServers:[{urls:'turn:127.0.0.1:33478?transport=udp',username:'convoy-fixture',credential:'only-local'}]}:config);(window as any).meshPeers.push(this);}};
   const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=async constraints=>{
    const video=constraints?.video;
    if(!video||typeof video!=='object'||typeof video.facingMode!=='object'||!('exact' in video.facingMode))return capture(constraints);
    if(constraints?.audio!==false)throw new Error('Camera switch must not reacquire microphone');
    const facing=String(video.facingMode.exact);
    const canvas=document.createElement('canvas');canvas.width=480;canvas.height=360;
    const ctx=canvas.getContext('2d')!;ctx.fillStyle=facing==='user'?'blue':'green';ctx.fillRect(0,0,480,360);
    const media=canvas.captureStream(18),track=media.getVideoTracks()[0];
    const timer=setInterval(()=>ctx.fillRect(0,0,480,360),50);
    const stop=track.stop.bind(track);track.stop=()=>{clearInterval(timer);stop();};
    const settings=track.getSettings.bind(track);track.getSettings=()=>({...settings(),facingMode:facing});
    return media;
   };
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:apiOrigin,session:{token:u.token,user:{id:u.id,name:u.name}}}));
  },{u,apiOrigin,turn:!!process.env.CONVOY_TEST_TURN});
  await p.route('https://**/*',r=>r.abort()); // Never access public services in this fixture.
  await p.goto(origin);
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  await p.getByRole('button',{name:/Sahil/}).click();
  return p;
 }));
 await Promise.all(pages.slice(0,4).map(async p=>{
  await p.getByRole('button',{name:/Görüntülü görüşme (başlat|katıl)|Görüntülü görüşmeye katıl/}).click();
  await p.getByRole('dialog',{name:'Kortej görüntülü görüşme'}).waitFor({timeout:10000});
 }));
 for(const p of pages.slice(0,4)){
   await p.waitForFunction(()=>{
     const videos=Array.from(document.querySelectorAll<HTMLVideoElement>('[aria-label="Dört görüntü kutusu"] video'));
     return videos.length===4&&videos.every(v=>v.srcObject instanceof MediaStream&&
       v.srcObject.getVideoTracks().length===1&&v.srcObject.getAudioTracks().length===1)&&
       (!(window as any).testTurn||videos.every(v=>v.readyState>=2));
   },undefined,{timeout:23000}).catch(async e=>{
    console.error(await p.evaluate(()=>{
     const videos=[...document.querySelectorAll<HTMLVideoElement>('[aria-label="Dört görüntü kutusu"] video')];
     return {video:videos.map(v=>[v.readyState,v.paused,(v.srcObject as MediaStream)?.getTracks().map(t=>[t.kind,t.readyState,t.muted])]),
      rtc:(window as any).meshPeers.map((p:RTCPeerConnection)=>[p.connectionState,p.iceConnectionState,p.localDescription?.type,p.remoteDescription?.type]),
      status:document.querySelector('[aria-label="Kortej görüntülü görüşme"]')?.textContent};
    }));
    console.error(await db.query('select count(*)::int n, jsonb_object_keys(data) as kind from riders.ride_video_signals group by 2'));
    throw e;
   });
   const tiles=p.getByLabel('Dört görüntü kutusu');
   assert.equal(await tiles.locator('video').count(),4);
   const box=await tiles.boundingBox();assert(box&&box.width<=390&&box.height>150);
 }
 const fifth=pages[4].getByRole('button',{name:/Görüntülü görüşme (başlat|katıl)|Görüntülü görüşmeye katıl/});
 await pages[4].getByText('Görüşme dolu.',{exact:true}).waitFor({timeout:14000});
 assert(await fifth.isDisabled());
 const p=pages[0];
 for(const [button,facing] of [['Arka kameraya geç','environment'],['Ön kameraya geç','user']]){
  await p.getByRole('button',{name:button,exact:true}).click();
  await p.waitForFunction(facing=>{
    const peers:RTCPeerConnection[]=(window as any).meshPeers;
    return peers.length===3&&peers.every(pc=>pc.getSenders().find(s=>s.track?.kind==='video')?.track?.getSettings().facingMode===facing);
  },facing,{timeout:6000});
  const own=await p.getByLabel('Dört görüntü kutusu').locator('video').first().evaluate((video:HTMLVideoElement)=>
   (video.srcObject as MediaStream).getVideoTracks()[0]?.getSettings().facingMode);
  assert.equal(own,facing);
 }
 console.log('PASS: front/back switch updates all three real senders and the local preview.');
 await pages[0].getByRole('button',{name:'Kamerayı kapat'}).click();
 assert(await pages[0].getByText('Kamera kapalı',{exact:true}).isVisible());
 await pages[0].getByRole('button',{name:'Ayrıl',exact:true}).click();
 await pages[1].getByText(/3\/4/).waitFor({timeout:10000});
 console.log(process.env.CONVOY_TEST_TURN?'PASS: four Chromium peers each play three remote audio/video streams through local TURN.'
 : 'PASS: four Chromium peers exchange WebRTC offers/answers and register remote tracks; media transport not asserted on a loopback-only executor.');
 console.log('PASS: 2x2 mobile layout, fifth-seat block, camera control and leave.');
} finally {
 await browser.close();
 http.closeAllConnections();
 await new Promise<void>(resolve=>http.close(()=>resolve()));
 await db0.close();
}
