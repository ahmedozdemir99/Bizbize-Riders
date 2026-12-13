const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const app=process.env.PILOT_TEST_URL||'http://127.0.0.1:3915',api='https://riders.example.invalid';
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:390,height:820},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(8000);
  await p.addInitScript(api=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'edge-fixture',user:{id:'self',name:'Ada'}}}));
  },api);
  await p.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url());
   if(u.origin===new URL(app).origin)return r.continue();
   if(u.origin!==api)return r.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
   if(q.method()==='OPTIONS')return r.fulfill({status:204,headers});
   const messages=u.pathname==='/v1/messages'?Array.from({length:45},(_,i)=>({id:'test'+i,senderId:'peer',recipientId:'self',text:'Deneme mesajı '+i,createdAt:new Date(Date.now()-10000+i).toISOString()})):[];
   return r.fulfill({headers,json:{peers:[{id:'peer',name:'Deniz'}],recent:[],calls:[],threads:[],locations:[],messages}});
  });
  await p.goto(app);
  await p.evaluate(()=>{
    document.documentElement.style.setProperty('--safe-area-inset-top','27px');
    document.documentElement.style.setProperty('--safe-area-inset-bottom','22px');
  });
  await p.getByRole('article',{name:'Hız ve mesafe'}).waitFor();
  const home=await p.evaluate(()=>({height:document.scrollingElement.scrollHeight,client:document.scrollingElement.clientHeight,
    over:getComputedStyle(document.documentElement).overscrollBehaviorY,
    bottom:getComputedStyle(document.querySelector('.riders-bottom-dock')).paddingBottom}));
  assert.equal(home.height,home.client,'short home must fit, even with Android system insets');
  const homeViewport=p.locator('.riders-home-viewport');
  assert.equal(await homeViewport.evaluate(el=>getComputedStyle(el).position),'fixed');
  const frame=await homeViewport.boundingBox();
  assert.equal(home.over,'none');
  assert(parseFloat(home.bottom)>22);
  await p.mouse.move(200,450);await p.mouse.wheel(0,1500);
  assert.equal(await p.evaluate(()=>window.scrollY),0);
  await p.mouse.wheel(0,-1500);
  assert.deepEqual(await homeViewport.boundingBox(),frame,'home shell is pinned to the same coordinates after either pull');
  assert.equal(await p.locator('.riders-home-content').evaluate(el=>el.scrollTop),0);

  await p.getByRole('button',{name:'Kokpit',exact:true}).click();
  await p.getByRole('region',{name:'Nazar ayeti ve yolculuk duası'}).waitFor();
  assert.equal(await homeViewport.count(),0);
  await p.evaluate(()=>window.scrollTo(0,1e5));
  assert(await p.evaluate(()=>window.scrollY>0),'long cockpit can scroll');
  await p.getByRole('button',{name:'Garaja dön',exact:true}).click();
  await p.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await p.getByRole('button',{name:'Deniz',exact:true}).click();
  const log=p.getByRole('log',{name:'Sohbet mesajları'});
  await log.getByText('Deneme mesajı 44',{exact:true}).waitFor();
  assert.equal(await log.evaluate(el=>getComputedStyle(el).overscrollBehaviorY),'none');
  assert(await log.evaluate(el=>el.scrollHeight>el.clientHeight),'long chat list can scroll independently');
  await log.evaluate(el=>{el.scrollTop=0;});
  assert.equal(await log.evaluate(el=>el.scrollTop),0);
  assert.equal(await p.evaluate(()=>window.scrollY),0);
  console.log('PASS: short home does not scroll even with safe areas, long cockpit/chat still scroll, document remains fixed behind a chat');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
