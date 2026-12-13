import {assessRideWeather,weatherLabel,type RouteForecast,type RouteReading} from './routeWeather';

export type KaskIntent =
 | {type:'weather'|'destination';place:string;at:number}
 | {type:'route';stops:string[];at:number}
 | {type:'followup';topic:'wind'|'rain'|'temperature'|'details'}
 | {type:'help'|'traffic'|'unsupportedTime'};
export type KaskContext={type:'place';data:RouteReading}|{type:'route';data:RouteForecast};
const noTraffic='Canlı trafik, yol çalışması, kapanma ve yol zemini bilgisine erişimim yok.';
const routeUse='Rota, OpenStreetMap kara yolu verisine göre yaklaşık. Trafik, kapanma ve yol zemini ölçülmez.';
const weatherUse='Open-Meteo model tahmini; yolun gerçek durumu değildir.';
const nf=new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1});
const dat=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',weekday:'short',hour:'2-digit',minute:'2-digit'});
const normalize=(s:string)=>s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
const cleanup=(s:string)=>s.trim().replace(/[?!.;, ]+$/,'').trim();
const hrs=(m:number)=>((m>=60?Math.floor(m/60)+' saat':'')+(m%60?' '+m%60+' dakika':m<60?' 0 dakika':'')).trim();
const fmt=(v:number|null,unit:string)=>v===null?'veri yok':nf.format(v)+' '+unit;
const turkeyProvinces=new Set(('Adana Adıyaman Afyonkarahisar Ağrı Aksaray Amasya Ankara Antalya Ardahan Artvin Aydın Balıkesir Bartın Batman Bayburt Bilecik Bingöl Bitlis Bolu Burdur Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Düzce Edirne Elazığ Erzincan Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkâri Hatay Iğdır Isparta İstanbul İzmir Kahramanmaraş Karabük Karaman Kars Kastamonu Kayseri Kırıkkale Kırklareli Kırşehir Kilis Kocaeli Konya Kütahya Malatya Manisa Mardin Mersin Muğla Muş Nevşehir Niğde Ordu Osmaniye Rize Sakarya Samsun Siirt Sinop Sivas Şanlıurfa Şırnak Tekirdağ Tokat Trabzon Tunceli Uşak Van Yalova Yozgat Zonguldak').split(' ').map(s=>normalize(s).replaceAll('â','a')));
export const ridRoadRequest=(input:string)=>/\b(?:trafik|yol durumu|yol calismasi|yol acik|yol kapali|kapanma|rota|guzergah\w*|gidilir|gidebilir|gidelim|yola cikilir)\b/.test(normalize(input));
function weatherPlace(input:string){
 let place=input.replace(/\s+nasıl$/i,'');
 const scope=place.match(/^(.+?)\s+(?:(?:ve\s+)?(?:taraf[ıi](?:nda)?|taraflar[ıi](?:nda)?|civar[ıi](?:nda)?|[çc]evresinde|[çc]evresi|b[öo]lgesinde|b[öo]lgesi))$/iu);
 if(scope)place=cleanup(scope[1]).replace(/'(?:n[ıiuü]n|[ıiuü]n)$/iu,'');
 // Voice recognition frequently omits the apostrophe in a province's locative case.
 const locative=place.match(/^(.+?)(?:da|de|ta|te)$/iu)?.[1];
 if(locative&&turkeyProvinces.has(normalize(locative)))return locative;
 return place;
}
const validPlace=(s:string)=>s.length>=2&&s.length<=70&&/^[\p{L}][\p{L}\p{M}\d .,'’-]*$/u.test(s);
function departureName(input:string){
 return cleanup(input).replace(/\s*'\s*(?:dan|den|tan|ten)$/iu,'').replace(/\s+(?:dan|den|tan|ten)$/iu,'');
}
function destinationName(input:string,requiresDative=false){
 const raw=cleanup(input);
 const explicit=raw.match(/^(.+?)(?:\s*'\s*|\s+)(?:ye|ya|e|a)$/iu);
 if(explicit)return cleanup(explicit[1]);
 if(turkeyProvinces.has(normalize(raw)))return raw;
 const folded=normalize(raw);
 // Bare names like Konya are protected above; recover ordinary speech such as
 // “Rizeye” or “Trabzona” only when the word form supports it.
 const suffix=folded.endsWith('ye')||folded.endsWith('ya')?2:/[^aeiou]([ea])$/.test(folded)?1:0;
 const base=suffix?raw.slice(0,-suffix):raw;
 if(suffix&&(requiresDative||turkeyProvinces.has(normalize(base))))return base;
 return raw;
}
const travelVerb=/(?:gidilir mi|gidilir|gitmek (?:mantıklı mı|uygun mu)|gitsem olur mu|gitsem mi|gidelim mi|gidebilir miyim|gidebilir miyiz|gider miyim|gider miyiz|yola çıkılır mı|ulaşabilir miyim|sürülür mü)(?:$|\s)/iu;
function destinationQuestion(input:string){
 const match=travelVerb.exec(input);
 if(!match)return '';
 const before=cleanup(input.slice(0,match.index).replace(/^(?:peki|acaba|sence)\s+/iu,'').replace(/\s+(?:motorla|motosikletle|arabayla|otomobille|araçla|için|doğru)$/iu,''));
 if(before&&validPlace(before)&&!(/\b(?:yol|hava|ne|nereye|nasıl)\b/iu.test(before)))return destinationName(before);
 const after=cleanup(input.slice(match.index+match[0].length));
 return validPlace(after)&&after.split(/\s+/).length<=3?destinationName(after):'';
}
export function identifyRidDeparture(input:string):string|null{
 let text=cleanup(input.replace(/[’‘]/g,"'").replace(/^(?:çıkış noktam|başlangıç|kalkış)\s*[:]?\s*/iu,'')
  .replace(/\s+(?:çıkacağım|çıkıyorum|çıkıyoruz|hareket edeceğim|hareket ediyorum|hareket ediyoruz|başlayacağım)$/iu,''));
 const explicit=text.match(/^(.+?)(?:\s*'\s*|\s+)(?:dan|den|tan|ten)$/iu);
 if(explicit)text=departureName(text);
 else if(/(?:dan|den|tan|ten)$/iu.test(text)&&!turkeyProvinces.has(normalize(text)))text=text.slice(0,-3).trim();
 if(!validPlace(text)||text.split(/\s+/).length>4||/\b(?:hava|yagmur|ruzgar|saat|neden|nasil|evet|hayir|tamam|bilmem|trafik|kapat|iptal|vazgec|bir sey)\b/.test(normalize(text)))return null;
 return text;
}
export function identifyKaskIntent(input:string,now=Date.now()):KaskIntent {
 const text=cleanup(input.replace(/[’‘]/g,"'"));
 const simple=normalize(text);
 const traffic=/\b(trafik|kapali|kapanma|yol calismasi|yol acik)\b/.test(simple)&&!/[→>]/.test(simple);
 const hour=simple.match(/\b(\d{1,2})\s*saat\s*sonra\b/);
 if((hour&&Number(hour[1])>24)||/\b(haftaya|gelecek hafta|obur gun)\b/.test(simple))return {type:'unsupportedTime'};
 const offset=hour?Number(hour[1]):/\byarin\b/.test(simple)?24:0;
 const at=now+offset*3600000;
 const query=cleanup(text.replace(/\b(\d{1,2})\s*saat\s*sonra\b/ig,'').replace(/(^|\s)(yarın|bugün|şimdi|şu an(?:da)?)(?=\s|$)/ig,' ').trim());
 const route=cleanup(query.replace(/^rota\s*[: ]\s*/i,'').replace(/\s+(rota(sı)?|güzergâh(ı)?|güzergah(ı)?|güzergâhta hava nasıl|kaç km|ne kadar sürer|yol durumu|yol nasıl|hava nasıl|nasıl)$/i,''));
 const arrows=route.split(/\s*(?:→|->|>)\s*|\s+[–—-]\s+/).map(cleanup);
 const suffix=route.match(/^(.+?)\s*'(?:dan|den|tan|ten)\s+(.+?)\s*'(?:ye|ya|e|a)(?:\s.*)?$/i);
 // Turkish voice engines vary on apostrophes and spaces. Keep the suffix-free
 // "A → B" syntax as the exact, accessible fallback for unusual place names.
 const spoken=route.match(/^(.+?)(?:dan|den|tan|ten)\s+(.+?)(?:ye|ya|e|a)$/i);
 const travel=travelVerb.exec(route);
 const naturalRoute=travel?route.slice(0,travel.index).match(/^(.+?)\s*'?\s*(?:dan|den|tan|ten)\s+(.+?)\s*$/iu):null;
 const haveRoute=arrows.length>1?arrows:suffix?[suffix[1],suffix[2]].map(cleanup):naturalRoute?[cleanup(naturalRoute[1]),destinationName(naturalRoute[2],true)]:spoken&&/rota|yol|km|sur(er|us)|den |dan |ten |tan /.test(simple)?[spoken[1],spoken[2]].map(cleanup):[];
 if(haveRoute.length>=2&&haveRoute.length<=3&&haveRoute.every(validPlace))return {type:'route',stops:haveRoute,at};
 const roadPlace=query.match(/^(.+?)\s+yol(?:un)?\s+durumu(?:\s+(?:ne|nasıl|ver))?$/iu);
 const destination=destinationQuestion(query)||(roadPlace&&!/\b(hava|yagmur|ruzgar|nasil|sicaklik)\b/.test(normalize(roadPlace[1]))?destinationName(weatherPlace(roadPlace[1])):'');
 if(validPlace(destination))return {type:'destination',place:destination,at};
 const townExtended=query.match(/^(.*?)\s*'(?:da|de|ta|te)\s+(?:hava(?: durumu)?|yağmur|yağış|rüzgâr|rüzgar|sıcaklık)(?:\s.*)?$/i);
 const townPrefix=query.match(/^(?:hava(?: durumu)?|yağmur|yağış|rüzgâr|rüzgar|sıcaklık)\s*[: ]\s*(.+)$/i);
 const townSuffix=query.match(/^(.+?)\s+(?:hava(?: durumu)?|yağmur|yağış|rüzgâr|rüzgar|sıcaklık)(?:\s.*)?$/i);
 const location=weatherPlace(cleanup(townExtended?.[1]??townPrefix?.[1]??townSuffix?.[1]??''));
 if(location.length>=2&&location.length<=70&&!/^(nasil|var mi|ne kadar|ne durumda|kac derece|ne|guclu mu|yagacak mi)$/.test(normalize(location)))return {type:'weather',place:location,at};
 if(traffic)return {type:'traffic'};
 if(/\b(ruzgar|hamle|firtina)\b/.test(simple))return {type:'followup',topic:'wind'};
 if(/\b(yagis|yagmur|kar)\b/.test(simple))return {type:'followup',topic:'rain'};
 if(/\b(sicaklik|derece|soguk)\b/.test(simple))return {type:'followup',topic:'temperature'};
 if(/\b(detay|baska|ilce|durum|risk)\b/.test(simple))return {type:'followup',topic:'details'};
 return {type:'help'};
}
export type RidMissingOrigin={destination:string;timePhrase:string};
export function ridMissingOrigin(prompt:string):RidMissingOrigin|null{
 if(!ridRoadRequest(prompt))return null;
 const clock=prompt.match(/\bsaat\s+(?:[01]?\d|2[0-3])(?:[:.][0-5]\d)?(?:['’]?(?:de|da|te|ta))?(?=\s|[?!.]|$)/iu);
 const intent=identifyKaskIntent(clock?prompt.replace(clock[0],''):prompt);
 if(intent.type!=='weather'&&intent.type!=='destination')return null;
 const place=intent.place;
 if(!validPlace(place)||!/^[\p{L}][\p{L}\p{M} .,'’-]*$/u.test(place)||
  /\b(?:hava|nasil|neden|durumu|motor|araba|mahalle|sokak|cadde|konumum)\b/.test(normalize(place)))return null;
 const day=/\byarin\b/.test(normalize(prompt))?'yarın':/\bbugun\b/.test(normalize(prompt))?'bugün':'';
 const relative=prompt.match(/\b([0-9]{1,2})\s*saat\s*sonra\b/iu);
 const timePhrase=clock?[day,clock[0]].filter(Boolean).join(' '):relative?relative[0]:day;
 return {destination:place,timePhrase};
}
export function ridOriginFollowup(context:RidMissingOrigin|null,reply:string):string|null{
 if(!context)return null;
 const text=cleanup(reply);
 const explicit=/^(?:çıkış noktam|başlangıç|kalkış)\b/iu.test(text)||
   /(?:'|’)(?:dan|den|tan|ten)$/iu.test(text)||
   /\s+(?:çıkacağım|çıkıyorum|çıkıyoruz|hareket edeceğim|hareket ediyorum|hareket ediyoruz|başlayacağım)$/iu.test(text);
 if(!explicit&&!turkeyProvinces.has(normalize(text)))return null;
 const place=identifyRidDeparture(text);
 if(!place||/\b(?:mahalle\w*|sokak\w*|cadde\w*|evim\w*|isyeri\w*|adres\w*)\b/.test(normalize(place))||normalize(place)===normalize(context.destination))return null;
 return [context.timePhrase,place+' → '+context.destination].filter(Boolean).join(' ');
}

export const kaskHelp='İl veya ilçe için hava, iki nokta arasında rota tahmini verebilirim. Örneğin “Yomra, Trabzon hava durumu” ya da “Trabzon → Rize”. Ara durak için “Trabzon → Of → Rize” yazabilirsin.';
export const kaskTraffic=noTraffic+' Bir güzergâh yazarsan hava tahminini kontrol edebilirim.';
function risk(r:RouteReading){
 const risk=assessRideWeather(r);
 if(risk.reasons.length)return 'Tahminde: '+risk.reasons.join(', ')+'.';
 return risk.incomplete?'Hava verisinin bir bölümü eksik.':'';
}
export function kaskPlaceAnswer(r:RouteReading){
 return [
  r.name+' · '+dat.format(r.at)+' TSİ: '+weatherLabel(r.code)+'.',
  'Sıcaklık '+fmt(r.temperature,'°C')+'. Rüzgâr '+fmt(r.wind,'km/sa')+', hamle '+fmt(r.gust,'km/sa')+'.',
  'Yağış olasılığı '+(r.rainChance===null?'veri yok':'yüzde '+nf.format(r.rainChance))+', tahmini yağış '+fmt(r.precipitation,'mm')+'.',
  risk(r),weatherUse,
 ].filter(Boolean).join(' ');
}
export function kaskRouteAnswer(f:RouteForecast,stops:string[]){
 const readings=f.readings;
 const concerning=readings.map(r=>({r,...assessRideWeather(r)})).filter(r=>r.reasons.length).sort((a,b)=>Number(b.level==='avoid')-Number(a.level==='avoid')).slice(0,3);
 return [
  stops.join(' → ')+' için yaklaşık '+fmt(f.distanceKm,'km')+' ve '+hrs(f.durationMinutes)+'.',
  f.byDistrict?'Tahmin güzergâhtaki ilçe geçişleri boyunca örneklendi.':'Tahmin örnek rota noktalarına ait; ilçe ayrımı alınamadı.',
  ...concerning.map(({r,reasons})=>r.name+': '+reasons.join(', ')+'.'),
  !concerning.length?'Sıcaklık, rüzgâr veya yağış detayını sorabilirsin.':'',routeUse,
 ].filter(Boolean).join(' ');
}
export function kaskFollowup(context:KaskContext|null,topic:Extract<KaskIntent,{type:'followup'}>['topic']){
 if(!context)return 'Önce bir yer ya da güzergâh yaz. Örnek: “Rize hava durumu” veya “Trabzon → Rize”.';
 const readings=context.type==='place'?[context.data]:context.data.readings;
 if(topic==='details')return readings.slice(0,4).map(kaskPlaceAnswer).join('\n')+(readings.length>4?'\nBu özet ilk dört geçişi gösterir. Tüm geçişler için Güzergâh hava tahmini kartına bak.':'');
 const items=readings.filter(r=>topic==='wind'?r.gust!==null||r.wind!==null:topic==='rain'?r.rainChance!==null||r.precipitation!==null:r.temperature!==null);
 if(!items.length)return 'Son sorgunda bu ayrıntı için veri yok.';
 if(topic==='temperature'){
  const values=items.flatMap(r=>r.temperature!==null?[r.temperature]:[]);
  return 'Tahmini sıcaklık '+(values.length===1||Math.min(...values)===Math.max(...values)?fmt(values[0],'°C'):fmt(Math.min(...values),'°C')+' ile '+fmt(Math.max(...values),'°C')+' arası')+'. '+weatherUse;
 }
 if(topic==='wind')return items.sort((a,b)=>(b.gust??b.wind??-1)-(a.gust??a.wind??-1)).slice(0,3).map(r=>r.name+': rüzgâr '+fmt(r.wind,'km/sa')+', hamle '+fmt(r.gust,'km/sa')+'.').join(' ')+' '+weatherUse;
 return items.sort((a,b)=>(b.rainChance??-1)-(a.rainChance??-1)).slice(0,3).map(r=>r.name+': yağış ihtimali '+(r.rainChance===null?'veri yok':'yüzde '+nf.format(r.rainChance))+', yağış miktarı '+fmt(r.precipitation,'mm')+'.').join(' ')+' '+weatherUse;
}
