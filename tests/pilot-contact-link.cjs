const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin='https://bizbize-riders-api.ahmedkadiri99-33c.workers.dev';
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3921';
const code='0123456789abcdef'.repeat(2);
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,serviceWorkers:'block'});
 let linked=0;
 await page.route(origin+'/**',async r=>{
 const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
 if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
 const path=new URL(r.request().url()).pathname;
 if(path==='/v1/contacts/add'){assert.equal(r.request().postDataJSON().code,code);linked++;return r.fulfill({status:201,headers,json:{peer:{id:'friend',name:'Aylin'}}});}
 return r.fulfill({status:200,headers,json:{peers:[],recent:[],calls:[],threads:[],messages:[]}});
 });
 await page.goto(url+'/kisi/#kisi='+code);
 const launch=page.getByRole('link',{name:'Riders uygulamasında aç'});
 await launch.waitFor();assert.equal(await launch.getAttribute('href'),'intent://kisi?code='+code+'#Intent;scheme=bizbizeriders;package=app.bizbizeriders.android;end');
 assert.equal(linked,0);
 await page.addInitScript(({origin})=>localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:origin,session:{token:'fixture',user:{id:'me',name:'Deniz'}}})),{origin});
 await page.reload();
 const input=page.getByRole('textbox',{name:'Arkadaşının bağlantısı'});
 await input.waitFor();
 assert.ok((await input.inputValue()).endsWith(code));assert.equal(linked,0);
 await page.getByRole('button',{name:'Kişiyi ekle ve sohbeti aç',exact:true}).click();
 await page.getByText('Aylin',{exact:true}).first().waitFor();
 assert.equal(linked,1);assert.equal(new URL(page.url()).hash,'');
 console.log('PASS: contact link browser fallback targets Android; signed-in click prefills, requires consent, opens chat');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
