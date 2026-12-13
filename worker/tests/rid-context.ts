import assert from 'node:assert/strict';
import {findRidCities,parseRidKgm} from '../src/ridSources';
import {provinceCenters,ridCities} from '../src/ridCities';
import {loadRidContext} from '../src/ridContext';
import {createRidGeminiLoader} from '../src/ridGemini';
const start=Math.floor(Date.now()/3600000)*3600;
const time=Array.from({length:72},(_,i)=>start+(i-12)*3600);
const hourly={time,temperature_2m:time.map(()=>5),wind_speed_10m:time.map(()=>28),wind_gusts_10m:time.map(()=>42),
 precipitation_probability:time.map(()=>68),precipitation:time.map(()=>1.7),weather_code:time.map(()=>61)};
const asked:string[]=[];
const dayStamp=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'2-digit',month:'2-digit',year:'numeric'}).format(Date.now());
const bulletin=`<h2>Yol Durum Bülteni</h2><h5>${dayStamp}</h5><table><tr><th>1</th><td>Trabzon-Rize İl Sın.-İyidere yolunun 4. km’sinde ulaşım Rize yönünde tek şeritten kontrollü sağlanmaktadır.</td></tr><tr><th>2</th><td>Bolu-Mengen yolunda çalışma var.</td></tr></table>`;
assert.equal(ridCities.length,81);
assert.equal(Object.keys(provinceCenters).length,81);
assert.equal(new Set(ridCities.map(row=>row[1])).size,81);
for(const [name] of ridCities)assert.equal(findRidCities(name)[0]?.[0],name);
assert.equal(parseRidKgm(bulletin.replace(dayStamp,'01.01.2020'),['Trabzon','Rize']),null);
assert.doesNotMatch(parseRidKgm(bulletin,['Trabzon','Rize'])!,/Bolu/);
assert.match(parseRidKgm(bulletin,['Ankara','Bursa'])!,/açık olduğuna dair kanıt değil/);
const original=globalThis.fetch;
try {
 globalThis.fetch=async input=>{
  const url=new URL(String(input));
  if(url.host==='geocoding-api.open-meteo.com'){
   const name=url.searchParams.get('name')||'';asked.push(name);
   const loc=name.toLocaleLowerCase('tr-TR')==='rize'?{name:'Rize',latitude:41.025,longitude:40.517}:
    name.toLocaleLowerCase('tr-TR')==='trabzon'?{name:'Trabzon',latitude:41.005,longitude:39.725}:null;
   return Response.json({results:loc?[{...loc,country_code:'TR',admin1:loc.name}]:[{name:'Different town',latitude:41,longitude:39,country_code:'TR'}]});
  }
  if(url.host==='routing.openstreetmap.de'){
   assert(url.pathname.endsWith([provinceCenters.Trabzon,provinceCenters.Rize].map(([lat,lon])=>lon.toFixed(5)+','+lat.toFixed(5)).join(';')));
   return Response.json({code:'Ok',routes:[{geometry:{coordinates:[[39.725,41.005],[40.10,41.017],[40.517,41.025]]},distance:78000,duration:3600}]});
  }
  if(url.host==='www.kgm.gov.tr')return new Response(bulletin);
  if(url.host==='goturkiye.com'){
   assert.match(url.pathname,/^\/tr\/(gaziantep|igdir)\/(tat|gor)$/);
   const entry=url.pathname.endsWith('/tat')?'Antep Baklavası':'Ağrı Dağı';
   return new Response('<p><span class="lexical-text"><strong>'+entry+'</strong></span></p>');
  }
  assert.equal(url.host,'api.open-meteo.com');
  return Response.json(url.searchParams.get('latitude')?.includes(',')?url.searchParams.get('latitude')!.split(',').map(()=>({hourly})):{hourly});
 };
 const place=await loadRidContext('Rize hava durumu');
 assert.match(place!,/Rize.*5 °C/);
 assert.match(place!,/68/);
 const destination=await loadRidContext("Rize'ye gidilir mi bugün?");
 assert.match(destination!,/çıkış ilçesini sor/);
 const route=await loadRidContext('Trabzon → Rize');
 assert.match(route!,/78 km/);
 assert.match(route!,/42 km\/sa/);
 assert.match(route!,/İyidere/);
 assert.match(route!,/Anlık trafik ve yol yüzeyi ölçülmedi/);
 const day=await loadRidContext("Rize'de yarın yağmur var mı?");
 assert.match(day!,/seçili saatler/);
 const edit=await loadRidContext('Rize saat 16:00 hava durumu');
 assert.match(edit!,/16:00/);
 const unavailable=await loadRidContext('Uydurulmuşşehir hava durumu');
 assert.match(unavailable!,/verisi alınamadı/);
 const before=asked.length;
 for(const question of ['Yağmur yağar mı?', 'Yağmur yağacak mı?', 'Rüzgâr esecek mi?', 'Bugün hava nasıl?']){
  assert.equal(await loadRidContext(question),null, question);
 }
 assert.equal(asked.length,before,'A short weather question without a place must not trigger geocoding');
 assert.equal(await loadRidContext('Motosiklette kırmızı yağ basıncı ışığı'),null);
 assert.match((await loadRidContext('Rize yöresel yemekleri nelerdir?'))!,/pepeçura/i);
 assert.match((await loadRidContext('Trabzon gezilecek yerler'))!,/Sümela/);
 assert.match((await loadRidContext('Gaziantep’te ne yenir?'))!,/Antep Baklavası/);
 assert.match((await loadRidContext('Iğdır’da gezilecek yerler'))!,/Ağrı Dağı/);
 assert.equal(asked.length,before);
 const respond=createRidGeminiLoader({RID_GEMINI_ENABLED:'free-project-verified',RID_GEMINI_API_KEY:'AQ.synthetic-only-key-for-tests'},async (input,init)=>{
   assert.equal(new URL(String(input)).origin,'https://generativelanguage.googleapis.com');
   const body=JSON.parse(String(init?.body));
   assert.deepEqual(body.contents,[{role:'user',parts:[{text:'Trabzon → Rize'}]}]);
   assert.match(body.systemInstruction.parts[1].text,/OpenStreetMap/);
   assert.doesNotMatch(body.systemInstruction.parts[1].text,/41\.025|40\.517/);
   assert.match(body.systemInstruction.parts[0].text,/Fren veya direksiyon kaybı/);
   assert(!body.tools);
   return Response.json({candidates:[{finishReason:'STOP',content:{role:'model',parts:[{text:'Örnek rota cevabı'}]}}]});
 },loadRidContext);
 assert.equal(await respond!('Trabzon → Rize'),'Örnek rota cevabı');
 console.log('PASS: natural route, clock, hourly city/day forecast, scoped data, official guide and cuisine, failed lookup, Gemini injection.');
}finally{globalThis.fetch=original;}
