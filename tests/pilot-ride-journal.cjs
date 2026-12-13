const {chromium}=require('playwright'),assert=require('node:assert/strict');
const app=process.env.PILOT_TEST_URL||'http://127.0.0.1:3914',api='https://riders.example.invalid';
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:320,height:810},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(6000);
  await p.addInitScript(({api,account})=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'fixture',user:{id:account,name:'Ada'}}}));
   const pos=(delta=0)=>({coords:{latitude:41+delta,longitude:39,accuracy:4,speed:10},timestamp:Date.now()});
   let watching;
   window.stepGPS=()=>watching(pos(.00015));
   Object.defineProperty(navigator,'geolocation',{value:{
     watchPosition(fn){watching=fn;setTimeout(()=>fn(pos()),0);return 1;},
     getCurrentPosition(fn){setTimeout(()=>fn(pos()),0);},clearWatch(){watching=undefined;},
   }});
  },{api,account:'fixture-driver'});
  await p.route('**/*',r=>{
   const req=r.request(),url=new URL(req.url());
   if(url.origin===new URL(app).origin)return r.continue();
   if(url.origin!==api)return r.abort();
   const options=req.method()==='OPTIONS';
   return r.fulfill({status:options?204:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,OPTIONS'},...options?{}:{json:{peers:[],calls:[],threads:[],recent:[],locations:[],messages:[]}}});
  });
  await p.goto(app);
  const journal=p.getByRole('region',{name:'Sürüş defteri'});
  assert.equal(await journal.count(),0);
  await p.getByRole('navigation',{name:'Riders ana menüsü'}).getByRole('button',{name:'Kokpit',exact:true}).click();
  await journal.waitFor();
  await journal.getByText('Araç bilgileri',{exact:true}).click();
  await journal.getByLabel('Marka ve model').fill('Honda CB500X');
  await journal.getByLabel('Kilometre sayacı (km)').fill('18500');
  await journal.getByRole('button',{name:'Aracı kaydet'}).click();
  await journal.getByText('Sürüşler ve güzergâh',{exact:true}).click();
  await journal.getByLabel('Mesafe (km)',{exact:true}).fill('38');
  await journal.getByLabel('Güzergâh (isteğe bağlı)').fill('Yomra – Of');
  await journal.getByRole('button',{name:'Sürüş ekle'}).click();
  await journal.getByRole('list',{name:'Sürüş geçmişi'}).getByText('Yomra – Of').waitFor();
  await journal.getByText('Yakıt',{exact:true}).click();
  await journal.getByLabel('Alınan yakıt (L)').fill('8.4');
  await journal.getByLabel('Ödenen tutar (TL)').fill('360');
  await journal.getByRole('button',{name:'Yakıt ekle'}).click();
  await journal.getByText('Bakım planı',{exact:true}).click();
  await journal.getByLabel('Bakım adı').fill('Zincir bakımı');
  await journal.getByLabel('Hedef sayaç (km)').fill('18500');
  await journal.getByRole('button',{name:'Bakım ekle'}).click();
  await journal.getByRole('list',{name:'Bakım kayıtları'}).getByText(/Bakım zamanı/).waitFor();
  const cockpit=p.getByRole('region',{name:'Sürüş araçları'});
  await cockpit.getByRole('button',{name:'Ölçümü başlat'}).click();
  await cockpit.getByRole('article',{name:'Hız ve mesafe'}).getByText('36',{exact:true}).waitFor();
  await p.evaluate(()=>window.stepGPS());
  await p.waitForFunction(()=>document.querySelector('.riders-dial-meta strong').textContent==='17 m');
  await cockpit.getByRole('button',{name:'Ölçümü bitir'}).click();
  await journal.getByText('GPS sürüşü deftere kaydedildi.').waitFor();
  const state=await p.evaluate(()=>JSON.parse(localStorage.getItem('riders-ride-journal-v1:fixture-driver')));
  assert.equal(state.rides.length,2);assert.equal(state.rides[0].source,'gps');assert(state.rides[0].distanceKm>0);
  assert.equal(state.fuel[0].liters,8.4);assert.equal(state.vehicle.odometer,18500);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.reload();
  assert.equal(await journal.count(),0);
  await p.getByRole('navigation',{name:'Riders ana menüsü'}).getByRole('button',{name:'Kokpit',exact:true}).click();
  await journal.getByText('2 sürüş',{exact:true}).waitFor();
  await journal.getByText(/Honda CB500X/).waitFor();
  console.log('PASS 320px vehicle/ride/fuel/maintenance, GPS recorded once, persistence, Kokpit only');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
