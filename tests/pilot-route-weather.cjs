const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.PILOT_TEST_URL||'http://127.0.0.1:3880';
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const width of [320,390,1366]){
   const page=await b.newPage({viewport:{width,height:860},isMobile:width<500,hasTouch:width<500});
   await page.addInitScript(()=>{
    localStorage.setItem('riders-pilot-session-v1',JSON.stringify({url:'https://riders.example.invalid',session:{token:'fixture',user:{id:'fixture1',name:'Test Sürücü'}}}));
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(){throw new Error('GPS should not be read');},watchPosition(){throw new Error('GPS should not be read');}}});
   });
   await page.route('https://riders.example.invalid/v1/**',r=>r.fulfill({json:{peers:[],messages:[],calls:[],threads:[],recent:[]},headers:{'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type'}}));
   let geoCount=0, routeCount=0, weatherCount=0, fail=false, mode='caution';
   // Independent synthetic boundaries intersect the curved test road in exactly three districts.
   const boundary=(id,name,x1,x2)=>{
    const box=[x1,4080000,x2,4120000],coords=[[x1,4080000],[x2,4080000],[x2,4120000],[x1,4120000],[x1,4080000]];
    let [x,y]=[0,0];const delta=coords.flatMap(([nextX,nextY])=>{const d=[nextX-x,nextY-y];[x,y]=[nextX,nextY];return d;});
    return [id,name,box,[[delta]]];
   };
   await page.route('**/maps/tr-districts-v1.json.gz',r=>r.fulfill({json:[
    boundary(1,'Trabzon',3960000,4005000),boundary(2,'Of, Trabzon',4005000,4036000),boundary(3,'Rize Merkez',4036000,4062000)
   ]}));
   const places={Trabzon:[39.72,41.0,'Trabzon'],Of:[40.27,40.94,'Trabzon'],Rize:[40.52,41.02,'Rize']};
   await page.route('https://geocoding-api.open-meteo.com/v1/search?**',r=>{
    geoCount++;
    const name=new URL(r.request().url()).searchParams.get('name'),[longitude,latitude,admin1]=places[name];
    return r.fulfill({json:{results:[{name,longitude,latitude,admin1,country_code:'TR'}]}});
   });
   await page.route('https://routing.openstreetmap.de/**',r=>{
    routeCount++;
    assert.match(r.request().url(),/39.72000,41.00000;40.27000,40.94000;40.52000,41.02000/);
    if(fail)return r.fulfill({status:503,json:{}});
    return r.fulfill({json:{code:'Ok',routes:[{geometry:{coordinates:[[39.72,41],[40,41.06],[40.27,40.94],[40.52,41.02]]},distance:75000,duration:4500,legs:[{distance:52000,duration:3100},{distance:23000,duration:1400}]}],waypoints:[{location:[39.72,41]},{location:[40.27,40.94]},{location:[40.52,41.02]}]}});
   });
   await page.route('https://api.open-meteo.com/**',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(!q.get('hourly'))return r.fulfill({json:{current:{temperature_2m:17,relative_humidity_2m:65,weather_code:2,wind_speed_10m:12,is_day:1}}});
    weatherCount++;
    const nums=q.get('longitude').split(',');
    assert.equal(nums.length,3);
    assert(q.get('latitude').split(',').some(n=>Number(n)>41.02));
    assert.equal(q.get('timeformat'),'unixtime');
    const hour=Math.floor(Date.now()/3600000)*3600;
    const fixture={time:Array.from({length:12},(_,i)=>hour+i*3600)};
    for(const [name,num] of Object.entries({temperature_2m:12,wind_speed_10m:28,wind_gusts_10m:51,precipitation_probability:65,precipitation:0.5,weather_code:80}))fixture[name]=Array(12).fill(num);
    return r.fulfill({json:nums.map((_lon,i)=>{
      if(mode==='caution')return {hourly:fixture};
      const clean={time:fixture.time};
      for(const [name,num] of Object.entries({temperature_2m:15,wind_speed_10m:12,wind_gusts_10m:20,precipitation_probability:10,precipitation:0,weather_code:1})){
        clean[name]=Array(12).fill(mode==='avoid'&&name==='wind_gusts_10m'&&i===1?64:mode==='unknown'&&name==='wind_gusts_10m'&&i===1?null:num);
      }
      return {hourly:clean};
    })});
   });
   await page.goto(url);
   const card=page.getByRole('article',{name:'Güzergâh hava tahmini'});
   const launcher=page.locator('header.riders-pilot-header').getByRole('button',{name:'Güzergâh hava tahmini',exact:true});
   await launcher.waitFor();
   assert.equal(await card.count(),0);
   await launcher.click();
   await card.waitFor();
   assert.deepEqual([geoCount,routeCount,weatherCount],[0,0,0]);
   await card.getByLabel('Başlangıç').fill('Trabzon');
   await card.getByLabel('Varış').fill('Rize');
   await card.getByLabel('Ara durak (isteğe bağlı)').fill('Of, Trabzon');
   await card.getByLabel('Çıkış saati').selectOption('3');
   await card.getByRole('button',{name:'Güzergâhı kontrol et'}).click();
   await card.getByText('Of, Trabzon',{exact:true}).waitFor();
   await card.getByRole('heading',{name:'İlçe ilçe güzergâh'}).waitFor();
   const districtNames=await card.getByRole('listitem').locator('div > strong').allTextContents();
   assert.deepEqual(districtNames,['Trabzon','Of, Trabzon','Rize Merkez']);
   assert.equal(await card.getByText(/Geçiş \d\d:/).count(),3);
   const verdict=card.getByRole('group',{name:'Motosiklet için hava değerlendirmesi'});
   await verdict.getByText('Dikkat',{exact:true}).waitFor();
   await card.getByText('Güçlü rüzgâr hamlesi',{exact:false}).first().waitFor();
   await card.getByText('Bu bir hava tahminidir',{exact:false}).waitFor();
   assert.deepEqual([geoCount,routeCount,weatherCount],[3,1,1]);
   assert(await card.getByText('28 km/sa · hamle 51 km/sa',{exact:false}).count()>0);
   assert(await card.getByText('Yağış %65 · 0,5 mm',{exact:false}).count()>0);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   const calc=card.getByRole('button',{name:'Güzergâhı kontrol et'});
   for(const [next,label] of [['avoid','Uygun değil'],['unknown','Veri yetersiz'],['favorable','Hava açısından uygun görünüyor']]){
    mode=next;
    await calc.click();
    await verdict.getByText(label,{exact:true}).waitFor();
    if(next==='avoid')await card.getByRole('listitem').filter({hasText:'Of, Trabzon'}).getByText('Çok güçlü rüzgâr',{exact:false}).waitFor();
   }
   await card.getByLabel('Çıkış saati').selectOption('1');
   await verdict.waitFor({state:'hidden'});
   fail=true;
   await card.getByRole('button',{name:'Güzergâhı kontrol et'}).click();
   await card.getByRole('alert').getByText('Hizmete şu anda ulaşılamıyor',{exact:false}).waitFor();
   assert.equal(await card.getByRole('list',{name:'Rota üzerindeki tahmin noktaları'}).count(),0);
   await card.getByRole('button',{name:'Güzergâh tahminini kapat'}).click();
   await card.waitFor({state:'hidden'});
   assert.equal(await launcher.evaluate(b=>document.activeElement===b),true);
   await page.close();
   console.log('PASS route weather',width);
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exit(1);});
