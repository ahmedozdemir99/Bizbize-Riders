const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3910';
const directText='Deniz ile konuşmanın kaydırılabilen mesajı';
const groupText='Kortej ile konuşmanın kaydırılabilen mesajı';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const width of [320,390]){
  const p=await browser.newPage({viewport:{width,height:830},isMobile:true,hasTouch:true,reducedMotion:width===320?'reduce':'no-preference'});
  p.setDefaultTimeout(8000);
  await p.addInitScript(()=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'synthetic',user:{id:'rider1',name:'Test Sürücü'}}}));
  });
  const posts=[];
  const now=new Date().toISOString();
  const fillers=Array.from({length:16},(_,i)=>({id:'filler'+i,senderId:'rider1',recipientId:'rider2',text:'Önceki mesaj kaydırma için '+i,createdAt:now}));
  await p.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  await p.route('https://riders.example.invalid/v1/**',r=>{
   const request=r.request(),path=new URL(request.url()).pathname;
   const reply=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
   if(request.method()==='OPTIONS')return reply(null,204);
   if(request.method()==='POST'&&path.endsWith('/messages')){const body=request.postDataJSON();posts.push([path,body]);return reply({message:{id:'sent',senderId:'rider1',recipientId:'rider2',text:body.text,createdAt:now}},201);}
   if(path==='/v1/messages')return reply({messages:[...fillers,{id:'incoming',senderId:'rider2',recipientId:'rider1',text:directText,createdAt:now}]});
   if(path==='/v1/ride-groups/test-group/messages')return reply({messages:[{id:'group-msg',senderId:'rider2',senderName:'Deniz',text:groupText,createdAt:now}]});
   if(path==='/v1/ride-groups')return reply({groups:[{id:'test-group',name:'Deneme korteji',owner:false,memberCount:2}],invites:[],archived:[]});
   return reply({roster:[],members:[],peers:[{id:'rider2',name:'Deniz'}],messages:[],locations:[],calls:[],threads:[],recent:[],meetup:null});
  });
  const cdp=await p.context().newCDPSession(p);
  async function gesture(anchor,dx,dy,{beforeEnd}={}){
   const box=await anchor.boundingBox();
   assert(box,'touch target must be visible');
   const sx=Math.round(box.x+Math.min(box.width/2,20)),sy=Math.round(box.y+box.height/2);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:sx,y:sy,id:1}]});
   for(let i=1;i<=7;i++){
    const x=Math.round(sx+dx*i/7),y=Math.round(sy+dy*i/7);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y,id:1}]});
   }
   await beforeEnd?.();
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  await p.goto(base);
  await p.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await p.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true}).click();
  const log=p.getByRole('log',{name:'Sohbet mesajları'});
  await p.evaluate(()=>{
    document.documentElement.style.setProperty('--safe-area-inset-top','22px');
    document.documentElement.style.setProperty('--safe-area-inset-bottom','18px');
  });
  async function fits(viewportHeight){
    const composer=await p.getByRole('form',{name:'Sohbet yazma alanı'}).boundingBox();
    const shell=await p.locator('.riders-chat-viewport').boundingBox();
    const header=await p.locator('.riders-chat-head').boundingBox();
    assert(composer&&shell&&header&&header.y>=21,'safe-area top');
    const gap=viewportHeight-composer.y-composer.height;
    assert(gap>=17&&gap<=22,'composer should meet system bottom padding, got '+gap);
    assert(Math.abs(shell.height-viewportHeight)<2);
  }
  await fits(830);
  await p.setViewportSize({width,height:570});
  await p.waitForFunction(()=>Math.abs(document.querySelector('.riders-chat-viewport').getBoundingClientRect().height-570)<2);
  await fits(570);
  await p.setViewportSize({width,height:830});
  await p.waitForFunction(()=>Math.abs(document.querySelector('.riders-chat-viewport').getBoundingClientRect().height-830)<2);

  const text=log.getByText(directText,{exact:true});
  const bubble=log.locator('article').filter({hasText:directText});
  const draft=p.getByRole('button',{name:'Yanıtı kaldır',exact:true});
  await text.waitFor();
  await text.scrollIntoViewIfNeeded();
  const prevScroll=await log.evaluate(el=>el.scrollTop);
  await gesture(text,6,105);
  await p.waitForFunction(value=>document.querySelector('[aria-label="Sohbet mesajları"]').scrollTop<value,prevScroll);
  assert.equal(await draft.count(),0,'vertical movement does not quote');
  await text.scrollIntoViewIfNeeded();
  await gesture(text,31,0);
  assert.equal(await draft.count(),0,'short gesture does not quote');
  await gesture(text,-15,0);
  assert.equal(await draft.count(),0,'left motion does not quote');
  const options=bubble.locator('summary');
  await options.tap();
  await bubble.getByRole('button',{name:'Mesajı yanıtla'}).waitFor();
  assert.equal(await draft.count(),0,'menu tap should stay native');
  await bubble.getByRole('button',{name:'Mesajı yanıtla'}).click();
  await draft.waitFor();
  await draft.click();
  const own=log.getByText('Önceki mesaj kaydırma için 15',{exact:true});
  await own.scrollIntoViewIfNeeded();
  await gesture(own,74,0,{beforeEnd:async()=>{
   assert(await log.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'right-aligned bubble may not increase horizontal scroll while dragging');
  }});
  await p.getByText('Kendi mesajını yanıtlıyorsun',{exact:true}).waitFor();
  await draft.click();
  await text.scrollIntoViewIfNeeded();
  await gesture(text,87,5,{beforeEnd:async()=>{
   const transform=await bubble.evaluate(el=>el.style.translate);
   assert(await bubble.locator('.riders-swipe-reply[data-ready]').count(),'reply icon confirms threshold');
   if(width===320)assert.equal(transform,'','reduce-motion disables drag movement');
   else assert(Number.parseFloat(transform)>0,'regular motion gives visible feedback');
  }});
  await draft.waitFor();
  assert.equal(posts.length,0,'swipe only stages quote');
  assert.equal(await p.getByRole('textbox',{name:'Mesaj',exact:true}).inputValue(),'');
  await p.getByRole('textbox',{name:'Mesaj',exact:true}).fill('Yanıt hazır');
  await p.getByRole('button',{name:'Gönder',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('.riders-quote-draft')===null);
  assert.deepEqual(posts,[['/v1/messages',{peerId:'rider2',text:'Yanıt hazır',replyTo:'incoming'}]]);
  await p.getByRole('button',{name:'Sürücülere dön'}).click();
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  const group=p.getByRole('dialog');
  await group.getByRole('button',{name:/Deneme korteji/}).click();
  const groupBubble=group.getByRole('log',{name:'Kortej mesajları'}).getByText(groupText,{exact:true});
  await groupBubble.scrollIntoViewIfNeeded();
  await gesture(groupBubble,87,5);
  await group.getByLabel('Kortej yanıt taslağı').getByText(groupText,{exact:true}).waitFor();
  assert.equal(posts.length,1);
  await group.getByRole('textbox',{name:'Kortej mesajı',exact:true}).fill('Kortej yanıtı');
  await group.getByRole('button',{name:'Kortej mesajını gönder',exact:true}).click();
  await group.getByLabel('Kortej yanıt taslağı').waitFor({state:'hidden'});
  assert.deepEqual(posts[1],['/v1/ride-groups/test-group/messages',{text:'Kortej yanıtı',replyTo:'group-msg'}]);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS swipe to quote on actual Chromium touch events',width);
  await p.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
