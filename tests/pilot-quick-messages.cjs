const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3900';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{for(const width of [320,390]){
  const p=await browser.newPage({viewport:{width,height:820},isMobile:true,hasTouch:true});
  await p.addInitScript(()=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'synthetic',user:{id:'rider1',name:'Test Sürücü'}}}));
   window.__gpsCalls=0;
   Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:()=>{window.__gpsCalls++;},watchPosition:()=>{window.__gpsCalls++;}}});
  });
  p.setDefaultTimeout(7000);
  const posts=[];
  await p.route('https://riders.example.invalid/v1/**',r=>{
   const req=r.request(),method=req.method(),path=new URL(req.url()).pathname;
   const reply=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
   if(method==='OPTIONS')return reply(null,204);
   if(method==='POST'&&path.endsWith('/messages')){
    const data=req.postDataJSON();posts.push({path,data});
    return reply({message:{id:'msg'+posts.length,senderId:'rider1',recipientId:'rider2',text:data.text,createdAt:new Date().toISOString()}},201);
   }
   if(path==='/v1/ride-groups')return reply({groups:[{id:'group1',name:'Test korteji',owner:false,memberCount:2}],archived:[],invites:[]});
   return reply({members:[],peers:[{id:'rider2',name:'Deniz'}],messages:[],locations:[],calls:[],threads:[],recent:[],meetup:null});
  });
  await p.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
  await p.goto(url);
  await p.getByRole('button',{name:'Yeni sohbet',exact:true}).click();
  await p.getByRole('dialog',{name:'Sürücü seç'}).getByRole('button',{name:'Deniz',exact:true}).click();
  const dm=p.getByRole('textbox',{name:'Mesaj',exact:true});
  await dm.fill('Selam,');
  await p.getByRole('button',{name:'Paylaşım seçenekleri',exact:true}).click();
  await p.getByRole('button',{name:'Hazır mesaj',exact:true}).click();
  const dmQuick=p.getByRole('dialog',{name:'Hazır mesajlar'});
  await dmQuick.getByText(/Yalnızca güvenle durduğunda/).waitFor();
  await dmQuick.getByRole('button',{name:'Mola',exact:true}).click();
  assert.equal(await dm.inputValue(),'Selam, ☕ Mola verdim.');
  assert.equal(posts.length,0);
  assert.equal(await p.evaluate(()=>window.__gpsCalls),0);
  await p.getByRole('button',{name:'Gönder',exact:true}).click();
  await p.getByText('Selam, ☕ Mola verdim.',{exact:true}).waitFor();
  const returned=p.getByRole('button',{name:/Sürücülere dön|Sohbet listesini aç/});
  await returned.click();
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  const group=p.getByRole('dialog');
  await group.getByRole('button',{name:/Test korteji/}).click();
  const input=group.getByRole('textbox',{name:'Kortej mesajı',exact:true});
  assert.equal(await group.getByText('Hazır mesajlar',{exact:true}).count(),0);
  assert.equal(await group.getByRole('region',{name:'Hazır sürüş mesajları'}).count(),1);
  await group.getByRole('button',{name:'Buluşma noktasına vardım',exact:true}).click();
  assert.equal(await input.inputValue(),'📍 Buluşma noktasına vardım.');
  assert.equal(posts.length,1);
  assert.equal(await p.evaluate(()=>window.__gpsCalls),0);
  await group.getByRole('button',{name:'Kortej mesajını gönder',exact:true}).click();
  await group.getByText('📍 Buluşma noktasına vardım.',{exact:true}).waitFor();
  assert.deepEqual(posts,[{path:'/v1/messages',data:{peerId:'rider2',text:'Selam, ☕ Mola verdim.'}},{path:'/v1/ride-groups/group1/messages',data:{text:'📍 Buluşma noktasına vardım.',replyTo:null}}]);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS parked quick messages',width);
  await p.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
