const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');

const base=process.env.PILOT_TEST_URL || 'http://127.0.0.1:3000';
const real=process.env.PILOT_WORKER_TEST==='1';
const invite='pilot-test-code-ONLY-gravel-wind';
const routePattern='https://riders.example.invalid/v1/**';
const people=new Map(), messages=[], calls=[], signals=new Map();

async function serve(route) {
 const request=route.request(),url=new URL(request.url()),method=request.method(),origin=new URL(base).origin;
 const reply=(status,body)=>route.fulfill({status,headers:{'access-control-allow-origin':origin,'access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','access-control-allow-headers':'authorization,content-type'},...(body?{json:body}:{})});
 if(method==='OPTIONS')return reply(204);
 const body=request.postDataJSON()||{};
 const user=people.get((request.headers().authorization||'').slice(7));
 const path=url.pathname.replace(/^\/v1/,'');
 if(path==='/session'&&method==='POST'){
  if(body.accessCode!==invite)return reply(403,{error:'access_denied'});
  const token=randomUUID(),rider={id:randomUUID(),name:body.name};people.set(token,rider);return reply(201,{token,user:rider});
 }
 if(!user)return reply(401,{error:'invalid_session'});
 if(path==='/inbox')return reply(200,{threads:[]});
 if(path==='/session'&&method==='DELETE'){people.delete(request.headers().authorization.slice(7));return reply(200,{ok:true});}
 if(path==='/peers')return reply(200,{peers:[...people.values()].filter(p=>p.id!==user.id)});
 if(path==='/messages'&&method==='POST'){
  const message={id:randomUUID(),senderId:user.id,recipientId:body.peerId,text:body.text,createdAt:new Date().toISOString()};messages.push(message);return reply(201,{message});
 }
 if(path==='/messages'){
  const pair=[user.id,url.searchParams.get('peerId')];return reply(200,{messages:messages.filter(x=>pair.includes(x.senderId)&&pair.includes(x.recipientId))});
 }
 if(path==='/calls'&&method==='POST'){
  const call={id:'call_'+randomUUID(),callerId:user.id,calleeId:body.peerId,kind:body.kind,status:'ringing',offer:body.offer,createdAt:new Date().toISOString()};
  calls.push(call);signals.set(call.id,[]);return reply(201,{call});
 }
 if(path==='/calls')return reply(200,{calls:calls.filter(x=>[x.callerId,x.calleeId].includes(user.id))});
 const call=calls.find(x=>path==='/calls/'+x.id||path==='/calls/'+x.id+'/signals');
 if(call&&[call.callerId,call.calleeId].includes(user.id)){
  if(path.endsWith('/signals')){
   if(method==='POST')signals.get(call.id).push({id:randomUUID(),senderId:user.id,candidate:body.candidate});
   return reply(200,{signals:signals.get(call.id)});
  }
  if(method==='PATCH'){call.status=body.status;call.answer=body.answer||call.answer;return reply(200,{call});}
 }
 return reply(404,{error:'not_found'});
}

async function launchWorkerFixture(){
 const {PGlite}=await import('@electric-sql/pglite');
 const {createApp}=await import('../worker/src/http.ts');
 const {createNotifier}=await import('../worker/src/push.ts');
 const {mintInvite}=await import('../worker/src/invites.ts');
 const fs=require('node:fs');
 const file=require('node:path').resolve(__dirname,'../worker/schema.sql');
 const db=new PGlite();
 await db.exec(fs.readFileSync(file,'utf8'));
 await db.exec(fs.readFileSync(require('node:path').resolve(__dirname,'../worker/migrations/001_invites.sql'),'utf8'));
 await db.exec(fs.readFileSync(require('node:path').resolve(__dirname,'../worker/migrations/002_private_groups.sql'),'utf8'));
 for(const migration of ['003_group_management.sql','004_direct_attachments.sql','005_ride_meetups.sql','006_direct_chat_extras.sql','007_personal_call_history.sql','008_live_location.sql','009_direct_chat_clear.sql','010_command_upcoming.sql','011_direct_message_hide.sql','012_group_message_tools.sql'])
  await db.exec(fs.readFileSync(require('node:path').resolve(__dirname,'../worker/migrations',migration),'utf8'));
 const invites=await Promise.all([0,1].map(()=>mintInvite(invite,Date.now()+600000)));
 const database={query:async (sql,values=[]) => (await db.query(sql,values)).rows};
 const fakeProvider={status:{androidReady:true,publicKey:'test-key'},send:async()=>201};
 const handler=createApp(database,{inviteSigningKey:invite,origins:[new URL(base).origin]},createNotifier(database,fakeProvider));
 const pendingTasks=[];
 const ctx={waitUntil(task){pendingTasks.push(task);}};
 const handle=async route=>{
  const request=route.request();
  const response=await handler(new Request(request.url(),{method:request.method(),headers:request.headers(),...(request.postData()?{body:request.postData()}:{})}),ctx);
  return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:response.status===204?undefined:await response.text()});
 };
 return {handle, invites, call:async()=> (await database.query('select status,offer,answer from riders.calls order by created_at'))[0],
  close:async()=>{await Promise.allSettled(pendingTasks);await db.close();}};
}

