import {assessRideWeather,weatherLabel,type RouteForecast,type RouteReading} from './routeWeather';

export type KaskIntent =
 | {type:'weather';place:string;at:number}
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
export function identifyKaskIntent(input:string,now=Date.now()):KaskIntent {
 const text=cleanup(input.replace(/[’‘]/g,"'"));
 const simple=normalize(text);
 if(/\b(trafik|kapali|kapanma|yol calismasi|yol acik)\b/.test(simple)&&!/[→>]/.test(simple))return {type:'traffic'};
 const hour=simple.match(/\b(\d{1,2})\s*saat\s*sonra\b/);
 if((hour&&Number(hour[1])>24)||/\b(haftaya|gelecek hafta|obur gun)\b/.test(simple))return {type:'unsupportedTime'};
 const offset=hour?Number(hour[1]):/\byarin\b/.test(simple)?24:0;
 const at=now+offset*3600000;
 const query=cleanup(text.replace(/\b(\d{1,2})\s*saat\s*sonra\b/ig,'').replace(/(^|\s)(yarın|bugün|şimdi)(?=\s|$)/ig,' ').trim());
 const route=cleanup(query.replace(/^rota\s*[: ]\s*/i,'').replace(/\s+(rota(sı)?|güzergâh(ı)?|güzergah(ı)?|güzergâhta hava nasıl|kaç km|ne kadar sürer|yol durumu|yol nasıl|hava nasıl|nasıl)$/i,''));
 const arrows=route.split(/\s*(?:→|->|>)\s*|\s+[–—-]\s+/).map(cleanup);
 const suffix=route.match(/^(.+?)\s*'(?:dan|den|tan|ten)\s+(.+?)\s*'(?:ye|ya|e|a)(?:\s.*)?$/i);
 // Turkish voice engines vary on apostrophes and spaces. Keep the suffix-free
 // "A → B" syntax as the exact, accessible fallback for unusual place names.
 const spoken=route.match(/^(.+?)(?:dan|den|tan|ten)\s+(.+?)(?:ye|ya|e|a)$/i);
 const haveRoute=arrows.length>1?arrows:suffix?[suffix[1],suffix[2]].map(cleanup):spoken&&/rota|yol|km|sur(er|us)|den |dan |ten |tan /.test(simple)?[spoken[1],spoken[2]].map(cleanup):[];
 if(haveRoute.length>=2&&haveRoute.length<=3&&haveRoute.every(x=>x.length>=2&&x.length<=70))return {type:'route',stops:haveRoute,at};
 const townExtended=query.match(/^(.*?)\s*'(?:da|de|ta|te)\s+(?:hava(?: durumu)?|yağmur|yağış|rüzgâr|rüzgar|sıcaklık)(?:\s.*)?$/i);
 const townPrefix=query.match(/^(?:hava(?: durumu)?|yağmur|yağış|rüzgâr|rüzgar|sıcaklık)\s*[: ]\s*(.+)$/i);
 const townSuffix=query.match(/^(.+?)\s+(?:hava(?: durumu)?|yağmur|yağış|rüzgâr|rüzgar|sıcaklık)(?:\s.*)?$/i);
 const location=cleanup(townExtended?.[1]??townPrefix?.[1]??townSuffix?.[1]??'').replace(/\s+nasıl$/i,'');
 if(location.length>=2&&location.length<=70&&!/^(nasil|var mi|ne kadar|ne durumda|kac derece|ne|guclu mu|yagacak mi)$/.test(normalize(location)))return {type:'weather',place:location,at};
 if(/\b(ruzgar|hamle|firtina)\b/.test(simple))return {type:'followup',topic:'wind'};
 if(/\b(yagis|yagmur|kar)\b/.test(simple))return {type:'followup',topic:'rain'};
 if(/\b(sicaklik|derece|soguk)\b/.test(simple))return {type:'followup',topic:'temperature'};
 if(/\b(detay|baska|ilce|durum|risk)\b/.test(simple))return {type:'followup',topic:'details'};
 return {type:'help'};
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
