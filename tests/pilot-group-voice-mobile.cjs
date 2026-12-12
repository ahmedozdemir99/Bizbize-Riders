const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3906';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const width of [320,390]){
  const p=await browser.newPage({viewport:{width,height:804},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(8000);
  await p.addInitScript(recognitionSupported=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'synthetic',user:{id:'rider1',name:'Test Sürücü'}}}));
   window.__gps=0;window.__heard=[];
   Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(){window.__gps++;},watchPosition(){window.__gps++;}}});
   const api=recognitionSupported?class {start(){window.__heard.push(this.lang);setTimeout(()=>this.onresult?.({results:[[{transcript:'Yol kapalı'}]]}),15);}abort(){}}:undefined;
   Object.defineProperty(window,'SpeechRecognition',{value:api,configurable:true});
   Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});
  },width===390);
  const posts=[];
  await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  await p.route('https://riders.example.invalid/v1/**',r=>{
   const request=r.request(),path=new URL(request.url()).pathname;
   const reply=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
   if(request.method()==='OPTIONS')return reply(null,204);
   if(request.method()==='POST'){
    const body=request.postDataJSON();posts.push([path,body]);return reply({message:{id:'message1',senderId:'rider1',text:body.text,createdAt:new Date().toISOString()}},201);
   }
   if(path==='/v1/ride-groups')return reply({groups:[{id:'test-group',name:'Deneme korteji',owner:false,memberCount:2}],invites:[],archived:[]});
   return reply({roster:[],members:[],peers:[],messages:[],locations:[],calls:[],threads:[],recent:[],meetup:null});
  });
  await p.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
  await p.goto(base);
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  const box=p.getByRole('dialog');
  await box.getByRole('button',{name:/Deneme korteji/}).click();
  const disclosure=box.getByText('Sesli komut',{exact:true});
  await disclosure.click();
  const command=box.getByRole('textbox',{name:'Kortej komutu'});
  const input=box.getByRole('textbox',{name:'Kortej mesajı'});
  await command.fill('Haritayı aç');
  await box.getByRole('button',{name:'Uygula',exact:true}).click();
  const map=box.getByRole('button',{name:'Kortej haritası',exact:true});
  await box.getByRole('region',{name:'Kortej haritası bölümü'}).waitFor();
  await map.and(box.locator('[aria-expanded=true]')).waitFor();
  await map.click();
  await disclosure.click();
  await command.fill('Yol kapalı değil');
  await box.getByRole('button',{name:'Uygula',exact:true}).click();
  await box.getByText(/Komut anlaşılmadı/).waitFor();
  assert.equal(await input.inputValue(),'');
  assert.deepEqual(posts,[]);
  if(width===390){
   await box.getByRole('button',{name:'Türkçe komut söyle'}).click();
  }else{
   await box.getByText(/Bu tarayıcı ses tanımayı desteklemiyor/).waitFor();
   await command.fill('Yol kapalı');
   await box.getByRole('button',{name:'Uygula',exact:true}).click();
  }
  await p.waitForFunction(()=>/kapal/i.test(document.querySelector('[aria-label="Kortej mesajı"]').value));
  assert.deepEqual(posts,[]);
  assert.equal(await p.evaluate(()=>window.__gps),0);
  assert.deepEqual(await p.evaluate(()=>window.__heard),width===390?['tr-TR']:[]);
  const draft=await input.inputValue();
  await box.getByRole('button',{name:'Kortej mesajını gönder'}).click();
  await box.getByRole('log',{name:'Kortej mesajları'}).getByText(draft,{exact:true}).waitFor();
  assert.deepEqual(posts,[['/v1/ride-groups/test-group/messages',{text:draft,replyTo:null}]]);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS Kortej commands',width);
  await p.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
