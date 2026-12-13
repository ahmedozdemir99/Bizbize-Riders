const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3917';
const api='https://bizbize-riders-api.ahmedkadiri99-33c.workers.dev';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   await page.addInitScript(origin=>localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:origin,session:{token:'synthetic',user:{id:'rider1',name:'Test Sürücü'}}})),api);
   const outbound=[],requests=[],unexpected=[];
   let fail=false;
   await page.route('**/*',route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.origin===new URL(base).origin)return route.continue();
    if(url.origin!==api){outbound.push([url.hostname,req.resourceType()]);return route.abort();}
    const reply=(json,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
    if(req.method()==='OPTIONS')return reply(null,204);
    if(url.pathname==='/v1/rid/gemini'){
     if(req.method()==='GET')return reply({enabled:true});
     requests.push(req.postDataJSON());
     return fail?reply({},503):reply({answer:'Gemini deneme yanıtı: güncel yol bilgisi doğrulanmadı.'});
    }
    if(url.pathname.startsWith('/v1/rid/'))unexpected.push(url.pathname);
    return reply({roster:[],members:[],peers:[],messages:[],locations:[],calls:[],threads:[],recent:[],meetup:null});
   });
   await page.goto(base);
   await page.getByRole('button',{name:'Vınvın sürüş asistanı',exact:true}).click();
   const rid=page.getByRole('dialog',{name:'Vınvın',exact:true});
   const input=rid.getByRole('textbox',{name:'Vınvın’a sor'});
   const log=rid.getByRole('log');
   const send=rid.getByRole('button',{name:'Sor',exact:true});
   await input.waitFor();
   assert.equal(await rid.getByRole('navigation').count(),0);
   assert.equal(await rid.getByRole('textbox').count(),1);
   assert.equal(await rid.getByRole('button',{name:/Vikipedi|serbest soru/}).count(),0);
   await rid.getByText(/soru Google Gemini’ye iletilir/).waitFor();
   assert.deepEqual(requests,[]);
   const initialOutbound=outbound.length;
   const prompt='Rizeye gidilir mi şimdi hava yol durumu ver';
   await input.fill(prompt);
   await send.click();
   await log.getByText(/Gemini deneme yanıtı/).waitFor({timeout:6000});
   assert.deepEqual(requests,[{prompt,consent:true}]);
   await input.fill('Trabzon’dan çıkacağım');
   await send.click();
   await log.getByText('Trabzon’dan çıkacağım',{exact:true}).waitFor();
   assert.deepEqual(requests[1],{prompt:'Trabzon → Rize',consent:true});
   fail=true;
   await input.fill('Bana bir tarif ver');
   await send.click();
   await rid.getByText(/Gemini yanıt veremedi/).waitFor({timeout:6000});
   assert.equal(await input.inputValue(),'Bana bir tarif ver');
   assert.equal(await log.getByText('Vınvın',{exact:true}).count(),2);
   await send.click();
   await rid.getByText(/Gemini yanıt veremedi/).waitFor({timeout:6000});
   assert.equal(await log.getByText('Bana bir tarif ver',{exact:true}).count(),0);
   assert.equal(await input.inputValue(),'Bana bir tarif ver');
   assert.deepEqual(unexpected,[]);
   assert(!outbound.slice(initialOutbound).some(([host,type])=>['fetch','xhr'].includes(type)&&/open-meteo|wikipedia|generativelanguage|trt/i.test(host)),JSON.stringify(outbound));
   assert(await rid.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   await input.fill('Kokpiti aç');
   await send.click();
   await rid.waitFor({state:'hidden'});
   assert.equal(requests.length,4);
   console.log('PASS Gemini-only full PWA flow '+width+'px');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
