const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3873';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const width of [320,390,1366]){
  const context=await browser.newContext({viewport:{width,height:860},isMobile:width<500,hasTouch:width<500});
  await context.addInitScript(()=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'fixture',user:{id:'fixture1',name:'Test Sürücü'}}}));
   window.__counts={watch:0,get:0,clear:0};
   const fix=fn=>setTimeout(()=>fn({coords:{latitude:41.01,longitude:39.5,accuracy:4,speed:11.667},timestamp:Date.now()}),0);
   Object.defineProperty(navigator,'geolocation',{value:{watchPosition:fn=>{window.__counts.watch++;fix(fn);return 1},getCurrentPosition:fn=>{window.__counts.get++;fix(fn)},clearWatch:()=>window.__counts.clear++}});
  });
  await context.route('https://riders.example.invalid/v1/**',route=>{
   const entries=route.request().url();
   const json=entries.endsWith('/peers')?{peers:[{id:'peer2',name:'Deniz'}]}:entries.endsWith('/calls')?{calls:[]}:entries.endsWith('/inbox')?{threads:[{id:'peer2',name:'Deniz',preview:'Selam',createdAt:new Date().toISOString(),mine:false,unread:false}],recent:[{id:'peer2',name:'Deniz'}]}:{messages:[],locations:[],threads:[]};
   return route.fulfill({status:route.request().method()==='OPTIONS'?204:200,headers:{'access-control-allow-origin':url,'access-control-allow-headers':'authorization, content-type'},json});
  });
  await context.route('https://api.open-meteo.com/**',route=>width===320?route.fulfill({status:503,json:{error:true}}):route.fulfill({json:{current:{temperature_2m:17,relative_humidity_2m:65,weather_code:2,wind_speed_10m:12,is_day:1}}}));
  const p=await context.newPage();
  await p.goto(url);
  const cockpit=p.getByRole('region',{name:'Sürüş araçları'});
  const speed=cockpit.getByRole('article',{name:'Hız ve mesafe'}),weather=cockpit.getByRole('article',{name:'Hava durumu'});
  await speed.getByText('GPS kapalı').waitFor();
  const left=await speed.boundingBox(),right=await weather.boundingBox();
  assert(left&&right&&left.y===right.y&&left.x+left.width<right.x,'widgets stay in one row');
  assert(left.height<=112&&right.height<=112,'home widgets are small');
  assert.equal(await cockpit.getByRole('heading',{name:'Sürüş araçları'}).count(),0);

  const garage=p.getByRole('region',{name:'Riders garajı'});
  const mascot=garage.getByRole('button',{name:'Vınvın sürüş asistanı'}).locator('[data-vinvin-mascot="motor"]');
  await mascot.waitFor();
  await p.waitForFunction(()=>document.querySelector('[data-vinvin-mascot="motor"]')?.naturalWidth===320);
  assert((await mascot.boundingBox())?.width>=39);
  const lightBlue=el=>{const triplet=getComputedStyle(el).backgroundColor.match(/\d+/g)?.slice(0,3).map(Number);return triplet?.length===3&&triplet[2]-triplet[0]>=60&&triplet[1]-triplet[0]>=35;};
  assert(await garage.getByRole('button',{name:'Vınvın sürüş asistanı'}).evaluate(lightBlue));


  const hero=await garage.boundingBox();
  assert(hero&&hero.height>=250&&hero.height>left.height*2,'garage is the primary card');
  const actionBounds=await Promise.all(['Kortejler','Yeni sohbet'].map(name=>garage.getByRole('button',{name,exact:true}).boundingBox()));
  assert(actionBounds.every(box=>box&&box.height>=53)&&actionBounds[0].y===actionBounds[1].y
    &&Math.abs(actionBounds[0].width-actionBounds[1].width)<2&&actionBounds[0].width+actionBounds[1].width>hero.width*.8,'equal, prominent actions on one row');

  assert.equal(await garage.locator('.riders-garage-logo').count(),1);
  const silhouette=garage.locator('.riders-garage-watermark');
  const art=await silhouette.boundingBox(), controls=await garage.getByRole('button',{name:'Kortejler'}).boundingBox();
  assert(art&&controls&&art.y+art.height<=controls.y,'watermark stays above garage actions');
  assert(await silhouette.evaluate(e=>Number(getComputedStyle(e).opacity)<0.2&&getComputedStyle(e).pointerEvents==='none'));

  const inbox=p.getByRole('region',{name:'Sohbetler',exact:true});
  assert.equal(await inbox.count(),0);
  await p.getByRole('button',{name:'Deniz sohbetini aç'}).waitFor();
  await weather.getByText(width===320?'Veri alınamadı':'17',{exact:width!==320}).waitFor();
  await weather.getByRole('button',{name:'Konumu seç'}).click();
  await p.getByText('Hava Durumu Konumunu Seç',{exact:true}).waitFor();
  await p.getByRole('button',{name:'✕',exact:true}).click();
  assert.equal(await p.evaluate(()=>window.__counts.watch+window.__counts.get),0);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===390&&process.env.RIDERS_COCKPIT_PREVIEW)await p.screenshot({path:process.env.RIDERS_COCKPIT_PREVIEW,fullPage:true});
  await speed.getByRole('button',{name:'Ölçümü başlat'}).click();
  await speed.getByText('42',{exact:true}).waitFor();
  await speed.getByRole('button',{name:'Ölçümü bitir'}).click();
  await speed.getByText('GPS kapalı').waitFor();
  assert(await p.evaluate(()=>window.__counts.clear>0));
  const dock=p.getByRole('navigation',{name:'Riders ana menüsü'});
  const paint=bs=>bs.filter(b=>getComputedStyle(b).display!=='none').map(b=>getComputedStyle(b).getPropertyValue('--riders-key-top').trim());
  const burgundy='#a73961', blue='#3971a0';
  assert.deepEqual(await dock.getByRole('button').allTextContents(),['Sohbetler','Kortejler','Kokpit','Aramalar']);
  assert.deepEqual(await dock.getByRole('button').evaluateAll(paint),[burgundy,blue,burgundy,blue]);
  assert.deepEqual(await p.locator('.riders-head-controls>button').evaluateAll(paint),width<=375?[burgundy,blue,burgundy]:[burgundy,blue,burgundy,blue]);
  await dock.getByRole('button',{name:'Kokpit',exact:true}).click();
  await cockpit.getByRole('heading',{name:'Sürüş araçları'}).waitFor();
  const cockpitVin=cockpit.getByRole('button',{name:'Vınvın sürüş asistanı',exact:true});
  assert.equal(await cockpitVin.locator('[data-vinvin-mic]').count(),1);
  assert.equal(await cockpitVin.locator('[data-vinvin-mascot="motor"]').getAttribute('src'),'/vinvin-moto-v1.webp');
  assert(await cockpitVin.evaluate(lightBlue));
  await cockpitVin.click();
  const vinDialog=p.getByRole('dialog',{name:'Vınvın',exact:true});
  assert(await vinDialog.locator('.riders-vinvin-surface').evaluate(lightBlue));
  await vinDialog.getByRole('button',{name:'Vınvın’ı kapat'}).click();


  assert.equal(await p.getByRole('button',{name:'Vınvın sürüş asistanı',exact:true}).count(),1);
  const script=cockpit.getByRole('region',{name:'Nazar ayeti ve yolculuk duası'});
  await script.waitFor();
  assert.equal(await script.locator('[lang="ar"][dir="rtl"]').count(),2);
  assert(await script.locator('p').first().evaluate(el=>getComputedStyle(el).direction==='rtl'&&el.scrollWidth<=el.clientWidth+1));
  await p.evaluate(async()=>{await document.fonts.ready;});
  assert(await p.evaluate(()=>['Riders Manrope','Riders Barlow','Riders Naskh'].every(name=>
    Array.from(document.fonts).some(face=>face.family.replace(/["']/g,'')===name&&face.status==='loaded'))));
  const dragon=cockpit.locator('.riders-engraving-dragon');
  assert.equal(await dragon.getAttribute('aria-hidden'),'true');
  assert(await dragon.evaluate(el=>getComputedStyle(el).pointerEvents==='none'&&Number(getComputedStyle(el).opacity)<.2));

  assert(await speed.locator('.riders-speed-art').isVisible(),'full cockpit retains the gauge');

  assert.deepEqual(await dock.getByRole('button').evaluateAll(paint),[burgundy,blue,burgundy,blue]);
  assert.equal(await p.getByRole('region',{name:'Sürücü rehberi'}).count(),0);
  await dock.getByRole('button',{name:'Sohbetler',exact:true}).click();
  await inbox.getByRole('button',{name:'Deniz',exact:true}).waitFor();
  await inbox.getByRole('button',{name:'Yeni sohbet',exact:true}).waitFor();
  const inboxVin=inbox.getByRole('button',{name:'Vınvın sürüş asistanı',exact:true});
  assert.equal(await inboxVin.locator('[data-vinvin-mic]').count(),1);
  const buttons=await Promise.all([inboxVin.boundingBox(),inbox.getByRole('button',{name:'Yeni sohbet',exact:true}).boundingBox()]);
  assert(buttons.every(Boolean)&&Math.abs(buttons[0].y-buttons[1].y)<2);
  assert.equal(await p.getByText('Vınvın · Sesli komut',{exact:true}).count(),0);
  await inbox.getByRole('textbox',{name:'Sohbet ara'}).fill('Yok');
  await inbox.getByText('Bu isimle sohbet bulunamadı.').waitFor();
  assert.equal(await cockpit.isVisible(),false);
  await inbox.getByRole('button',{name:'Ana sayfaya dön'}).click();
  assert.equal(await inbox.count(),0);
  await p.getByRole('button',{name:'Deniz sohbetini aç'}).waitFor();
  assert.equal(await p.getByRole('region',{name:'Sürücü rehberi'}).count(),0);
  const newChat=p.getByRole('button',{name:'Yeni sohbet',exact:true});
  await newChat.waitFor();
  assert.equal(await newChat.evaluate(b=>getComputedStyle(b).position),'static');
  await newChat.click();
  const picker=p.getByRole('dialog',{name:'Sürücü seç'});
  await picker.waitFor();
  assert.equal(await picker.locator('.riders-handlebar-mark').count(),0);
  for(const name of ['Kişileri yönet','Sohbetlere dön']){
   const b=picker.getByRole('button',{name,exact:true});
   assert(await b.evaluate(e=>e.getBoundingClientRect().height>=44));
   // The back button can start hovered; either burgundy shade is valid.
   const colors=['rgb(171, 53, 94)','rgb(188, 70, 114)'];
   assert(colors.includes(await b.evaluate(e=>getComputedStyle(e).backgroundColor)));
  }
  const rider=picker.getByRole('button',{name:'Deniz',exact:true});
  assert.equal(await rider.locator('.riders-roster-emblem').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(171, 53, 94)');
  assert(await picker.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await rider.click();
  await picker.waitFor({state:'hidden'});
  await p.getByRole('log',{name:'Sohbet mesajları'}).waitFor();
  if(process.env.RIDERS_ASSERT_NO_CHAT_COCKPIT)assert.equal(await cockpit.isVisible(),false);
  await context.close();console.log('PASS cockpit',width);
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
