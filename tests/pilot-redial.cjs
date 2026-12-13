const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const desktop=process.env.PILOT_TEST_URL||'http://127.0.0.1:3078';
const android=process.env.ANDROID_TEST_URL;
const endpoint=process.env.PILOT_TEST_API||'https://riders.example.invalid';
const me={id:'11111111-1111-4111-8111-111111111111',name:'Test Sürücü'};
const person={id:'22222222-2222-4222-8222-222222222222',name:'Test Kişi'};
const token='test-only';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  const seen=[];
  await page.addInitScript(({me,token,endpoint})=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:endpoint,session:{token,user:me}}));
   Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>new MediaStream()}});
   window.RTCPeerConnection=class {
    createOffer(){return Promise.resolve({type:'offer',sdp:'v=0'});}
    setLocalDescription(o){this.localDescription={toJSON:()=>o};return Promise.resolve();}
    close(){}
   };
  },{me,token,endpoint});
  await page.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===new URL(desktop).origin)return route.continue();
   if(url.origin!==endpoint)return route.abort();
   const origin=new URL(desktop).origin;
   const send=(json,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET, POST, OPTIONS'},...(status===204?{}:{json})});
   if(req.method()==='OPTIONS')return send(null,204);
   if(url.pathname==='/v1/call-history')return send({calls:[{id:'past-1',peerId:person.id,peerName:person.name,kind:'audio',direction:'incoming',status:'missed',createdAt:new Date().toISOString()}]});
   if(url.pathname==='/v1/calls'&&req.method()==='POST'){
    const data=req.postDataJSON();seen.push(data);
    return send({call:{id:'call_test',callerId:me.id,calleeId:data.peerId,kind:data.kind,status:'ringing',offer:data.offer,createdAt:new Date().toISOString()}},201);
   }
   return send({user:me,peers:[],calls:[],threads:[],recent:[],messages:[],locations:[],signals:[],iceServers:[]});
  });
  await page.goto(desktop);
  await page.getByRole('button',{name:'Arama geçmişi',exact:true}).click();
  await page.getByRole('button',{name:person.name+' kişisini sesli geri ara'}).click();
  await page.getByText('Aranıyor…',{exact:true}).waitFor({timeout:8000});
  assert.equal(seen.length,1);
  assert.equal(seen[0].peerId,person.id);
  assert.equal(seen[0].kind,'audio');
  if(android){
   const visitor=await browser.newPage({serviceWorkers:'block'});
   await visitor.goto(android);
   const pair=visitor.getByRole('button',{name:'Mevcut hesabımı bağla',exact:true});
   await pair.waitFor({timeout:8000});
   assert(await visitor.getByText(/BizBize Riders Android 1\.0\.3/).isVisible());
   await pair.click();
   assert(await visitor.getByLabel('Eşleştirme kodu').isVisible());
  }
  console.log('PASS: tap latest call with no chat selected, dial the correct target and mode, Android pairing visible without injected bridge');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
