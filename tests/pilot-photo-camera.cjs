const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3911';
const api='https://riders.example.invalid';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:820},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await page.addInitScript(api=>{
    localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:api,session:{token:'fixture',user:{id:'rider1',name:'Ada'}}}));
    const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.pickerClicks=0;window.captures=[];window.tracks=[];window.deny=true;
    document.addEventListener('click',e=>{if(e.target.matches('input[type=file]'))window.pickerClicks++;},true);
    navigator.mediaDevices.getUserMedia=async options=>{
      window.captures.push(options);
      if(window.deny){window.deny=false;throw new DOMException('Denied','NotAllowedError');}
      if(window.delayCamera)await new Promise(resolve=>{window.allowCamera=resolve;});
      const media=await gum(options);
      window.tracks.push(...media.getTracks());
      return media;
    };
  },api);
  let sent=0;
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url()),method=req.method();
    if(u.origin===new URL(url).origin)return r.continue();
    if(u.origin!==api)return r.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
    if(method==='OPTIONS')return r.fulfill({status:204,headers});
    const send=json=>r.fulfill({headers,json});
    if(u.pathname==='/v1/attachments'&&method==='POST'){
      sent++;
      const data=req.postDataJSON();
      assert.equal(data.peerId,'rider2');assert.equal(data.mime,'image/jpeg');assert.match(data.name,/\.jpg$/);
      const binary=Buffer.from(data.base64,'base64');
      assert(binary.length>100&&binary[0]===255&&binary[1]===216);
      return send({message:{id:'picture',senderId:'rider1',recipientId:'rider2',text:'[Riders eki] '+data.name,createdAt:new Date().toISOString()}});
    }
    return send({peers:[{id:'rider2',name:'Deniz'}],messages:[],threads:[],recent:[],locations:[],calls:[]});
  });
  await page.goto(url);
  await page.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await page.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true}).click();
  const camera=page.getByRole('dialog',{name:'Fotoğraf çek'});
  const open=async()=>{
    await page.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
    await page.getByRole('button',{name:'Kamera',exact:true}).click();
    await camera.waitFor();
  };
  await open();
  await camera.getByText(/Kamera izni verilmedi/).waitFor();
  await camera.getByRole('button',{name:'Kamerayı kapat'}).click();
  await page.evaluate(()=>{window.delayCamera=true;});
  await open();
  await page.waitForFunction(()=>typeof window.allowCamera==='function');
  assert.equal(await camera.evaluate(el=>getComputedStyle(el).opacity),'0');
  assert.equal(await camera.getByRole('button',{name:'Fotoğraf çek',exact:true}).count(),0);
  await page.evaluate(()=>{window.delayCamera=false;window.allowCamera();});
  await camera.getByRole('button',{name:'Fotoğraf çek',exact:true}).waitFor();
  assert.equal(await camera.evaluate(el=>getComputedStyle(el).opacity),'1');
  await camera.getByRole('button',{name:'Kamerayı kapat'}).click();
  const preview=page.getByRole('img',{name:'Çekilen fotoğraf önizlemesi'});
  for(let i=0;i<2;i++){
    await open();
    await camera.getByRole('button',{name:'Fotoğraf çek',exact:true}).click();
    await preview.waitFor();
    assert.equal(sent,0,'No upload before an explicit send');
    assert(await page.evaluate(()=>window.tracks.every(track=>track.readyState==='ended')));
    if(i===0){
      await page.getByRole('button',{name:'Vazgeç',exact:true}).click();
      await preview.waitFor({state:'hidden'});
    }
  }
  const sentRequest=page.waitForResponse(res=>res.request().method()==='POST'&&new URL(res.url()).pathname==='/v1/attachments');
  await page.getByRole('button',{name:'Fotoğrafı gönder',exact:true}).click();
  await sentRequest;await preview.waitFor({state:'hidden'});
  assert.equal(sent,1);
  assert.deepEqual(await page.evaluate(()=>({pickers:window.pickerClicks,videoOnly:window.captures.every(c=>c.audio===false&&c.video.facingMode.ideal==='environment')})),{pickers:0,videoOnly:true});
  console.log('PASS camera opens directly, requests video only, handles denial, previews JPEG, releases camera and sends only on confirmation.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
