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
   window.__gps=0;window.__heard=[];window.__testTranscript='Kokpiti aç';
   Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(){window.__gps++;},watchPosition(){window.__gps++;}}});
   const api=recognitionSupported?class {start(){window.__heard.push(this.lang);setTimeout(()=>this.onresult?.({results:[[{transcript:window.__testTranscript}]]}),15);}abort(){}}:undefined;
   Object.defineProperty(window,'SpeechRecognition',{value:api,configurable:true});
   Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});
  },width===390);
  const posts=[];
  await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  await p.route('https://riders.example.invalid/v1/**',r=>{
   const request=r.request(),path=new URL(request.url()).pathname;
   const reply=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
   if(request.method()==='OPTIONS')return reply(null,204);
   if(request.method()==='POST'&&(/\/messages$/.test(path)||/\/calls$/.test(path))){
    const body=request.postDataJSON();posts.push([path,body]);return reply({message:{id:'message1',senderId:'rider1',text:body.text,createdAt:new Date().toISOString()}},201);
   }
   if(path==='/v1/peers')return reply({peers:[{id:'rider2',name:'Veli'}]});
   if(path==='/v1/ride-groups')return reply({groups:[{id:'test-group',name:'Deneme korteji',owner:false,memberCount:2}],invites:[],archived:[]});
   return reply({roster:[],members:[],peers:[],messages:[],locations:[],calls:[],threads:[],recent:[],meetup:null});
  });
  await p.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
  await p.goto(base);
  const rid=p.getByRole('dialog',{name:'Rid',exact:true});
  const command=async text=>{
   await rid.getByRole('textbox',{name:'Rid’e sor'}).fill(text);
   await rid.getByRole('button',{name:'Sor',exact:true}).click();
  };
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Rid sürüş asistanı'}).click();
  if(width===390)await rid.getByRole('button',{name:'Türkçe konuş'}).click();
  else{
   await rid.getByText(/Bu tarayıcı ses tanımayı desteklemiyor/).waitFor();
   await command('Kokpiti aç');
  }
  await p.getByRole('button',{name:'Kokpit',exact:true}).and(p.locator('[aria-current="page"]')).waitFor();
  await p.getByRole('button',{name:'Rid sürüş asistanı'}).click();
  await command('Veli için mesaj yaz: Yola çıktım');
  const dm=p.getByRole('textbox',{name:'Mesaj',exact:true});
  await dm.waitFor();
  assert.equal(await dm.inputValue(),'Yola çıktım');
  assert.deepEqual(posts,[]);
  await p.getByRole('button',{name:'Rid sürüş asistanı'}).click();
  await command('Kortejleri aç');
  await rid.getByText(/taslağı tamamla/).waitFor();
  await rid.getByRole('button',{name:'Rid’i kapat'}).click();
  await dm.clear();
  await p.getByRole('button',{name:'Rid sürüş asistanı'}).click();
  await command('Kortejleri aç');
  const box=p.getByRole('dialog',{name:'Kortejler'});
  await box.getByRole('button',{name:/Deneme korteji/}).click();
  const group=p.getByRole('dialog',{name:'Deneme korteji'});
  const disclosure=group.getByRole('button',{name:'Rid · Sesli komut',exact:true});
  await disclosure.click();
  const input=group.getByRole('textbox',{name:'Kortej mesajı'});
  await command('Haritayı aç');
  const map=group.getByRole('button',{name:'Kortej haritası',exact:true});
  await map.and(group.locator('[aria-expanded=true]')).waitFor();
  await disclosure.click();
  await command('Yol kapalı değil');
  await rid.waitFor();
  assert.equal(await input.inputValue(),'');
  assert.deepEqual(posts,[]);
  await rid.getByRole('button',{name:'Rid’i kapat'}).click();
  await disclosure.click();
  if(width===390){
   await p.evaluate(()=>window.__testTranscript='Yol kapalı');
   await rid.getByRole('button',{name:'Türkçe konuş'}).click();
  }else await command('Yol kapalı');
  await p.waitForFunction(()=>/kapal/i.test(document.querySelector('[aria-label="Kortej mesajı"]').value));
  assert.deepEqual(posts,[]);
  assert.equal(await p.evaluate(()=>window.__gps),0);
  assert.deepEqual(await p.evaluate(()=>window.__heard),width===390?['tr-TR','tr-TR']:[]);
  const draft=await input.inputValue();
  assert.match(draft,/^⛔/);
  await group.getByRole('button',{name:'Kortej mesajını gönder'}).click();
  await group.getByRole('log',{name:'Kortej mesajları'}).getByText(draft,{exact:true}).waitFor();
  assert.deepEqual(posts,[['/v1/ride-groups/test-group/messages',{text:draft,replyTo:null}]]);
  await group.getByRole('button',{name:'Rid sürüş asistanı'}).click();
  await command('Arama geçmişini aç');
  const history=p.getByRole('dialog',{name:'Arama geçmişi'});
  await history.getByRole('button',{name:'Rid sürüş asistanı'}).click();
  await command("Veli'yi ara");
  await p.getByRole('heading',{name:'Veli',exact:true}).waitFor();
  await p.getByText(/Arama düğmesine sen dokunursun/).waitFor();
  assert.equal(posts.length,1);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS Kortej commands',width);
  await p.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
