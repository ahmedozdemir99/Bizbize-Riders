const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3933';
const api='https://riders.example.invalid';
const staticPoint='41.01234,39.76543',livePoint='40.99876,39.77123';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:320,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(9000);
  const other='fixture-peer',mine='fixture-self',network=[];
  let ownMapLoad=0,expiry=null;
  await p.addInitScript(({api,mine,native})=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'test-only',user:{id:mine,name:'Ada'}}}));
   if(native){
     window.CapacitorCustomPlatform={name:"android"};
     window.Capacitor={getPlatform:()=> 'android',isNativePlatform:()=>true,
       PluginHeaders:[{name:'RidersAndroid',methods:[{name:'openRoadMap',rtype:'promise'}]}],
       nativePromise:async (_name,key,options)=>{if(key==='openRoadMap')window.openedRoadMap=options;return {};},
       nativeCallback:()=> 'fixture'};
   }
   window.geoReads=0;
   const noGPS=()=>{window.geoReads++;throw Error('Passive location viewing may not request GPS');};
   Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:noGPS,watchPosition:noGPS}});
  },{api,mine,native:!!process.env.RIDERS_MAP_NATIVE});
  await p.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url()),m=q.method();
   if(u.origin===new URL(base).origin){if(u.pathname==='/maps/tr-districts-v1.json.gz')ownMapLoad++;return r.continue();}
   if(u.origin!==api){network.push(q.url());return r.abort();}
   const send=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'},...(status===204?{}:{json})});
   if(m==='OPTIONS')return send(null,204);
   if(u.pathname==='/v1/messages')return send({messages:[
    {id:'static-1',text:'[Riders konumu] '+staticPoint,senderId:other,recipientId:mine,createdAt:new Date().toISOString()},
   ]});
   if(u.pathname==='/v1/live-location'){
    expiry??=Date.now()+5000;
    return send({locations:[{id:'fixture-location',latitude:Number(livePoint.split(',')[0]),longitude:Number(livePoint.split(',')[1]),
      senderId:other,recipientId:mine,updatedAt:new Date(Date.now()-5000).toISOString(),expiresAt:new Date(expiry).toISOString()}]});
   }
   return send({peers:[{id:other,name:'Deniz'}],messages:[],calls:[],threads:[],recent:[],roster:[],locations:[]});
  });
  await p.goto(base);
  await p.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await p.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true}).click();
  const log=p.getByRole('log',{name:'Sohbet mesajları'}),card=log.getByLabel('Paylaşılan sabit konum');
  await card.getByRole('link',{name:'Google Maps’te aç',exact:true}).waitFor();
  await card.getByRole('img',{name:/Paylaşılan konum haritası/}).waitFor();
  await card.locator('svg path[fill-rule=evenodd]').first().waitFor();
  assert.equal(await card.getByText('Enlem',{exact:true}).count(),1);
  assert.equal(new URL(await card.getByRole('link',{name:'Google Maps’te aç',exact:true}).getAttribute('href')).searchParams.get('center'),staticPoint);
  const target=new URL(await card.getByRole('link',{name:'Google Maps’te aç',exact:true}).getAttribute('href'));
  assert.equal(target.pathname,'/maps/@');
  assert.equal(target.searchParams.get('map_action'),'map');
  assert.equal(target.searchParams.get('basemap'),'roadmap');
  if(process.env.RIDERS_MAP_NATIVE){
   assert.equal(await p.evaluate(()=>window.openedRoadMap),undefined);
   await card.getByRole('link',{name:'Google Maps’te aç',exact:true}).click();
   await p.waitForFunction(()=>window.openedRoadMap,{},{timeout:2500});
   assert.deepEqual(await p.evaluate(()=>window.openedRoadMap),{latitude:41.01234,longitude:39.76543});
   assert.equal(p.url(),base+'/','Android bridge must not replace the chat page');
  }

  const live=p.getByRole('complementary',{name:'Paylaşılan canlı konum'});
  await live.getByRole('img',{name:/Canlı konum haritası/}).waitFor();
  assert.equal(new URL(await live.getByRole('link',{name:'Google Maps’te aç',exact:true}).getAttribute('href')).searchParams.get('center'),livePoint);
  await live.getByText(/Deniz · .*güncellendi/).waitFor();
  assert((await live.boundingBox()).height<150,'Live map must not occupy a large slice of the small chat screen');
  assert.equal(await p.evaluate(()=>window.geoReads),0);
  assert.equal(ownMapLoad,1,'The previews share a single local district download');
  assert(!network.some(url=>/tile\.|openstreetmap|maps\.googleapis|mapbox|geocoding|41\.01234|39\.76543|40\.99876|39\.77123/i.test(url)),JSON.stringify(network));
  assert.equal(await log.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await live.waitFor({state:'hidden',timeout:9000});
  await card.waitFor();
  assert(!await p.locator('a[href*="40.99876"]').count(),'Expired exact coordinates must be absent from rendered links');
  console.log('PASS: local free previews with Google only on tap, Android bridge, live expiry');
 }finally{await b.close();}
})().catch(error=>{console.error(error);process.exit(1);});
