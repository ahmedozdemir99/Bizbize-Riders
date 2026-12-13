const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3910';
const backend='https://riders.example.invalid';
const me={id:'11111111-1111-4111-8111-111111111111',name:'Ahmet'};
const peer={id:'22222222-2222-4222-8222-222222222222',name:'Deniz'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  await page.addInitScript(({me,backend})=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:backend,session:{user:me,token:'fixture'}}));
   window.openPCs=0;window.closedPCs=0;window.cameras=[];
   Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async({audio,video})=>{
    if(!video)return new MediaStream();
    const facing=video.facingMode.exact||video.facingMode.ideal;
    if(facing==='environment'&&window.rejectCamera){
      window.rejectCamera=false;
      throw new DOMException('Single camera', 'NotReadableError');
    }
    if(video.facingMode.exact&&audio!==false)throw Error('Camera switch must not request microphone');
    const canvas=document.createElement('canvas');canvas.getContext('2d').fillRect(0,0,20,20);
    const stream=canvas.captureStream(),track=stream.getVideoTracks()[0];
    track.getSettings=()=>({facingMode:facing,deviceId:facing});
    window.cameras.push(track);
    return stream;
   }}});
   window.RTCPeerConnection=class {
    constructor(){window.openPCs++;this.senders=[];window.currentPeer=this;}
    addTrack(track){this.senders.push({track,replaceTrack:async function(next){this.track=next;}});}
    getSenders(){return this.senders;}
    async createOffer(){return{type:'offer',sdp:'v=0'};}
    async setLocalDescription(value){this.localDescription={toJSON:()=>value};}
    close(){window.closedPCs++;}
   };
  },{me,backend});
  let call;let sent=0,ended=0;
  await page.route('**/*',route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin===new URL(url).origin)return route.continue();
   if(u.origin!==backend)return route.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const reply=json=>route.fulfill({status:200,headers,json});
   if(u.pathname==='/v1/calls'&&request.method()==='POST'){
    const data=request.postDataJSON();sent++;
    call={id:'call_123456',callerId:me.id,calleeId:peer.id,kind:data.kind,status:'ringing',createdAt:new Date().toISOString(),offer:data.offer};
    return reply({call});
   }
   if(u.pathname==='/v1/calls/'+call?.id&&request.method()==='PATCH'){
    assert.equal(request.postDataJSON().status,'ended');ended++;return reply({call:{...call,status:'ended'}});
   }
   if(u.pathname==='/v1/calls')return reply({calls:call?[call]:[]});
   return reply({peers:[peer],calls:[],messages:[],locations:[],signals:[],recent:[],threads:[],iceServers:[]});
  });
  await page.goto(url);
  await page.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await page.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true}).click();
  await page.getByRole('button',{name:'Sesli ara',exact:true}).click();
  const stage=page.getByRole('dialog',{name:'Arama ekranı'});
  await stage.getByRole('status').getByText('Aranıyor…',{exact:true}).waitFor();
  assert(await stage.evaluate(el=>el.matches(':modal')));
  const blocked=await page.evaluate(()=>{const field=document.querySelector('input[aria-label="Mesaj"]');field.focus();return document.activeElement!==field;});
  assert(blocked,'composer is not interactive behind the full-screen call');
  await stage.getByRole('button',{name:'Aramayı küçült'}).click();
  await stage.getByRole('button',{name:'Aramayı büyüt'}).waitFor();
  assert.equal(await stage.evaluate(el=>el.matches(':modal')),false);
  await page.getByRole('textbox',{name:'Mesaj',exact:true}).fill('Arama sırasında taslak');
  assert.equal(await page.evaluate(()=>window.closedPCs),0);
  await page.getByRole('button',{name:'Aramayı büyüt'}).click();
  assert(await stage.evaluate(el=>el.matches(':modal')));
  assert.equal(sent,1);
  await stage.getByRole('button',{name:'Aramayı kapat'}).click();
  await stage.waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.closedPCs===1);
  assert.equal(await page.getByRole('textbox',{name:'Mesaj',exact:true}).inputValue(),'Arama sırasında taslak');
  assert.equal(ended,1);
  assert.equal(await stage.getByRole('button',{name:'Arka kameraya geç'}).count(),0);
  await page.getByRole('button',{name:'Görüntülü ara',exact:true}).click();
  await stage.getByRole('button',{name:'Arka kameraya geç',exact:true}).waitFor();
  await page.evaluate(()=>{window.rejectCamera=true;});
  await stage.getByRole('button',{name:'Arka kameraya geç',exact:true}).click();
  await stage.getByRole('button',{name:'Ön kameraya geç',exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.cameras.map(t=>t.readyState)),['ended','live']);
  assert.equal(await page.evaluate(()=>window.currentPeer.getSenders()[0].track.getSettings().facingMode),'environment');
  await stage.getByRole('button',{name:'Ön kameraya geç',exact:true}).click();
  await stage.getByRole('button',{name:'Arka kameraya geç',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.currentPeer.getSenders()[0].track.getSettings().facingMode),'user');
  assert.equal(sent,2);
  await stage.getByRole('button',{name:'Aramayı kapat'}).click();
  await page.waitForFunction(()=>window.cameras.every(t=>t.readyState==='ended'));
  console.log('PASS: front/back and single-camera retry update the existing sender; tracks release on hang-up.');
  console.log('PASS: full-screen call blocks chat, explicit minimize/reopen keeps one connection, then hang-up restores unsent draft.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
