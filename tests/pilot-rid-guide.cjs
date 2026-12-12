const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3917';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const width of [320,390]){
  const p=await browser.newPage({viewport:{width,height:808},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(8000);
  await p.addInitScript(()=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'synthetic',user:{id:'rider1',name:'Test Sürücü'}}}));
   window.__gps=0;
   Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(){window.__gps++;},watchPosition(){window.__gps++;}}});
  });
  const thirdParty=[],apiCalls=[];
  await p.route('**/*',r=>{
   const addr=new URL(r.request().url());
   if(addr.origin===new URL(base).origin)return r.continue();
   thirdParty.push(addr.hostname);return r.abort();
  });
  await p.route('https://riders.example.invalid/v1/**',r=>{
   const request=r.request(),addr=new URL(request.url()),path=addr.pathname;
   const reply=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
   if(request.method()==='OPTIONS')return reply(null,204);
   if(path==='/v1/rid/news'){
    const section=addr.searchParams.get('section');apiCalls.push(['news',section]);
    if(section==='ekonomi')return reply({},503);
    return reply({headlines:[{title:'Deneme güncel başlığı',url:'https://www.trthaber.com/haber/deneme.html',publishedAt:'2026-12-13T09:40:00.000Z',source:'TRT Haber'},{title:'Güvensiz sonuç',url:'javascript:alert(1)',source:'Sahte'}]});
   }
   if(path==='/v1/rid/reference'){
    const body=request.postDataJSON();
    apiCalls.push(['reference',body.query??body.q??body.text??'']);
    return reply({articles:[{title:'Pîrî Reis',url:'https://tr.wikipedia.org/?curid=12345',excerpt:'Pîrî Reis bir Osmanlı denizcisi ve haritacısıdır.'},{title:'Güvensiz kaynak',url:'https://unknown.test/no',excerpt:'Reddedilmeli'}]});
   }
   return reply({roster:[],members:[],peers:[],messages:[],locations:[],calls:[],threads:[],recent:[],meetup:null});
  });
  await p.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
  await p.goto(base);
  await p.getByRole('button',{name:'Rid sürüş asistanı',exact:true}).click();
  const rid=p.getByRole('dialog',{name:'Rid',exact:true});
  const nav=rid.getByRole('navigation',{name:'Rid konuları'});
  const log=rid.getByRole('log',{name:'Rid konuşması'});
  const input=rid.getByRole('textbox',{name:'Rid’e sor'});
  const ask=async command=>{await input.fill(command);await rid.getByRole('button',{name:'Sor',exact:true}).click();};
  await nav.getByRole('button',{name:'Haber',exact:true}).waitFor();
  await ask('Trabzon gezilecek yerler');
  await log.getByRole('link',{name:'Sümela Manastırı · Google Maps'}).waitFor();
  const map=log.getByRole('link',{name:'Sümela Manastırı · Google Maps'});
  assert.equal(new URL(await map.getAttribute('href')).searchParams.get('query'),'Sümela Manastırı Maçka Trabzon');
  assert.deepEqual(apiCalls,[]);
  await ask('Motosiklette kırmızı yağ basıncı uyarısı');
  await log.getByText(/güvenli yerde durup motoru kapat/).waitFor();
  await log.getByRole('link',{name:'Honda · Motosiklet ikaz göstergeleri'}).waitFor();
  await ask('TRT türkü arşivi');
  await log.getByRole('link',{name:'TRT Dinle · Arşivden Türk Halk Müziği'}).waitFor();
  await nav.getByRole('button',{name:'Yemek',exact:true}).click();
  assert.equal(await nav.getByRole('button',{name:'Yemek',exact:true}).getAttribute('aria-pressed'),'true');
  await rid.getByRole('button',{name:'Kuymak tarifi',exact:true}).click();
  assert.equal(await input.inputValue(),'Kuymak tarifi');
  await rid.getByRole('button',{name:'Sor',exact:true}).click();
  await log.getByRole('link',{name:'Kültür Portalı · Kuymak (Gümüşhane)'}).waitFor();
  await nav.getByRole('button',{name:'Tümü',exact:true}).click();
  await ask('Bugünün spor haberleri');
  await log.getByRole('link',{name:/Deneme güncel başlığı/}).waitFor();
  await log.getByText(/13 Aralık 2026.*12:40 TSİ/).waitFor();
  assert.equal(await log.getByText('Güvensiz sonuç',{exact:true}).count(),0);
  await ask('Ekonomi');
  await log.getByRole('link',{name:'TRT Haber · Güncel haberler'}).waitFor();
  await ask('Pîrî Reis kimdir? test@example.com');
  const search=log.getByRole('button',{name:'Vikipedi’de kaynaklı ara'});
  await search.waitFor();
  assert.deepEqual(apiCalls,[['news','spor'],['news','ekonomi']]);
  await search.click();
  await log.getByRole('link',{name:'Pîrî Reis · Türkçe Vikipedi'}).waitFor();
  assert.equal(await log.getByText('Güvensiz kaynak',{exact:true}).count(),0);
  await log.getByRole('link',{name:'Vikipedi metin lisansı · CC BY-SA 4.0'}).waitFor();
  assert.match(apiCalls[2][1],/Pîrî Reis/);
  assert.equal(apiCalls[2][1].includes('example.com'),false);
  assert.equal(await p.evaluate(()=>window.__gps),0);
  assert(!thirdParty.some(host=>/wikipedia|maps|youtube|trt/i.test(host)),JSON.stringify(thirdParty));
  assert(await rid.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  console.log('PASS Rid broader guidance',width);
  await p.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
