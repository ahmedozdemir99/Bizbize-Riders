const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3905';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const width of [320,390,393,430,1024]){
   const page=await b.newPage({viewport:{width,height:794},isMobile:width<500,hasTouch:width<500,reducedMotion:width===320?"reduce":"no-preference"});
   page.setDefaultTimeout(8000);
   await page.addInitScript(support=>{
    localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'fixture',user:{id:'fixture1',name:'Test Sürücü'}}}));
    window.__geo=0;window.__spoken=[];
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(){window.__geo++;},watchPosition(){window.__geo++;}}});
    const optional=undefined;
    const recognition=support?class {start(){setTimeout(()=>{this.onresult?.({results:[[{transcript:'Rize hava durumu'}]]});this.onend?.();},20);}abort(){this.onend?.();}}:optional;
    Object.defineProperty(window,'SpeechRecognition',{value:recognition,configurable:true});
    Object.defineProperty(window,'webkitSpeechRecognition',{value:optional,configurable:true});
    Object.defineProperty(window,'speechSynthesis',{value:{cancel(){},getVoices:()=>[],speak:utterance=>window.__spoken.push([utterance.lang,utterance.text])},configurable:true});
   },width===390);
   await page.route('https://riders.example.invalid/v1/**',r=>r.fulfill({json:{peers:[],messages:[],calls:[],threads:[],recent:[]},headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'}}));
   const gemini=[];
   await page.route('https://riders.example.invalid/v1/rid/gemini',r=>{
    const req=r.request();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET, POST, OPTIONS'};
    if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
    if(req.method()==='POST'){
     gemini.push(req.postDataJSON());return r.fulfill({json:{answer:'Merkür Güneş’e en yakın gezegendir.'},headers});
    }
    return r.fulfill({json:{enabled:width===390},headers});
   });
   let places=0,forecast=0,routes=0;
   const lookedUp=[];
   await page.route('https://geocoding-api.open-meteo.com/v1/search?**',r=>{
    places++;
    const name=new URL(r.request().url()).searchParams.get('name');lookedUp.push(name);
    const coordinates=name==='Trabzon'?[39.72,41]:name==='Of'?[40.27,40.94]:[40.52,41.02];
    return r.fulfill({json:{results:[{name,country_code:'TR',longitude:coordinates[0],latitude:coordinates[1]}]}});
   });
   await page.route('https://routing.openstreetmap.de/**',r=>{
    routes++;
    return r.fulfill({json:{code:'Ok',routes:[{geometry:{coordinates:[[39.72,41],[40,41.06],[40.27,40.94],[40.52,41.02]]},distance:75000,duration:4500,legs:[{distance:52000,duration:3100},{distance:23000,duration:1400}]}],waypoints:[{location:[39.72,41]},{location:[40.27,40.94]},{location:[40.52,41.02]}]}});
   });
   await page.route('**/maps/tr-districts-v1.json.gz',r=>r.fulfill({status:503}));
   await page.route('https://api.open-meteo.com/**',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(!q.get('hourly'))return r.fulfill({json:{current:{temperature_2m:17,relative_humidity_2m:65,weather_code:2,wind_speed_10m:12,is_day:1}}});
    forecast++;
    const hour=Math.floor(Date.now()/3600000)*3600;
    const hourly={time:Array.from({length:30},(_,i)=>hour+i*3600)};
    for(const [name,num] of Object.entries({temperature_2m:12,wind_speed_10m:28,wind_gusts_10m:51,precipitation_probability:65,precipitation:0.5,weather_code:80}))hourly[name]=Array(30).fill(num);
    const size=q.get('longitude').split(',').length;
    return r.fulfill({json:size===1?{hourly}:Array.from({length:size},()=>({hourly}))});
   });
   await page.goto(url);
   const garage=page.getByRole('region',{name:'Riders garajı'});
   const trigger=garage.getByRole('button',{name:/Rid sürüş asistanı/i});
   assert.equal(await page.locator('.riders-pilot-header').getByRole('button',{name:/Rid sürüş asistanı/i}).count(),0);
   await trigger.waitFor();
   const [title,frog,helmet]=await Promise.all([
    garage.getByRole('heading',{name:'Yol bizim.'}).boundingBox(),trigger.boundingBox(),
    garage.getByRole('img',{name:'BizBize Riders logo'}).boundingBox(),
   ]);
   assert(title&&frog&&helmet&&title.x+title.width<=frog.x&&frog.x+frog.width<=helmet.x,'Rid must occupy the gap between title and helmet');
   assert(frog.width>=44&&frog.height>=44,'Rid should be easy to tap');
   assert.equal(await trigger.locator('svg').evaluate(el=>getComputedStyle(el).animationName),width===320?'none':'riders-rid-hop');
   await trigger.click();
   const box=page.getByRole('dialog',{name:'Rid'});
   const field=box.getByRole('textbox',{name:'Rid’e sor'});
   const ask=async value=>{await field.fill(value);await box.getByRole('button',{name:'Sor',exact:true}).click();};
   await box.waitFor();
   assert.equal(places,0);
   if(width===390){
    await box.getByRole('button',{name:'Türkçe konuş'}).click();
    await box.getByText('Metin hazır. Düzenleyip sorabilirsin.').waitFor();
    assert.equal(await field.inputValue(),'Rize hava durumu');
    assert.equal(places,0);
    await box.getByRole('button',{name:'Sor',exact:true}).click();
   }else{
    await box.getByText(/Bu tarayıcı ses tanımayı desteklemiyor/).waitFor();
    await ask("Rize’de hava nasıl?");
   }
   await box.getByText(/Sıcaklık 12 °C/).waitFor();
   assert.deepEqual([places,forecast,routes],[1,1,0]);
   await box.getByRole('button',{name:'Rid yanıtını sesli oku'}).last().click();
   assert.equal(await page.evaluate(()=>window.__spoken[0][0]),'tr-TR');
   await ask("Trabzon'dan Rize'ye yol durumu");
   await box.getByText(/yaklaşık 75 km ve 1 saat 15 dakika/).waitFor();
   assert.deepEqual([places,forecast,routes],[3,2,1]);
   await ask('Rüzgâr ne kadar?');
   await box.getByText(/rüzgâr 28 km\/sa, hamle 51 km\/sa/).last().waitFor();
   assert.deepEqual([places,forecast,routes],[3,2,1]);
   await ask('Yol kapalı mı?');
   await box.getByText(/Canlı trafik, yol çalışması, kapanma/).waitFor();
   assert.deepEqual([places,forecast,routes],[3,2,1]);
   await ask('Rizeye gidilir mi şimdi hava yol durumu ver');
   await box.getByText(/Nereden çıkacaksın/).waitFor();
   assert.equal(lookedUp.at(-1),'Rize');
   assert.equal(routes,1,'No route shall be invented without departure');
   await ask("Yomra'dan çıkıyorum");
   await box.getByText(/Yomra → Rize için yaklaşık/).waitFor();
   await box.getByRole('link',{name:'KGM · Güncel yol durumu'}).last().waitFor();
   assert.equal(routes,2);
   await ask("Rize'ye gidilir mi");
   await box.getByText(/Nereden çıkacaksın/).last().waitFor();
   assert.equal(lookedUp.at(-1),'Rize');
   if(width===390){
    await ask('Güneşe en yakın gezegen hangisi?');
    const search=box.getByRole('button',{name:'Bu soruyu Gemini’ye sor'});
    await search.waitFor();
    assert.deepEqual(gemini,[],'Unrecognized prompts must not be sent automatically');
    await search.click();
    await box.getByText(/Merkür Güneş’e en yakın gezegendir/).waitFor();
    assert.deepEqual(gemini,[{prompt:'Güneşe en yakın gezegen hangisi?',consent:true}]);
   }else assert.equal(await box.getByRole('button',{name:'Gemini ile serbest soru'}).count(),0);
   assert.equal(await page.evaluate(()=>window.__geo),0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await box.getByRole('button',{name:'Rid’i kapat'}).click();
   await box.waitFor({state:'hidden'});
   console.log('PASS Rid',width);
   await page.close();
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
