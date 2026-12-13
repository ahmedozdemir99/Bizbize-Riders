const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3936',api='https://riders.example.invalid';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:390,height:840},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(8000);
  await p.addInitScript(api=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'fixture',user:{id:'fixture-me',name:'Ada'}}}));
   window.CapacitorCustomPlatform={name:'android'};
   window.recognitionQueue=[
    {transcript:'“Van van!”',alternatives:['Vın Vın']},
    {transcript:"Van’da hava nasıl?",alternatives:["Vın, hava nasıl?"]},
    {transcript:'Van, Rize’de hava nasıl?',alternatives:['Vın, Rize’de hava nasıl?']},
   ];
   window.spoken=[];window.listenCount=0;
   window.Capacitor={PluginHeaders:[{name:'RidersAndroid',methods:[
    ...['listenVinvin','speakVinvin','stopVinvinSpeech','pending','removeListener','callerNames'].map(name=>({name,rtype:'promise'})),
    {name:'addListener',rtype:'callback'}]}],
    nativePromise:async (_p,m,args)=>{
      if(m==='listenVinvin'){window.listenCount++;return window.recognitionQueue.shift()||{transcript:''};}
      if(m==='speakVinvin')window.spoken.push(args.text);
      return {};
    },nativeCallback:()=> 'fixture'};
  },api);
  const questions=[];
  await p.route('**/*',r=>{
   const q=r.request(),url=new URL(q.url()),m=q.method();
   if(url.origin===new URL(base).origin)return r.continue();
   if(url.origin!==api)return r.abort();
   const send=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'},...(status===204?{}:{json})});
   if(m==='OPTIONS')return send(null,204);
   if(url.pathname==='/v1/rid/gemini'){
    if(m==='POST'){questions.push(q.postDataJSON().prompt);return send({answer:'Rize için örnek yanıt.'});}
    return send({enabled:true});
   }
   return send({peers:[],messages:[],locations:[],calls:[],threads:[],recent:[],members:[]});
  });
  await p.goto(base);
  await p.getByRole('button',{name:'Vınvın sürüş asistanı',exact:true}).first().click();
  const dlg=p.getByRole('dialog',{name:'Vınvın',exact:true}),mic=dlg.getByRole('button',{name:'Türkçe konuş'});
  assert.equal(await p.evaluate(()=>window.listenCount),0);
  await mic.click();
  await dlg.getByText('Buradayım. Ne sormak istersin?',{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>window.spoken),['Buradayım. Ne sormak istersin?']);
  assert.deepEqual(questions,[]);
  await mic.click();
  const input=dlg.getByRole('textbox',{name:'Vınvın’a sor'});
  await p.waitForFunction(()=>document.querySelector('dialog [aria-label="Vınvın’a sor"]')?.value==='Van’da hava nasıl?');
  assert.deepEqual(questions,[]);
  await mic.click();
  await dlg.getByText('Rize için örnek yanıt.',{exact:true}).waitFor();
  assert.deepEqual(questions,['Rize’de hava nasıl?']);
  assert.equal(await input.inputValue(),'');
  await mic.click();
  await dlg.getByText(/Ses anlaşılmadı/).waitFor();
  console.log('PASS: Android-like bridge; no auto mic; distorted solo wake greeted; Van city stayed; corroborated prefix used; no match hint.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
