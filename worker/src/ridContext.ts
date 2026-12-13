import {identifyKaskIntent,kaskPlaceAnswer,ridRoadRequest} from '../../src/services/kask';
import {assessRideWeather,getPlaceWeather,getPlaceWeatherWindow,getRouteForecast,weatherLabel,type RouteReading} from '../../src/services/routeWeather';
import {inferRidTopic,ridGuideAnswer} from '../../src/services/ridGuide';
import {findRidCities,loadRidCityGuide,loadRidKgm} from './ridSources';
import {provinceCenters} from './ridCities';
const findProvince=(value:string)=>{
 const name=Object.keys(provinceCenters).find(city=>fold(city)===fold(value.trim()));
 if(!name)return undefined;
 const [lat,lon]=provinceCenters[name];
 return {lat,lon,name};
};

const kgm='KGM Yol Bilgileri: https://yol.kgm.gov.tr/ · Alo 159.';
const limits='Canlı trafik, yol kapanması ve yol yüzeyi kontrol edilmedi.';
const meteo='Kaynak: Open-Meteo (https://open-meteo.com/), saatlik model tahmini; il merkezleri GeoNames. Resmî uyarı veya yol gözlemi değil.';
const when=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'short',timeStyle:'short'});
const riskLabels={avoid:'yüksek risk, ertelemeyi düşün',caution:'dikkat',unknown:'veri eksik',favorable:'tahminde belirgin hava riski saptanmadı'} as const;
const fold=(value:string)=>value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
const placeName=(s:string)=>/^[\p{L}][\p{L}\p{M} .,'’-]{1,69}$/u.test(s)&&
 !/\b(nasil|neden|olur|dusun|soyle|durumu|tahmini|araba|motosiklet|motor|benim|konumum|evim|isyerim|telefon|mahalle|sokak|cadde)\b/.test(fold(s));
const cleanLabel=(s:string)=>s.normalize('NFKC').replace(/[^\p{L}\p{M}\d .,°’'()–-]/gu,'').slice(0,85);
const measure=(n:number|null,unit:string)=>n===null?'yok':Math.round(n*10)/10+' '+unit;
function routeRow(reading:RouteReading){
 const risk=assessRideWeather(reading);
 return cleanLabel(reading.name)+' '+when.format(reading.at)+' TSİ; '+weatherLabel(reading.code)+
   '; sıcaklık '+measure(reading.temperature,'°C')+', rüzgâr '+measure(reading.wind,'km/sa')+' / hamle '+measure(reading.gust,'km/sa')+
   ', yağış '+measure(reading.rainChance,'%')+' / '+measure(reading.precipitation,'mm')+
   '; '+riskLabels[risk.level]+(risk.reasons.length?' ('+risk.reasons.join(', ')+')':'')+'.';
}

export async function loadRidContext(prompt:string):Promise<string|null>{
 const folded=fold(prompt);
 // Do not send complete questions to other services. Weather providers receive
 // only explicitly named Turkish places or their public town coordinates.
 const clock=prompt.match(/\bsaat\s+([01]?\d|2[0-3])(?:[:.]([0-5]\d))?(?:['’]?(?:de|da|te|ta))?(?=\s|[?!.]|$)/iu);
 const note=clock?prompt.replace(clock[0],''):prompt;
 const intent=identifyKaskIntent(note);
 const localDateStart=(at:number)=>Math.floor((at+10800000)/86400000)*86400000-10800000;
 if(clock&&'at' in intent)intent.at=localDateStart(intent.at)+Number(clock[1])*3600000+Number(clock[2]||0)*60000;
 const inferred=inferRidTopic(prompt,'auto');
 const topic=/\b(ne yenir|yoresel yemek|mutfak|gurme|tatlisi|tarifi|neyi meshur|nesi meshur|yemekleri)\b/.test(folded)?'food':
  inferred==='auto'&&/\b(gezilecek|neresi gezilir|gezilir|sehir rehberi|tarihi|muzeler|gezi|gidilecek yer)\b/.test(folded)?'local':inferred;
 const travelWords=/\b(hava|rota|guzergah|yagis|yagmur|ruzgar|sicaklik|yol|gidilir|gitsem|gidelim|gidebilir|surus)\b/.test(folded)||/→|->/.test(prompt);
 if(intent.type==='weather'&&/^(?:(?:yagmur|kar)\s+)?(?:yagar|yagacak|yagiyor|esecek|esiyor|olur|olacak|oluyor)\s+mi$|^(?:var mi|ne zaman|ne kadar|kac derece|nasil|durumu)$/u.test(fold(intent.place))){
  // A short spoken weather question can be misread by the generic place parser.
  // Never forward a weather predicate as a geocoding/place query.
  return null;
 }
 if((intent.type==='route'||intent.type==='weather'||intent.type==='destination')&&travelWords){
  const names=intent.type==='route'?intent.stops:[intent.place];
  if(names.some(name=>!placeName(name)))return 'Doğrulanmış bir çıkış/varış adı bulunmadı; konum tahmin etme. '+limits+' '+kgm;
  const signal=AbortSignal.timeout(7000);
  const placePoint=intent.type==='route'?undefined:findProvince(intent.place);
  const roadWithoutOrigin=intent.type==='destination'||(intent.type==='weather'&&ridRoadRequest(prompt));
  const originNote=roadWithoutOrigin?' Bu yalnızca varış yerinin hava tahmini. Yol güzergâhı için çıkış ilçesini sor. '+kgm:'';
  const areaNote=placePoint?' Alan: '+cleanLabel(placePoint.name)+' il merkezi; çevre ilçeler için genelleme yapma.':'';

  try{
   if(intent.type==='route'){
    const [forecast,bulletin]=await Promise.all([
     getRouteForecast(names,intent.at,signal,{strictPlaces:true,sampleOnly:true,lookup:findProvince}).catch(()=>null),
     names.length===2?loadRidKgm(names,signal):Promise.resolve(null),
    ]);
    const routeNote=forecast?'OpenStreetMap sürüş rotası: '+Math.round(forecast.distanceKm)+' km, yaklaşık '+forecast.durationMinutes+
     ' dk (trafik hariç; örnek rota noktaları, ilçe sınırı değil). '+meteo+'\n'+forecast.readings.slice(0,6).map(routeRow).join('\n'):'Rota veya güzergâh hava tahmini alınamadı; uydurma.';
    return (bulletin||'Güncel KGM duyurusu alınamadı.')+'\nAnlık trafik ve yol yüzeyi ölçülmedi. '+kgm+'\n'+routeNote;
   }
   if(!clock&&!/\b\d{1,2}\s*saat\s*sonra\b/.test(folded)&&/\b(bugun|yarin)\b/.test(folded)){
    const start=localDateStart(intent.at);
    const now=Math.floor(Date.now()/3600000)*3600000;
    const hours=[...Array(24).keys()].map(h=>start+h*3600000).filter(t=>t>=now);
    const all=await getPlaceWeatherWindow(intent.place,hours,signal,true,placePoint);
    // Keep regular anchor hours plus the worst observed risk/strongest gusts.
    const sampled=new Set([all[0].at,all[all.length-1].at,...all.filter((_r,i)=>i%4===0).map(r=>r.at)]);
    const notable=[...all].sort((a,b)=>(b.rainChance??0)-(a.rainChance??0))[0];
    const gust=[...all].sort((a,b)=>(b.gust??0)-(a.gust??0))[0];
    sampled.add(notable.at);sampled.add(gust.at);
    return meteo+areaNote+' Aşağıdaki seçili saatler; sabit saatler ile en yüksek yağış olasılığı ve hamle saatleri. '+limits+'\n'+all.filter(r=>sampled.has(r.at)).map(routeRow).join('\n')+originNote;
   }
   const reading=await getPlaceWeather(intent.place,intent.at,signal,true,placePoint);
   return kaskPlaceAnswer({...reading,name:cleanLabel(reading.name)})+' '+meteo+areaNote+' '+limits+originNote;
  }catch{
   if(intent.type!=='route')return cleanLabel(placePoint?.name||intent.place)+' için hava verisi alınamadı. Hava değerleri uydurma.'+areaNote+' '+limits+(roadWithoutOrigin?' Yol güzergâhı için çıkış ilçesini sor. '+kgm:'');
   return 'Hava veya rota verisi alınamadı. Sonuç tahmin etme; gerekirse il/ilçe iste. '+limits+' '+kgm;
  }
 }
 if(intent.type==='traffic'){
  const cities=findRidCities(prompt);
  const detail=cities.length===2?await loadRidKgm(cities.map(c=>c[0]),AbortSignal.timeout(5000)):null;
  return (detail||'Sorudaki güzergâha ait resmî kayıt doğrulanmadı.')+' Anlık trafik ve yol yüzeyi ölçülmedi. '+kgm;
 }
 if(intent.type==='unsupportedTime'&&travelWords)return 'Bu sorgu için doğrulanmış tahmin yok. Şimdi, yarın veya önümüzdeki 24 saatten bir saat iste. '+limits+' '+kgm;

 // Selected public guide/catalogue facts only. Generic map searches that
 // embed user-entered text are not forwarded to the answer provider.
 if(topic==='food'&&/\b(rize|camlihemsin|laz boregi|pepecura)\b/.test(folded)){
  return 'Rize İl Kültür ve Turizm Müdürlüğü halk mutfağı kaydı (https://rize.ktb.gov.tr/TR-191577/halk-mutfagi.html): Muhlama, Laz böreği ve pepeçura Rize mutfak kültüründe yer alır. Laz böreği adına rağmen tatlıdır. Muhlama genelde mısır unu, tereyağı ve eriyen peynirle; pepeçura koyu renk üzüm suyuyla hazırlanır. Yöresel tarif ve adlandırmalar farklılık gösterebilir.';
 }
 if(topic==='local'||topic==='food'){
  const regional=/\b(trabzon|macka|yomra|sumela|uzungol|caykara|rize|camlihemsin|ayder|firtina|zil kale|karadeniz|kuymak|mihlama|hamsili pilav|hamsikoy|dible|karalahana)\b/.test(folded);
  if(!regional)return loadRidCityGuide(prompt,topic==='food',AbortSignal.timeout(5000));
  const guide=ridGuideAnswer(topic,prompt);
  const sources=(guide.links||[]).filter(l=>/^https:\/\/(?:www\.)?(?:goturkiye\.com|kulturportali\.gov\.tr|trabzon\.gov\.tr)\//.test(l.url));
  return sources.length?'Yöresel kaynak notu; soruya gerçekten ilgili olan ayrıntıları kullan. '+guide.text+' '+sources.map(l=>l.label+': '+l.url).join(' · '):loadRidCityGuide(prompt,topic==='food',AbortSignal.timeout(5000));
 }
 return null;
}
