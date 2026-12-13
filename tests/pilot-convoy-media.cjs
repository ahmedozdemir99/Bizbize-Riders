const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const app=process.env.PILOT_TEST_URL||'http://127.0.0.1:3955';
const fake='https://riders.example.invalid';
const voiceMarker='[Riders kortej sesli mesajı]';
const fileMarker='[Riders kortej özel eki]';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,permissions:['microphone']});
  await page.addInitScript(config=>localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:config,session:{token:'browser-fixture-only',user:{id:'owner',name:'Ada'}}})),fake);
  const rows=[],posts=[],chunks=[];
  let voice,media;
  await page.route(fake+'/v1/**',route=>{
   const req=route.request(),method=req.method(),path=new URL(req.url()).pathname;
   const send=(data,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'},...(status===204?{}:{json:data})});
   const message=(id,text)=>{const row={id,senderId:'owner',senderName:'Ada',text,createdAt:new Date().toISOString(),replyTo:null};rows.push(row);return send({message:row},201);};
   if(method==='OPTIONS')return send(null,204);
   if(path==='/v1/ride-groups')return send({groups:[{id:'group',name:'Test Korteji',owner:true,memberCount:2}],archived:[],invites:[]});
   if(path==='/v1/ride-groups/group/messages')return send({messages:rows});
   if(path==='/v1/ride-groups/group/voice-messages'&&method==='POST'){
    voice=req.postDataJSON();posts.push('voice');return message(voice.id,voiceMarker);
   }
   if(voice&&path.endsWith('/voice-messages/'+voice.id))return send(voice);
   if(path==='/v1/ride-groups/group/media'&&method==='POST'){
    media=req.postDataJSON();posts.push('file-reserve');return send({ok:true});
   }
   if(media&&path.endsWith('/media/'+media.id))return send({label:media.name,mime:media.mime,bytes:media.bytes});
   if(media&&path.endsWith('/media/'+media.id+'/finish')){posts.push('file-finish');return message(media.id,fileMarker);}
   if(media&&path.includes('/media/'+media.id+'/')){
    const index=Number(path.split('/').at(-1));
    if(method==='POST'){chunks[index]=req.postDataJSON().base64;return send({ok:true});}
    return send({base64:chunks[index]});
   }
   return send({roster:[],members:[],peers:[],messages:[],calls:[],threads:[],recent:[],meetup:null,count:0});
  });
  await page.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
  await page.goto(app);
  await page.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:/Test Korteji/}).click();
  await dialog.getByRole('button',{name:'Sesli mesaj kaydet'}).click();
  await dialog.getByRole('button',{name:'Kaydı durdur'}).waitFor();
  await page.waitForTimeout(750); // Record a short synthetic microphone sample.
  await dialog.getByRole('button',{name:'Kaydı durdur'}).click();
  await dialog.getByLabel('Sesli mesajı önizle').waitFor();
  assert.deepEqual(posts,[]);
  await dialog.getByRole('button',{name:'Sesi gönder'}).click();
  await dialog.getByRole('button',{name:'Sesli mesajı aç'}).click();
  await dialog.getByLabel('Kortej sesli mesajını dinle').waitFor();
  assert(voice.durationMs>=500&&voice.base64.length>20);

  const bytes=Buffer.alloc(1_000_050,65);
  bytes.write('%PDF-');
  await dialog.locator('[aria-label="Korteje dosya ekle"] input[type=file]').setInputFiles({name:'Kılavuz.pdf',mimeType:'application/pdf',buffer:bytes});
  await dialog.getByText('Kılavuz.pdf',{exact:true}).waitFor();
  assert.deepEqual(posts,['voice']);
  await dialog.getByRole('button',{name:'Dosyayı gönder'}).click();
  const log=dialog.getByRole('log',{name:'Kortej mesajları'});
  await log.getByRole('button',{name:'Dosyayı aç'}).click();
  await log.getByRole('link',{name:'İndir'}).waitFor();
  assert.equal(await log.getByRole('link',{name:'İndir'}).getAttribute('download'),'Kılavuz.pdf');
  assert.deepEqual(posts,['voice','file-reserve','file-finish']);
  assert.equal(chunks.length,2);
  assert(Buffer.concat(chunks.map(part=>Buffer.from(part,'base64'))).equals(bytes));
  assert(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
  console.log('PASS: mobile compose records synthetic mic, previews before send, plays private clip, stages file only after send, downloads two chunks intact.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
