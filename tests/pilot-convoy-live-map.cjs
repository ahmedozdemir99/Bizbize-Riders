const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3929';
const api='https://riders.example.invalid';
const id='66b19074-1ab8-43a3-a3c8-125012ba32ef';
const route='/v1/ride-groups/'+id+'/live-map';
const mine='c4f226f9-63dd-4333-aaf7-10049835fa30';

(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:320,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(7000);
  const network=[],sent=[];let localBaseReads=0;
  let share=null,pin=null;
  const now=Date.now();
  const rider={userId:'ee14a114-ef43-41dd-947b-c7bb9c7a919c',name:'Doğa Yılmaz',plate:'61 AB 123',latitude:40.985,longitude:39.747,accuracy:12,capturedAt:new Date(now-5000).toISOString(),expiresAt:new Date(now+50e3).toISOString()};
  const old={...rider,userId:'a56d81ea-6c47-4efa-afd5-a1412ca07fd1',name:'Süresi dolan',expiresAt:new Date(now-1000).toISOString()};
  await p.addInitScript(({api,mine})=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'test-only',user:{id:mine,name:'Ada Kaya'}}}));
   window.reads=0;window.watches=0;window.cleared=0;
   window.fix={coords:{latitude:40.9812,longitude:39.7856,accuracy:9},timestamp:Date.now()};
   Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
    getCurrentPosition(ok){window.reads++;queueMicrotask(()=>ok(window.fix));},
    watchPosition(ok){window.watches++;window.nextFix=ok;return 111;},
    clearWatch(n){if(n===111)window.cleared++;},
   }});
  },{api,mine});
  await p.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url()),m=q.method();
   if(u.origin===new URL(base).origin){if(u.pathname==='/maps/tr-districts-v1.json.gz')localBaseReads++;return r.continue();}
   if(u.origin!==api){network.push(q.url());return r.abort();}
   const send=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS'},...(status===204?{}:{json})});
   if(m==='OPTIONS')return send(null,204);
   if(u.pathname==='/v1/ride-groups')return send({groups:[{id,name:'Test Korteji',owner:false,memberCount:2}],archived:[],invites:[]});
   if(u.pathname!==route)return send({peers:[],messages:[],calls:[],threads:[],recent:[],members:[],meetup:null,alerts:[]});
   if(m==='GET')return send({locations:[rider,old,...(pin?[pin]:[])],share});
   sent.push([m,q.postDataJSON()]);
   if(m==='POST'){share={id:'f89adefe-a899-49a3-8e8c-11f0ebcc5ff4',plate:q.postDataJSON().plate??null,expiresAt:new Date(now+900000).toISOString()};return send({share},201);}
   if(m==='PATCH'){const v=q.postDataJSON();pin={...v,userId:mine,name:'Ada Kaya',plate:share.plate,capturedAt:new Date(v.capturedAt).toISOString(),expiresAt:share.expiresAt};return send({ok:true});}
   if(m==='DELETE'){share=null;pin=null;return send({ok:true});}
   return send({error:'bad_mock'},500);
  });
  p.on('pageerror',err=>console.error(err));
  await p.goto(base);
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  await p.getByRole('dialog').getByRole('button',{name:/Test Korteji/}).click();
  await p.getByRole('button',{name:'Canlı kortej haritası',exact:true}).click();
  const map=p.getByRole('dialog',{name:'Canlı Kortej Haritası'});
  await map.getByRole('button',{name:/Doğa Yılmaz.*61 AB 123/}).waitFor();
  await map.locator('svg[role=img] text').filter({hasText:'Doğa Yılmaz'}).waitFor();
  assert.equal(await map.getByText('Süresi dolan').count(),0);
  await map.locator('svg[role=img] path[fill-rule=evenodd]').first().waitFor();
  assert.equal(localBaseReads,1);
  assert.deepEqual(await p.evaluate(()=>[window.reads,window.watches]),[0,0],'Opening the map must not request GPS');
  assert.equal(await map.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  const plate=map.getByRole('textbox',{name:'Kendi plakan (isteğe bağlı)'});
  await plate.fill('invalid');
  await map.getByRole('button',{name:'Paylaşımı başlat'}).click();
  await map.getByRole('alert').getByText(/61 ABC 123/).waitFor();
  assert.deepEqual(sent,[]);
  await plate.fill('61abc123');
  await map.getByRole('button',{name:'Paylaşımı başlat'}).click();
  await map.getByRole('button',{name:/Ada Kaya \(sen\).*61 ABC 123/}).waitFor();
  assert.deepEqual(sent[0],['POST',{durationMinutes:15,plate:'61 ABC 123'}]);
  assert.equal(sent[1][0],'PATCH');
  assert.equal(sent[1][1].shareId,'f89adefe-a899-49a3-8e8c-11f0ebcc5ff4');
  assert.equal(sent[1][1].latitude,40.9812);
  await p.evaluate(()=>{window.nextFix({...window.fix,timestamp:Date.now()});});
  assert.equal(sent.filter(([m])=>m==='PATCH').length,1);
  await map.getByRole('button',{name:'Paylaşımı durdur'}).click();
  await map.getByRole('button',{name:'Paylaşımı başlat'}).waitFor();
  assert.equal(await map.getByRole('button',{name:/Ada Kaya/}).count(),0);
  assert.deepEqual(sent.at(-1),['DELETE',null]);
  assert.equal(await p.evaluate(()=>window.cleared),1);
  assert(!network.some(url=>/tile\.|openstreetmap|maps\.googleapis|mapbox|geocoding/i.test(url)),JSON.stringify(network));
  assert(!network.some(url=>/40\.9812|39\.7856/.test(url)),'No raw coordinates in outside requests');
  console.log('PASS: 320px live map, names/plates, expiry, explicit location permission, start/patch/stop, no third-party requests');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
