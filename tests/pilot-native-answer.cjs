const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const pageUrl=process.env.ANDROID_TEST_URL||'http://127.0.0.1:3079';
const api=process.env.PILOT_TEST_API||'https://riders.example.invalid';
const origin=new URL(pageUrl).origin;
const me={id:'11111111-1111-4111-8111-111111111111',name:'Alıcı'};
const caller={id:'22222222-2222-4222-8222-222222222222',name:'Arayan'};
const offer={type:'offer',sdp:'v=0'},answer={type:'answer',sdp:'v=0'};
const id='call_direct_fixture_01';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const [kind,warm] of [['audio',false],['video',true]]){
   const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
   const call={id,callerId:caller.id,calleeId:me.id,kind,status:'ringing',createdAt:new Date().toISOString(),offer};
   const action={callId:id,action:'accept',expiresAt:Date.now()+45000};
   await page.addInitScript(({me,api,action,answer,warm})=>{
    localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'test-only',user:me}}));
    const listeners={};
    let pending=warm?null:action;
    window.fakeNativeWake=()=>{pending=action;listeners.resumed?.({});listeners.intent?.({});};
    window.CapacitorCustomPlatform={name:'android'};
    window.Capacitor={PluginHeaders:[{name:'RidersAndroid',methods:[
     ...['pending','dismiss','callerNames','startCallAudio','stopCallAudio','removeListener'].map(name=>({name,rtype:'promise'})),
     {name:'addListener',rtype:'callback'}]}],
     nativePromise:async (_p,m,input)=>{if(m==='pending'){const value=pending;pending=null;return value??{};}
      if(m==='callerNames')window.cachedCallers=input.riders;if(m==='startCallAudio')window.audioStarted=input;return{};},
     nativeCallback:(_p,_m,input,cb)=>{listeners[input.eventName]=cb;return 'fixture';}};
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async constraints=>{window.capture=constraints;return new MediaStream();}}});
    window.RTCPeerConnection=class {
     async setRemoteDescription(o){this.remoteDescription=o;}
     async createAnswer(){return answer;}
     async setLocalDescription(a){this.localDescription={toJSON:()=>a};}
     close(){}
    };
   },{me,api,action,answer,warm});
   let patched=0;
   let sampled=false;
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===origin)return route.continue();
    if(u.origin!==api)return route.abort();
    const send=(json,status=200)=>route.fulfill({status,headers:{
     'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type',
     'access-control-allow-methods':'GET,PATCH,OPTIONS'},...(status===204?{}:{json})});
    if(req.method()==='OPTIONS')return send(null,204);
    if(u.pathname==='/v1/calls'){
     if(!sampled){sampled=true;await new Promise(r=>setTimeout(r,200));}
     return send({calls:[patched?{...call,status:'connected',answer}:call]});
    }
    if(u.pathname==='/v1/calls/'+id&&req.method()==='PATCH'){
     assert.deepEqual(req.postDataJSON(),{status:'connected',answer});
     patched++; return send({call:{...call,status:'connected',answer}});
    }
    return send({user:me,peers:[caller],threads:[],recent:[],messages:[],locations:[],signals:[],iceServers:[]});
   });
   const accepted=page.waitForResponse(res=>res.url()===api+"/v1/calls/"+id&&res.request().method()==="PATCH",{timeout:8000});
   await page.goto(pageUrl);
   if(warm){
    await page.waitForFunction(()=>window.cachedCallers?.length===1);
    await page.evaluate(()=>window.fakeNativeWake());
   }
   await page.waitForFunction(()=>window.capture&&window.audioStarted);
   assert.deepEqual(await page.evaluate(()=>window.capture.video),kind==='video'?{facingMode:{ideal:'user'}}:false);
   assert.equal(await page.evaluate(()=>window.capture.audio.echoCancellation.ideal),true);
   await accepted;
   assert.equal(patched,1);
   await page.close();
  }
  console.log('PASS: cold native audio and resumed native video accept once, keep AEC, and submit a WebRTC answer.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
