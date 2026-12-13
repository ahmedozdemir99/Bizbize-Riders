const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const base=process.env.PILOT_TEST_URL||'http://127.0.0.1:3898';
const groups=[
 {id:'geographic',name:'Koordinatlı Kortej',owner:false,memberCount:2},
 {id:'schematic',name:'Şematik Kortej',owner:false,memberCount:2},
 {id:'empty',name:'Plansız Kortej',owner:false,memberCount:2},
];
const time=new Date(Date.now()+86400000).toISOString();
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:320,height:840},isMobile:true,hasTouch:true});
  await page.addInitScript(()=>{
   localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'test-only',user:{id:'member',name:'Ada'}}}));
   window.ridersGeoReads=0;
   const deny=()=>{window.ridersGeoReads++;throw Error('A route preview cannot request GPS');};
   Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition:deny,watchPosition:deny}});
  });
  const network=[];
  await page.route('**/*',route=>{
    const address=new URL(route.request().url());
    if(address.origin===new URL(base).origin)return route.continue();
    if(address.origin!=='https://riders.example.invalid'){network.push(address.hostname);return route.abort();}
    const response=(data,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET, POST, OPTIONS'},...(status===204?{}:{json:data})});
    if(route.request().method()==='OPTIONS')return response(null,204);
    if(address.pathname==='/v1/ride-groups')return response({groups,archived:[],invites:[]});
    if(address.pathname.endsWith('/meetup')){
      const group=address.pathname.split('/').at(-2);
      const row={startsAt:time,revision:1,going:false,attendeeCount:2};
      return response({meetup:group==='geographic'?{...row,
        meetingPoint:'Liman (40.99901, 39.72102)',route:'40.81, 39.91\nAra nokta\n41.07, 39.77'
      }:group==='schematic'?{...row,meetingPoint:'Park & meydan?',route:'Trabzon → Maçka → Zigana'}:null});
    }
    return response({members:[],peers:[],messages:[],calls:[],threads:[],recent:[],alerts:[]});
  });
  await page.goto(base);
  await page.getByRole('region',{name:'Riders garajı'}).getByRole('button',{name:'Kortejler',exact:true}).click();
  const dialog=page.getByRole('dialog');
  const button=dialog.getByRole('button',{name:'Kortej haritası',exact:true});
  async function open(name){
   await dialog.getByRole('button',{name:new RegExp(name)}).click();
   assert.equal(await button.getAttribute('aria-expanded'),'false');
   await button.click();
   assert.equal(await button.getAttribute('aria-expanded'),'true');
   return dialog.getByRole('region',{name:'Kortej haritası bölümü'});
  }
  async function back(){
   const back=dialog.getByRole('button',{name:'Kortejlere dön'});
   if(await back.count())await back.click();
   else await dialog.getByRole('button',{name:'Kortej listesine dön'}).click();
   await dialog.getByRole('heading',{name:'Kortejler',exact:true}).waitFor();
   await button.first().waitFor({state:'detached'});
  }
  const geographic=await open('Koordinatlı Kortej');
  const drawing=geographic.getByRole('img',{name:'Kaydedilmiş koordinatlı buluşma ve rota noktaları'});
  await drawing.waitFor();
  assert.equal(await drawing.locator('circle').count(),3);
  assert.equal(await drawing.locator('g[stroke-dasharray] line').count(),1,'unknown location between known stops must not be drawn as a connected road');
  const google=geographic.getByRole('link',{name:'Google Maps’te buluşmayı aç'});
  assert.equal(new URL(await google.getAttribute('href')).searchParams.get('center'),'40.99901,39.72102');
  assert((await google.getAttribute('rel')).includes('noreferrer'));
  await back();
  const schematic=await open('Şematik Kortej');
  await schematic.getByText('Rota şeması.').waitFor();
  assert.equal(await schematic.getByRole('img').count(),0);
  assert.equal(await schematic.getByRole('list',{name:'Buluşma ve rota durakları'}).getByRole('listitem').count(),4);
  assert.equal(new URL(await schematic.getByRole('link',{name:'Google Maps’te buluşmayı aç'}).getAttribute('href')).searchParams.get('query'),'Park & meydan?');
  const directions=new URL(await schematic.getByRole('link',{name:'Google Maps’te yol tarifi'}).getAttribute('href'));
  assert.equal(directions.pathname,'/maps/dir/');
  assert.equal(directions.searchParams.get('api'),'1');
  assert.equal(directions.searchParams.get('origin'),'Park & meydan?');
  assert.equal(directions.searchParams.get('destination'),'Zigana');
  assert.equal(directions.searchParams.get('waypoints'),'Trabzon|Maçka');

  await back();
  const empty=await open('Plansız Kortej');
  await empty.getByText('Henüz haritada gösterilecek buluşma veya rota yok.').waitFor();
  assert.equal(await empty.getByRole('link').count(),0);
  assert.equal(await page.evaluate(()=>window.ridersGeoReads),0);
  assert(!network.some(host=>/^(www\.google\.com|maps\.googleapis\.com)$|openstreetmap|mapbox/i.test(host)),JSON.stringify(network));
  assert(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  console.log('PASS: 320px convoy map; real coordinate-only geometry, schematic and empty views, safely encoded optional Google link, no GPS or third-party map request.');
 } finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
