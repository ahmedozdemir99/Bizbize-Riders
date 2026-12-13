const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const pageUrl=process.env.ANDROID_TEST_URL||'http://127.0.0.1:3079';
const api=process.env.PILOT_TEST_API||'https://riders.example.invalid';
const origin=new URL(pageUrl).origin;
const me={id:'11111111-1111-4111-8111-111111111111',name:'Alıcı'};
const caller={id:'22222222-2222-4222-8222-222222222222',name:'Arayan'};
const offer={type:'offer',sdp:'v=0'},answer={type:'answer',sdp:'v=0'};
const id='call_direct_fixture_01';
const lockedUrl=new URL('/riders-locked-call.html?chat=should-not-open',pageUrl).href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const [kind,reply] of [['audio','accept'],['video','accept'],['audio','reject']]){
   const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
   const call={id,callerId:caller.id,calleeId:me.id,kind,status:'ringing',createdAt:new Date().toISOString(),offer};
   const action={callId:id,action:reply,expiresAt:Date.now()+45000,caller:caller.name};
   await page.addInitScript(({me,api,action,answer})=>{
    localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'test-only',user:me}}));
    const listeners={};
    window.CapacitorCustomPlatform={name:'android'};
    window.Capacitor={PluginHeaders:[{name:'RidersAndroid',methods:[
     ...['pending','dismiss','callerNames','startCallAudio','stopCallAudio','removeListener','lockedAction','lockedConnected','lockedClose'].map(name=>({name,rtype:'promise'})),
     {name:'addListener',rtype:'callback'}]}],
     nativePromise:async (_p,m,input)=>{if(m==='lockedAction')return action;
      if(m==='lockedClose')window.closedNativeCall=true;
      if(m==='callerNames')window.cachedCallers=input.riders;if(m==='startCallAudio')window.audioStarted=input;return{};},
     nativeCallback:(_p,_m,input,cb)=>{listeners[input.eventName]=cb;return 'fixture';}};
    Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async constraints=>{window.capture=constraints;return new MediaStream();}}});
    window.RTCPeerConnection=class {
     async setRemoteDescription(o){this.remoteDescription=o;}
     async createAnswer(){return answer;}
     async setLocalDescription(a){this.localDescription={toJSON:()=>a};}
     close(){}
    };
   },{me,api,action,answer});
   let patched=0;const requested=[];
   let sampled=false;
   await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin===origin)return route.continue();
    if(u.origin!==api)return route.abort();
    const send=(json,status=200)=>route.fulfill({status,headers:{
     'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type',
     'access-control-allow-methods':'GET,PATCH,OPTIONS'},...(status===204?{}:{json})});
    if(req.method()==='OPTIONS')return send(null,204);
    requested.push(u.pathname);
    if(u.pathname==='/v1/calls'){
     if(!sampled){sampled=true;await new Promise(r=>setTimeout(r,200));}
     return send({calls:[{...call,id:'call_unrelated_fixture_02'},patched?{...call,status:'connected',answer}:call]});
    }
    if(u.pathname==='/v1/calls/'+id&&req.method()==='PATCH'){
     assert.deepEqual(req.postDataJSON(),reply==='accept'?{status:'connected',answer}:{status:'rejected'});
     patched++; return send({call:{...call,status:'connected',answer}});
    }
    return send({user:me,peers:[caller],threads:[],recent:[],messages:[],locations:[],signals:[],iceServers:[]});
   });
   const accepted=page.waitForResponse(res=>res.url()===api+"/v1/calls/"+id&&res.request().method()==="PATCH",{timeout:8000});
   await page.goto(lockedUrl);
   await page.getByRole('main',{name:'Kilitli arama ekranı'}).waitFor();
   await page.getByRole('heading',{name:caller.name}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Ayarlar',exact:true}).count(),0);
   assert.equal(await page.getByRole('button',{name:'Garaja dön'}).count(),0);
   await accepted;
   assert.equal(patched,1);
   if(reply==='accept'){
    assert.deepEqual(await page.evaluate(()=>window.capture.video),kind==='video'?{facingMode:{ideal:'user'}}:false);
    assert.equal(await page.evaluate(()=>window.capture.audio.echoCancellation.ideal),true);
    await page.getByRole('button',{name:'Aramayı kapat'}).waitFor();
   }else{
    assert.equal(await page.evaluate(()=>window.capture),undefined);
    await page.waitForFunction(()=>window.closedNativeCall);
   }
   assert(requested.every(path=>path==='/v1/calls'||path==='/v1/calls/'+id||path==='/v1/calls/'+id+'/signals'||path==='/v1/turn'));
   await page.close();
  }
  console.log('PASS: call-only surface accepts audio/video and rejects without capture; no chat, users, or settings loaded.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
