const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.ANDROID_TEST_URL||'http://127.0.0.1:3079';
const endpoint=process.env.PILOT_TEST_API||'https://riders.example.invalid';
const origin=new URL(base).origin;
const me={id:'11111111-1111-4111-8111-111111111111',name:'Sürücü'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:320,height:760},serviceWorkers:'block'});
  await p.addInitScript(({me,endpoint})=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:endpoint,session:{token:'test',user:me}}));
   let enabled=true;
   window.CapacitorCustomPlatform={name:'android'};
   window.Capacitor={PluginHeaders:[{name:'RidersAndroid',methods:[
     ...['pending','settings','delivery','token','requestPermission','requestCallScreen','callerNames','removeListener'].map(name=>({name,rtype:'promise'})),
     {name:'addListener',rtype:'callback'}]}],
     nativePromise:async(_plugin, method,input)=>{
       if(method==='settings')return{permission:'granted',configured:true,enabled,fullScreen:true};
       if(method==='token')return{token:'fixture_token_only_not_personal'};
       if(method==='delivery')enabled=input.enabled;
       if(method==='requestPermission')return{permission:'granted'};
       return{};
     },nativeCallback:()=> 'fixture'};
  },{me,endpoint});
  const pushes=[];
  await p.route('**/*',route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin===origin)return route.continue();
   if(url.origin!==endpoint)return route.abort();
   const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(url.pathname==='/v1/push'&&request.method()==='POST')pushes.push(request.postDataJSON().action);
   return route.fulfill({status:200,headers,json:{ok:true,androidReady:true,subscribed:true,accepted:true,user:me,calls:[],peers:[],threads:[],recent:[]}});
  });
  await p.goto(base);
  await p.getByRole('button',{name:'Ayarlar',exact:true}).click();
  const settings=p.getByRole('region',{name:'Ayarlar'});
  const toggle=settings.getByRole('switch',{name:'Bildirimler',exact:true});
  await toggle.waitFor();
  await p.waitForFunction(()=>document.querySelector('[role="switch"]')?.getAttribute('aria-checked')==='true');
  assert.equal(await settings.getByText('Komuta Merkezi',{exact:false}).count(),0);
  assert.equal(await settings.getByRole('button',{name:'Sohbet yedeği',exact:false}).count(),1);
  const tools=settings.getByText('Bildirim araçları',{exact:true});
  assert.equal(await settings.getByRole('button',{name:'Deneme gönder'}).isVisible(),false);
  await tools.click();
  const a=await settings.getByRole('button',{name:'Deneme gönder'}).boundingBox();
  const b=await settings.getByRole('button',{name:'Kilit ekranı ayarı'}).boundingBox();
  assert(a&&b&&Math.abs(a.y-b.y)<1&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1);
  await settings.getByRole('button',{name:'Deneme gönder'}).click();
  await p.waitForFunction(()=>document.querySelector('[role="switch"]')?.getAttribute('disabled')===null);
  await toggle.click();
  await p.waitForFunction(()=>document.querySelector('[role="switch"]')?.getAttribute('aria-checked')==='false');
  assert.equal(await tools.count(),0);
  await toggle.click();
  await p.waitForFunction(()=>document.querySelector('[role="switch"]')?.getAttribute('aria-checked')==='true');
  assert.deepEqual(pushes,['android-test','android-unsubscribe','android-subscribe']);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  console.log('PASS: 320 px settings; one stateful switch, equal diagnostic buttons, backup retained, Komuta removed.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
