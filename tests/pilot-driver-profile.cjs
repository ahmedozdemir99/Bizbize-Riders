const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3913',api='https://riders.example.invalid';
const me={id:'11111111-1111-4111-8111-111111111111',name:'Ada'},peer={id:'22222222-2222-4222-8222-222222222222',name:'Deniz'};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPosAAAAASUVORK5CYII=','base64');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:800},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 let profile={...me,status:'',avatar:null},writes=0;
 await page.addInitScript(({me,api})=>localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'profile-test',user:me}})),{me,api});
 await page.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url()),method=req.method();
   if(u.origin===new URL(url).origin)return route.continue();
   if(u.origin!==api)return route.abort();
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,PATCH,POST,OPTIONS'};
   if(method==='OPTIONS')return route.fulfill({status:204,headers});
   const send=json=>route.fulfill({status:200,headers,json});
   if(u.pathname==='/v1/profile'){
    if(method==='PATCH'){writes++;profile={...profile,...req.postDataJSON()};}
    return send({profile});
   }
   if(u.pathname==='/v1/profile/'+peer.id)return send({profile:{...peer,status:'Hafta sonu sürüşte',avatar:profile.avatar}});
   if(u.pathname==='/v1/inbox')return send({threads:[peer,{id:'peer3',name:'Cem'},{id:'peer4',name:'Ece'}]
     .map(rider=>({...rider,preview:'Selam',mine:false,unread:false,createdAt:new Date().toISOString()}))});
   return send({peers:[peer],calls:[],threads:[],recent:[],locations:[],messages:[]});
 });
 await page.goto(url);
 await page.getByRole('button',{name:'Ayarlar',exact:true}).click();
 await page.getByRole('button',{name:'Sürücü profilim',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'Sürücü profilim'});
 const status=modal.getByRole('textbox',{name:'Durum yazısı'});
 await status.fill('Korteje hazırım.');
 await modal.getByLabel('Profil fotoğrafı seç').setInputFiles({name:'camera.png',mimeType:'image/png',buffer:png});
 const image=modal.locator('img');
 await image.waitFor();
 assert.equal(writes,0);
 await modal.getByRole('button',{name:'Profili kaydet',exact:true}).click();
 await modal.getByText('Profil kaydedildi.',{exact:true}).waitFor();
 assert.equal(profile.status,'Korteje hazırım.');
 assert.match(profile.avatar,/^\/9j\//);assert(profile.avatar.length<=16384);
 await modal.getByRole('button',{name:'Profili kapat'}).click();
 await page.getByRole('navigation',{name:'Riders ana menüsü'}).getByRole('button',{name:'Sohbetler',exact:true}).click();
 const rows=page.getByRole('list',{name:'Son sohbetler'}).getByRole('button');
 await rows.first().getByText('Hafta sonu sürüşte',{exact:true}).waitFor();
 assert.deepEqual(await rows.evaluateAll(els=>els.map(el=>getComputedStyle(el).getPropertyValue('--riders-row-fill').trim())),['#51243b','#203e5f','#51243b']);
 await page.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
 const driver=page.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true});
 await driver.getByText('Hafta sonu sürüşte',{exact:true}).waitFor();
 await driver.locator('img').waitFor();
 await driver.click();
 await page.locator('.riders-chat-head').getByText('Hafta sonu sürüşte',{exact:true}).waitFor();
 await page.locator('.riders-chat-head img').waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('PASS edit/status/photo visible in Rider directory and chat, image encoded as bounded JPEG');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
