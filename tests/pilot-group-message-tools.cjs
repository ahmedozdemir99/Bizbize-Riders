const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3896';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try {
  const rows=[{id:'original',senderId:'owner',senderName:'Ada',text:'Sürüş rotası',createdAt:new Date().toISOString(),replyTo:null}];
  const hidden={owner:new Set(),friend:new Set()};
  const sent=[],hides=[];
  async function newPage(uid,width){
   const page=await browser.newPage({viewport:{width,height:840},isMobile:true,hasTouch:true});
   await page.addInitScript(id=>localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{
     token:'synthetic-'+id,user:{id,name:id==='owner'?'Ada':'Deniz'}
   }})),uid);
   const visible=row=>!hidden[uid].has(row.id);
   const withQuote=row=>({...row,replyTo:rows.find(q=>q.id===row.replyTo&&visible(q))||null});
   await page.route('https://riders.example.invalid/v1/**',route=>{
    const method=route.request().method(),path=new URL(route.request().url()).pathname;
    const response=(data,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET, POST, OPTIONS'},...(status===204?{}:{json:data})});
    if(method==='OPTIONS')return response(null,204);
    if(path==='/v1/ride-groups')return response({groups:[{id:'group',name:'Test Korteji',owner:uid==='owner',memberCount:2}],archived:[],invites:[]});
    if(path.endsWith('/message-hide')){
     const body=route.request().postDataJSON();
     hides.push({uid,body});hidden[uid].add(body.messageId);return response({ok:true});
    }
    if(path.endsWith('/messages')&&path.includes('/ride-groups/')){
     if(method==='POST'){
      const body=route.request().postDataJSON();sent.push({uid,body});
      const row={id:'posted-'+sent.length,senderId:uid,senderName:uid==='owner'?'Ada':'Deniz',text:body.text,createdAt:new Date().toISOString(),replyTo:body.replyTo};
      rows.push(row);
      return response({message:withQuote(row)},201);
     }
     return response({messages:rows.filter(visible).map(withQuote)});
    }
    return response({roster:[],members:[],peers:[],messages:[],calls:[],threads:[],recent:[],meetup:null});
   });
   await page.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
   await page.goto(base);
   await page.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
   const dialog=page.getByRole('dialog');
   await dialog.getByRole('button',{name:/Test Korteji/}).click();
   await dialog.getByText('Sürüş rotası',{exact:true}).waitFor();
   return {page,dialog};
  }
  const a=await newPage('owner',320);
  const b=await newPage('friend',390);
  const composer=b.dialog.getByRole('textbox',{name:'Kortej mesajı'});
  const original=b.dialog.locator('article').filter({hasText:'Sürüş rotası'}).first();
  await original.getByRole('button',{name:'Kortej mesajı seçenekleri'}).click();
  await original.getByRole('button',{name:'Yanıtla',exact:true}).click();
  await b.dialog.getByLabel('Kortej yanıt taslağı').getByText('Sürüş rotası',{exact:true}).waitFor();
  await composer.fill('Rotayı aldım');
  await b.dialog.getByRole('button',{name:'Kortej mesajını gönder',exact:true}).click();
  await b.dialog.locator('article').filter({hasText:'Rotayı aldım'}).locator('blockquote').getByText('Sürüş rotası',{exact:true}).waitFor();
  assert.deepEqual(sent[0],{uid:'friend',body:{text:'Rotayı aldım',replyTo:'original'}});
  await original.getByRole('button',{name:'Kortej mesajı seçenekleri'}).click();
  b.page.once('dialog',prompt=>prompt.dismiss());
  await original.getByRole('button',{name:'Benden sil',exact:true}).click();
  assert.equal(hides.length,0);
  await original.getByRole('button',{name:'Kortej mesajı seçenekleri'}).click();
  b.page.once('dialog',prompt=>prompt.accept());
  await original.getByRole('button',{name:'Benden sil',exact:true}).click();
  await b.dialog.getByText('Sürüş rotası',{exact:true}).first().waitFor({state:'hidden'});
  assert.equal(await b.dialog.getByText('Sürüş rotası',{exact:true}).count(),0);
  assert.deepEqual(hides,[{uid:'friend',body:{messageId:'original'}}]);
  await a.dialog.getByText('Sürüş rotası',{exact:true}).first().waitFor();

  await composer.fill('Taslak');
  await b.dialog.getByText('Emoji / GIF',{exact:true}).click();
  await b.dialog.getByRole('button',{name:'Motosiklet emojisini ekle'}).click();
  assert.equal(await composer.inputValue(),'Taslak🏍️');
  await b.dialog.getByText('Emoji / GIF',{exact:true}).click();
  await b.dialog.getByRole('tab',{name:'Riders GIF'}).click();
  await b.dialog.getByRole('button',{name:'Selam sürücü GIF’ini seç'}).click();
  const preview=b.dialog.getByLabel('Kortej GIF önizlemesi');
  await preview.getByRole('img',{name:'Selam sürücü · Riders GIF'}).waitFor();
  assert.equal(sent.length,1);
  assert.equal(await composer.inputValue(),'Taslak🏍️');
  await b.dialog.getByRole('button',{name:'Kortej GIF’ini gönder'}).click();
  await b.dialog.getByRole('log',{name:'Kortej mesajları'}).getByRole('img',{name:'Selam sürücü · Riders GIF'}).waitFor();
  assert.deepEqual(sent[1],{uid:'friend',body:{text:'[Riders GIF v1] road-wave',replyTo:null}});
  assert.equal(await composer.inputValue(),'Taslak🏍️');
  await b.dialog.getByText('Hazır yol uyarıları',{exact:true}).click();
  await b.dialog.getByRole('button',{name:'Yol kapalı',exact:true}).click();
  assert.equal(sent.length,2,'ready alerts must not send on selection');
  assert.equal(await composer.inputValue(),'Taslak🏍️ ⛔ Yol kapalı. Güzergâhı kontrol edin.');
  await b.dialog.getByRole('button',{name:'Kortej mesajını gönder',exact:true}).click();
  await b.dialog.getByRole('log').getByText('Taslak🏍️ ⛔ Yol kapalı. Güzergâhı kontrol edin.',{exact:true}).waitFor();
  assert.equal(sent.length,3);
  assert(await a.dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  assert(await b.dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  console.log('PASS: two mobile convoy chats, explicit emoji/GIF send with draft preserved, quoted reply, cancel + per-user hide with no quoted leak.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
