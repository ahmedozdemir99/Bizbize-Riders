const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3895';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try{
  const p=await browser.newPage({viewport:{width:320,height:804},isMobile:true,hasTouch:true});
  await p.addInitScript(()=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'synthetic',user:{id:'owner',name:'Test Sürücü'}}}));
  });
  const requests=[];
  let archived=[{id:'old',name:'Eski kortej'}];
  let groups=[{id:'active',name:'Benim kortejim',owner:true,memberCount:2},{id:'member',name:'Üye kortejim',owner:false,memberCount:2},{id:'bulk',name:'Başka kortejim',owner:true,memberCount:1}];
  await p.route('https://riders.example.invalid/v1/**',r=>{
   const method=r.request().method(),path=new URL(r.request().url()).pathname;
   const reply=(json,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'},...(status===204?{}:{json})});
   if(method==='OPTIONS')return reply(null,204);
   if(path==='/v1/ride-groups')return reply({groups,archived,invites:[]});
   if(path.endsWith('/delete')){
    const body=r.request().postDataJSON();requests.push([path,body]);assert.equal(body.confirmDelete,true);
    const id=path.split('/').at(-2);groups=groups.filter(x=>x.id!==id);archived=archived.filter(x=>x.id!==id);
    return reply({ok:true});
   }
   if(path.endsWith('/delete-or-leave')){
    const body=r.request().postDataJSON();requests.push([path,body]);
    groups=groups.filter(x=>!body.deleteIds.includes(x.id)&&!body.leaveIds.includes(x.id));
    return reply({changed:[...body.deleteIds.map(id=>({id,action:'deleted'})),...body.leaveIds.map(id=>({id,action:'left'}))]});
   }
   return reply({roster:[],members:[],peers:[],messages:[],calls:[],threads:[],recent:[],meetup:null});
  });
  await p.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503}));
  await p.goto(base);
  await p.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  const dialog=p.getByRole('dialog');
  await dialog.getByRole('button',{name:/Benim kortejim/}).click();
  await dialog.getByRole('button',{name:'Korteji yönet'}).click();
  const action=dialog.getByRole('button',{name:'Korteji kalıcı olarak sil'});
  await action.click();
  assert.equal(requests.length,0);
  await dialog.getByText(/Arşivde kalmaz ve geri alınamaz/).waitFor();
  await dialog.getByRole('button',{name:'Vazgeç'}).click();
  assert.equal(requests.length,0);
  await action.click();
  await dialog.getByRole('button',{name:'Kalıcı sil',exact:true}).click();
  await dialog.getByText('Kortej kalıcı olarak silindi.',{exact:true}).waitFor();
  assert.equal(await dialog.getByText('Benim kortejim',{exact:true}).count(),0);

  await dialog.getByText('Arşivdeki kortejler (1)',{exact:true}).click();
  await dialog.getByRole('button',{name:'Sil: Eski kortej'}).click();
  assert.equal(requests.length,1);
  await dialog.getByRole('group',{name:'Arşivden kalıcı silme onayı'}).getByRole('button',{name:'Kalıcı sil'}).click();
  await dialog.getByText('Kortej arşivden de kalıcı olarak silindi.',{exact:true}).waitFor();
  assert.equal(await dialog.getByText('Arşivdeki kortejler (1)',{exact:true}).count(),0);

  await dialog.getByRole('button',{name:'Kortejleri yönet'}).click();
  await dialog.getByRole('button',{name:'Tümünü seç'}).click();
  await dialog.getByRole('button',{name:'Sil / ayrıl (2)'}).click();
  await dialog.getByText(/Bu kortejler diğer üyeler için silinmez/).waitFor();
  assert.equal(requests.length,2);
  await dialog.getByRole('button',{name:'Kalıcı silmeyi onayla'}).click();
  await dialog.getByText('1 kortej kalıcı olarak silindi. 1 kortejden ayrıldın.',{exact:true}).waitFor();
  assert.deepEqual(requests.map(r=>r[1]),[{confirmDelete:true},{confirmDelete:true},{confirmDelete:true,deleteIds:['bulk'],leaveIds:['member']}]);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS: 320 px convoy UI active and archived confirmation, cancel, no accidental write, mixed permanent delete and leave');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
