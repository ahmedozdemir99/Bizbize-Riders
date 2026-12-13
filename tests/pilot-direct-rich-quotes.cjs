const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const app=process.env.PILOT_TEST_URL||'http://127.0.0.1:3960';
const fake='https://riders.example.invalid';
const pixel='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPosAAAAASUVORK5CYII=';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try {
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:840},isMobile:true,hasTouch:true});
   const hits=[],external=[];
   await page.route('**/*',route=>{
    const target=new URL(route.request().url());
    if(target.origin===new URL(app).origin)return route.continue();
    external.push(target.origin);return route.abort();
   });
   await page.route(fake+'/v1/attachments/**',async r=>{
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET, OPTIONS'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    assert.equal(r.request().headers().authorization,'Bearer synthetic-only');
    const source=new URL(r.request().url()).pathname.split('/').at(-1);
    hits.push(source);
    if(source==='private-photo'){
     await new Promise(resolve=>setTimeout(resolve,120)); // Observe coalescing across simultaneous visible quotes.
     return r.fulfill({headers,json:{label:'Kask.png',mime:'image/png',base64:pixel}});
    }
    return r.fulfill({headers,json:{label:'Rota.pdf',mime:'application/pdf',base64:Buffer.from('%PDF-1.7\n').toString('base64')}});
   });
   await page.goto(app+'/tests/fixtures/direct-rich-quotes.html');
   const received=page.getByRole('region',{name:'Received quote'});
   const draft=page.getByRole('region',{name:'Draft quote'});
   const photo=received.getByRole('img',{name:'Kask.png'});
   await photo.waitFor();
   await draft.getByRole('img',{name:'Kask.png'}).waitFor();
   assert.equal(await photo.evaluate(n=>n.naturalWidth),1);
   assert.deepEqual(hits,['private-photo'],'concurrent visible thumbnails share only one authenticated original request');
   const expand=received.getByRole('button',{name:/Alıntılanan fotoğrafı büyüt/});
   await expand.tap();
   assert.equal(await expand.count(),0);
   await received.getByRole('button',{name:/Alıntılanan fotoğrafı küçült/}).waitFor();
   assert.deepEqual(hits,['private-photo']);
   const document=page.getByRole('region',{name:'Document quote'});
   await document.getByRole('button',{name:/PDF’yi aç: Rota.pdf/}).tap();
   assert.equal(await document.getByRole('link',{name:'İndir'}).getAttribute('download'),'Rota.pdf');
   assert.deepEqual(hits,['private-photo','private-pdf'],'document source was requested only on tap');
   const map=page.getByRole('region',{name:'Map quote'});
   await map.getByRole('img',{name:/Paylaşılan konum haritası/}).waitFor();
   assert.equal(await map.getByRole('link').count(),0);
   assert.deepEqual(external,[]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.close();
  }
  console.log('PASS: 320/390 mobile quote + draft photos auto-preview, coalesced auth, expand, PDF tap-only and offline static location.');
 } finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