(async()=>{
 const worker=real?await launchWorkerFixture():null;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,
  args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{
  const contexts=await Promise.all([390,430].map(width=>browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true})));
  await contexts[0].grantPermissions(['geolocation']);await contexts[0].setGeolocation({latitude:41.01234,longitude:39.76543});
  const pages=await Promise.all(contexts.map(async context=>{await context.route(routePattern,worker?.handle||serve);return context.newPage();}));
  const errors=[];for(const page of pages)page.on('pageerror',error=>errors.push(error.message));
  const [a,b]=pages;
  await Promise.all(pages.map((p,i)=>p.goto(base).then(async()=>{
   await p.getByLabel('Adın').fill(i?'Deniz':'Ahmet');
   await p.getByLabel('Davet kodu').fill(worker?.invites[i]??invite);
   await p.getByRole('button',{name:'Katıl'}).click();
  })));
  const garage=a.getByRole('region',{name:'Riders garajı'});
  await garage.getByRole('heading',{name:'Yol bizim.'}).waitFor();
  await garage.getByRole('button',{name:'Kortejler'}).waitFor();
  await a.getByRole('button',{name:'Rid sürüş asistanı'}).click();
  await a.getByRole('dialog',{name:'Rid',exact:true}).waitFor();
  await a.keyboard.press('Escape');
  await a.getByRole('dialog',{name:'Rid',exact:true}).waitFor({state:'hidden'});
  if(process.env.RIDERS_GARAGE_PREVIEW)await a.screenshot({path:process.env.RIDERS_GARAGE_PREVIEW,fullPage:true});
  await Promise.all([a,b].map(p=>p.getByRole('button',{name:'Yeni sohbet',exact:true}).click()));
  await a.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true}).click();
  await b.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Ahmet',exact:true}).click();
  await a.getByRole('textbox',{name:'Mesaj'}).fill('Selam Riders!');
  await a.getByRole('button',{name:'Gönder'}).click();
  await b.getByText('Selam Riders!',{exact:true}).waitFor();
  await b.getByRole('textbox',{name:'Mesaj'}).fill('Aldım.');
  await b.getByRole('button',{name:'Gönder'}).click();
  await a.getByText('Aldım.',{exact:true}).waitFor();
  if(worker){
   const first=a.locator('article').filter({has:a.locator('p.whitespace-pre-wrap').filter({hasText:/^Selam Riders!$/})});
   await first.getByLabel('Mesaj seçenekleri').click();
   await first.getByRole('button',{name:'Mesajı yanıtla'}).click();
   await a.getByRole('textbox',{name:'Mesaj'}).fill('Alıntı denemesi');
   await a.getByRole('button',{name:'Gönder',exact:true}).click();
   await b.locator('article').filter({hasText:'Alıntı denemesi'}).locator('blockquote').getByText('Selam Riders!',{exact:true}).waitFor();
   await first.getByLabel('Mesaj seçenekleri').click();
   a.once('dialog',d=>d.accept());
   await first.getByRole('button',{name:'Mesajı sil',exact:true}).click();
   await first.waitFor({state:'hidden'});
   await b.getByText('Selam Riders!',{exact:true}).first().waitFor();
  }

  await a.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
  const share=a.getByRole('dialog',{name:'Paylaşım seçenekleri',exact:true});
  assert.equal(await share.getByRole('button',{name:'Emoji ve GIF',exact:true}).count(),0);
  await share.getByRole('button',{name:'Hazır mesaj',exact:true}).click();
  await a.getByRole('button',{name:'Biraz gecikeceğim',exact:true}).click();
  assert.equal(await a.getByRole('textbox',{name:'Mesaj'}).inputValue(),'⏳ Biraz gecikeceğim.');
  await a.getByRole('textbox',{name:'Mesaj'}).fill('');
  await a.getByRole('button',{name:'Emoji ve GIF',exact:true}).click();
  await a.getByRole('tab',{name:'Riders GIF',exact:true}).click();
  await a.getByRole('button',{name:/GIF’ini seç/}).first().click();
  assert.equal(await b.getByAltText(/ · Riders GIF$/).count(),0,'picking a GIF must not send it');
  await a.getByRole('button',{name:'GIF gönder',exact:true}).click();
  await b.getByAltText(/ · Riders GIF$/).waitFor();
  await a.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
  await a.getByRole('button',{name:'Konum',exact:true}).click();
  await a.getByText(/Canlı takip açılmaz/).waitFor();
  await a.getByRole('button',{name:'Konumu gönder'}).click();
  const locationLink=b.getByRole('link',{name:'Google Maps’te aç',exact:true}).first();
  await locationLink.waitFor();
  const locationUrl=new URL(await locationLink.getAttribute('href'));
  assert.equal(locationUrl.hostname,'www.google.com');
  assert.equal(locationUrl.searchParams.get('center'),'41.01234,39.76543');
  if(worker){
   await a.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
   await a.getByRole('button',{name:'Canlı konum',exact:true}).click();
   await a.getByRole('radio',{name:'1 saat',exact:true}).check();
   await a.getByRole('button',{name:'1 saat paylaş',exact:true}).click();
   const liveAside=b.getByRole('complementary',{name:'Paylaşılan canlı konum'});
   await liveAside.getByRole('link',{name:'Google Maps’te aç'}).waitFor();
   await a.getByRole('button',{name:'Paylaşımı durdur',exact:true}).click();
   await liveAside.waitFor({state:'hidden'});
  }

  if(worker){
   await a.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
   const chooseFile=a.waitForEvent('filechooser');
   await a.getByRole('button',{name:'Belge',exact:true}).click();
   await (await chooseFile).setFiles({name:'rota.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.0 test ride route')});
   await a.getByRole('button',{name:'Dosyayı gönder',exact:true}).click();
   await b.getByRole('button',{name:'rota.pdf',exact:true}).click();
   const fileLink=b.getByRole('link',{name:'İndir',exact:true});
   await fileLink.waitFor();
   assert.equal(await fileLink.getAttribute('download'),'rota.pdf');
   // A small valid PNG is displayed directly in the receiving chat.
   await a.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
   const choosePhoto=a.waitForEvent('filechooser');
   await a.getByRole('button',{name:'Galeri',exact:true}).click();
   await (await choosePhoto).setFiles({name:'test-riders.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sZ1QAAAAASUVORK5CYII=','base64')});
   await a.getByRole('button',{name:'Dosyayı gönder',exact:true}).click();
   await b.getByRole('img',{name:'test-riders.png',exact:true}).waitFor();
   await a.getByRole('button',{name:'Ses kaydet',exact:true}).click();
   await a.getByText('1 / 30 sn',{exact:true}).waitFor();
   await a.getByRole('button',{name:'Kaydı bitir',exact:true}).click();
   await a.getByRole('button',{name:'Ses kaydını gönder',exact:true}).click();
   await b.locator('audio[aria-label="Ses kaydı"]').waitFor();


  }


  await a.getByRole('button',{name:'Sesli ara'}).click();
  const accepted=b.waitForResponse(response=>response.request().method()==='PATCH' && response.url().includes('/v1/calls/') && response.ok());
  const incoming = b.getByRole('dialog',{name:'Ahmet'});
  await incoming.waitFor();
  await incoming.getByText('Gelen sesli arama').waitFor();
  const fit = await incoming.evaluate(dialog => {
   const rect = dialog.getBoundingClientRect();
   const buttons = [...dialog.querySelectorAll('button')].map(button => button.getBoundingClientRect());
   return Math.abs(rect.left) < 2 && Math.abs(rect.top) < 2 && Math.abs(rect.width - innerWidth) < 2 &&
    Math.abs(rect.height - innerHeight) < 2 && buttons.length === 2 && buttons.every(r => r.height >= 64 && r.bottom <= innerHeight + 2);
  });
  assert.equal(fit,true,'Incoming call overlay must cover the viewport with large visible targets.');
  await incoming.getByRole('button',{name:'Cevapla'}).click();
  await incoming.waitFor({state:'hidden'});
  await accepted;
  // Actual browser offer/answer and permission flow. This host isolates local UDP/mDNS,
  // so transport connectivity and media are intentionally not asserted in this test.
  await b.getByRole('button',{name:'Aramayı kapat'}).waitFor();
  await b.getByRole('button',{name:'Mikrofonu kapat'}).click();
  assert.equal(await b.getByRole('button',{name:'Mikrofonu aç'}).getAttribute('aria-pressed'),'true');
  assert.equal(await b.getByLabel('Kameran').evaluate(el=>el.srcObject.getAudioTracks()[0].enabled),false);
  await b.getByRole('button',{name:'Mikrofonu aç'}).click();
  assert.equal(await b.getByLabel('Kameran').evaluate(el=>el.srcObject.getAudioTracks()[0].enabled),true);
  const connected=worker?await worker.call():calls[0];
  assert.equal(connected.status,'connected');
  assert(connected.offer.sdp&&connected.answer.sdp);
  await b.getByRole('button',{name:'Aramayı kapat'}).click();
  await a.getByText('Arama sona erdi.').waitFor();
  await a.getByRole('button',{name:'Görüntülü ara'}).click();
  await incoming.getByText('Gelen görüntülü arama').waitFor();
  await incoming.getByRole('button',{name:'Reddet'}).click();
  await incoming.waitFor({state:'hidden'});
  await a.getByText('Arama reddedildi.').waitFor();
  if(worker){
   await a.getByLabel('Sohbet menüsü').click();
   await a.getByRole('button',{name:'Arama geçmişi'}).click();
   const hist=a.getByRole('dialog',{name:'Arama geçmişi'});
   await hist.waitFor();
   await hist.getByText(/Reddedildi/).first().waitFor();
   await a.keyboard.press('Escape');
   await hist.waitFor({state:'hidden'});
  }

  if(worker){
   const menu=a.getByLabel('Sohbet menüsü');
   await menu.click();
   a.once('dialog',d=>d.dismiss());
   await a.getByRole('button',{name:'Sohbeti temizle',exact:true}).click();
   await a.getByText('Aldım.',{exact:true}).waitFor();
   await menu.click();
   a.once('dialog',d=>d.accept());
   await a.getByRole('button',{name:'Sohbeti temizle',exact:true}).click();
   await a.getByText('Sohbet geçmişi yalnızca senin hesabında temizlendi.',{exact:true}).waitFor();
   await a.getByText('Aldım.',{exact:true}).waitFor({state:'hidden'});
   await b.getByText('Aldım.',{exact:true}).waitFor();
   await b.getByRole('textbox',{name:'Mesaj'}).fill('Temizlik sonrası yeni mesaj');
   await b.getByRole('button',{name:'Gönder'}).click();
   await a.getByText('Temizlik sonrası yeni mesaj',{exact:true}).waitFor();
  }

  await a.getByRole('button',{name:'Sürücülere dön'}).click();
  await a.getByRole('navigation',{name:'Son görüşülen sürücüler'}).getByRole('button',{name:'Deniz sohbetini aç',exact:true}).click();
  await a.getByRole('log',{name:'Sohbet mesajları'}).waitFor();
  await a.getByRole('button',{name:'Sürücülere dön'}).click();

  assert.equal(await a.getByText('Sohbet yedeği',{exact:true}).count(),0);
  await a.getByRole('button',{name:'Ayarlar',exact:true}).click();
  await a.getByText('Sohbet yedeği',{exact:true}).waitFor();
  await a.getByRole('button',{name:'Ayarlar',exact:true}).click();
  await a.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await a.getByRole('button',{name:'Kişileri yönet'}).click();
  await a.getByRole('button',{name:'Görünenleri seç'}).click();
  a.once('dialog',x=>x.accept());
  await a.getByRole('button',{name:'Seçilenleri kaldır (1)'}).click();
  await a.getByRole('button',{name:'Gizlenenler (1)'}).click();
  await a.getByRole('button',{name:'Görünenleri geri getir'}).click();
  await a.getByRole('button',{name:'Gizlenenler (1)'}).waitFor({state:'hidden'});
  for(const p of pages)assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);
  console.log('PASS: two mobile browsers, bidirectional private text, actual browser WebRTC SDP offer/answer, hangup and reject, no horizontal overflow ('+(worker?'actual Worker handler + local PostgreSQL':'mocked REST')+').');
 }finally{await browser.close();await worker?.close();}
})().catch(error=>{console.error(error);process.exit(1);});
