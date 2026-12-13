import {traceDistricts} from './routeDistricts';
export type RoutePoint = {lat:number; lon:number; name:string};
export type RouteReading = {
  name:string; km:number; at:number; temperature:number|null; wind:number|null; gust:number|null;
  rainChance:number|null; precipitation:number|null; code:number|null; fromKm?:number; toKm?:number; enterAt?:number; exitAt?:number; districtKnown?:boolean;
};
export type RouteForecast = {distanceKm:number; durationMinutes:number; readings:RouteReading[]; byDistrict:boolean};
const GEOCODE='https://geocoding-api.open-meteo.com/v1/search';
const FORECAST='https://api.open-meteo.com/v1/forecast';
const ROUTE='https://routing.openstreetmap.de/routed-car/route/v1/driving/';
type Pair=[number,number];
let lastRouteRequest=0;
const norm=(s:string)=>s.trim().toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
const number=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
const rad=(a:number)=>a*Math.PI/180;
const km=(a:Pair,b:Pair)=>{
 const f=Math.sin(rad(b[1]-a[1])/2)**2+Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.sin(rad(b[0]-a[0])/2)**2;
 return 12742*Math.asin(Math.sqrt(Math.min(1,f)));
};
async function get(url:string, signal:AbortSignal){
 const response=await fetch(url,{signal,credentials:'omit'});
 if(!response.ok) throw new Error('Hizmete şu anda ulaşılamıyor. Biraz sonra tekrar dene.');
 return response.json();
}
async function place(input:string,signal:AbortSignal,strict=false):Promise<RoutePoint>{
 const [city,province]=input.split(',').map(part=>part.trim());
 const params=new URLSearchParams({name:city,count:'12',language:'tr',countryCode:'TR'});
 const data=await get(GEOCODE+'?'+params,signal);
 type Entry={name:string;admin1?:string;admin2?:string;country_code?:string;latitude:number;longitude:number};
 const options:Entry[]=Array.isArray(data?.results)?data.results.filter((p:Entry)=>p&&typeof p.name==='string'&&number(p.latitude)!==null&&number(p.longitude)!==null&&p.country_code==='TR'):[];
 const filtered=province?options.filter(p=>[p.admin1,p.admin2].some(x=>x&&norm(x)===norm(province))):options;
 const winner=filtered.find(p=>norm(p.name)===norm(city))??(strict?undefined:filtered[0]);
 if(!winner) throw new Error('“'+input+'” bulunamadı. İlçe, il biçiminde yazmayı dene.');
 return {lat:winner.latitude,lon:winner.longitude,name:winner.admin1&&norm(winner.admin1)!==norm(winner.name)?winner.name+', '+winner.admin1:winner.name};
}
function interpolate(line:Pair[],cumulative:number[],target:number):Pair{
 let lo=0,hi=cumulative.length-1;
 while(lo<hi){const mid=(lo+hi)>>1;if(cumulative[mid]<target)lo=mid+1;else hi=mid;}
 const i=lo;
 if(i===0||target>=cumulative[cumulative.length-1])return line[i];
 const part=(target-cumulative[i-1])/(cumulative[i]-cumulative[i-1]||1);
 return [line[i-1][0]+part*(line[i][0]-line[i-1][0]),line[i-1][1]+part*(line[i][1]-line[i-1][1])];
}
export async function getRouteForecast(inputs:string[], start:number, signal:AbortSignal, options:{strictPlaces?:boolean;sampleOnly?:boolean;lookup?:(name:string)=>RoutePoint|undefined}={}):Promise<RouteForecast>{
 if(inputs.length<2||inputs.length>3||inputs.some(p=>p.trim().length<2||p.length>70)) throw new Error('Başlangıç ve varış için il veya ilçe gir.');
 const points=await Promise.all(inputs.map(input=>options.lookup?.(input)??place(input,signal,options.strictPlaces)));
 const coordinates=points.map(p=>p.lon.toFixed(5)+','+p.lat.toFixed(5)).join(';');
 // The FOSSGIS public instance asks each client to stay under one request per second.
 const wait=Math.max(0,1100-(Date.now()-lastRouteRequest));
 if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
 signal.throwIfAborted();
 lastRouteRequest=Date.now();
 const route=await get(ROUTE+coordinates+'?overview=full&geometries=geojson&steps=false&generate_hints=false',signal);
 const primary=route?.routes?.[0];
 if(route?.code!=='Ok'||!primary||!Array.isArray(primary.geometry?.coordinates))throw new Error('Bu noktalar arasında bir kara yolu rotası bulunamadı.');
 const line:Pair[]=primary.geometry.coordinates.filter((p:Pair)=>Array.isArray(p)&&number(p[0])!==null&&number(p[1])!==null);
 const distance=number(primary.distance),seconds=number(primary.duration);
 if(line.length<2||!distance||!seconds)throw new Error('Farklı bir başlangıç ve varış noktası seç.');
 const cumulative=[0];
 for(let i=1;i<line.length;i++) cumulative.push(cumulative[i-1]+km(line[i-1],line[i]));
 const geometryLength=cumulative[cumulative.length-1];
 const legs=Array.isArray(primary.legs)?primary.legs:[];
 const stopKm=legs.length===2&&points.length===3?number(legs[0]?.distance):null;
 const stopSeconds=legs.length===2&&points.length===3?number(legs[0]?.duration):null;
 const via=(stopKm!==null&&stopSeconds!==null&&stopKm>0&&stopKm<distance)?{ratio:stopKm/distance,secs:stopSeconds,name:points[1].name,position:route.waypoints?.[1]?.location as Pair|undefined}:null;
 const timeAt=(ratio:number)=>{
  const secs=via?(ratio<via.ratio?via.secs*(ratio/via.ratio):via.secs+(seconds-via.secs)*(ratio-via.ratio)/(1-via.ratio)):seconds*ratio;
  return start+secs*1000;
 };
 const pointAt=(along:number)=>interpolate(line,cumulative,along);
 const districts=options.sampleOnly?[]:await traceDistricts(cumulative,pointAt,signal).catch(()=>{
  if(signal.aborted)throw new DOMException('Canceled','AbortError');
  return [];
 });
 const byDistrict=districts.some(d=>d.id!==null);
 type Sample={ratio:number;at:number;name:string;position:Pair;fromKm?:number;toKm?:number;enterAt?:number;exitAt?:number;districtKnown?:boolean};
 let samples:Sample[];
 if(byDistrict){
  samples=districts.map(d=>{
   const middle=(d.from+d.to)/2, ratio=middle/geometryLength;
   return {ratio,at:timeAt(ratio),name:d.name,position:pointAt(middle),fromKm:d.from*distance/geometryLength/1000,toKm:d.to*distance/geometryLength/1000,
     enterAt:timeAt(d.from/geometryLength),exitAt:timeAt(d.to/geometryLength),districtKnown:d.id!==null};
  });
 }else{
  const fractions=distance<30000?[0,.5,1]:distance<180000?[0,.25,.5,.75,1]:[0,1/6,2/6,3/6,4/6,5/6,1];
  samples=fractions.filter(f=>!via||f===0||f===1||Math.abs(via.ratio-f)>.055).map(ratio=>({
    ratio,at:timeAt(ratio),name:ratio===0?points[0].name:ratio===1?points[points.length-1].name:'Rotanın '+Math.round(distance*ratio/1000)+'. km’si',position:pointAt(geometryLength*ratio)
  }));
  if(via)samples.push({ratio:via.ratio,at:timeAt(via.ratio),name:via.name,position:via.position??pointAt(geometryLength*via.ratio)});
  samples.sort((a,b)=>a.ratio-b.ratio);
 }
 const hourly=['temperature_2m','wind_speed_10m','wind_gusts_10m','precipitation_probability','precipitation','weather_code'].join(',');
 const unique=[...new Map(samples.map(s=>[s.position.map(n=>n.toFixed(3)).join(','),s.position])).entries()];
 const byPoint=new Map<string,unknown>();
 const BATCH=12;
 for(let from=0;from<unique.length;from+=BATCH){
  const batch=unique.slice(from,from+BATCH);
  const query=new URLSearchParams({latitude:batch.map(([,p])=>p[1].toFixed(4)).join(','),longitude:batch.map(([,p])=>p[0].toFixed(4)).join(','),hourly,timezone:'GMT',timeformat:'unixtime',forecast_days:'3'});
  const response=await get(FORECAST+'?'+query,signal).catch(e=>{if(signal.aborted)throw e;return null;});
  const values=Array.isArray(response)?response:response&&batch.length===1?[response]:[];
  batch.forEach(([key],i)=>byPoint.set(key,values[i]??null));
 }
 const readings=samples.map(s=>{
  const hour=Math.floor(s.at/3600000)*3600;
  const data=(byPoint.get(s.position.map(n=>n.toFixed(3)).join(',')) as {hourly?:Record<string,unknown[]>}|null)?.hourly;
  const index=Array.isArray(data?.time)?data.time.indexOf(hour):-1;
  const measure=(field:string)=>index>=0?number(data?.[field]?.[index]):null;
  return {name:s.name,km:distance*s.ratio/1000,at:s.at,fromKm:s.fromKm,toKm:s.toKm,enterAt:s.enterAt,exitAt:s.exitAt,districtKnown:s.districtKnown,
    temperature:measure('temperature_2m'),wind:measure('wind_speed_10m'),gust:measure('wind_gusts_10m'),rainChance:measure('precipitation_probability'),precipitation:measure('precipitation'),code:measure('weather_code')};
 });
 if(readings.every(r=>r.temperature===null&&r.wind===null&&r.rainChance===null&&r.precipitation===null))throw new Error('Seçilen saatler için hava tahmini yok.');
 return {distanceKm:distance/1000,durationMinutes:Math.round(seconds/60),readings,byDistrict};
}
export function weatherLabel(code:number|null){
 if(code===null)return 'Tahmin yok';
 if(code>=95)return 'Gök gürültülü sağanak';
 if((code>=71&&code<=77)||code===85||code===86)return 'Kar';
 if(code>=80)return 'Sağanak';
 if(code===56||code===57||code===66||code===67)return 'Donan yağış';
 if(code>=51)return 'Yağmur / çisenti';
 if(code>=45)return 'Sis';
 if(code>0)return 'Bulutlu';
 return 'Açık';
}

export type RideWeatherLevel='avoid'|'caution'|'unknown'|'favorable';
export type RideWeatherRisk={level:RideWeatherLevel; reasons:string[]; incomplete:boolean};
export function assessRideWeather(r:RouteReading):RideWeatherRisk{
 const code=r.code??-1;
 const forecastWet=(r.precipitation??0)>=0.2||(code>=51&&code<=86)||(r.rainChance??0)>=50;
 const incomplete=[r.temperature,r.wind,r.gust,r.precipitation,r.rainChance,r.code].some(v=>v===null);
 const avoid:string[]=[], caution:string[]=[];
 // Conservative app rules for planning, not measured road conditions or official limits.
 if(code>=95)avoid.push('Gök gürültülü sağanak');
 if([56,57,66,67].includes(code))avoid.push('Donan yağış');
 if((code>=71&&code<=77)||code===85||code===86)avoid.push('Kar');
 if((r.temperature??Infinity)<=0&&forecastWet)avoid.push('Buzlanma riski');
 if((r.gust??0)>=60||(r.wind??0)>=45)avoid.push('Çok güçlü rüzgâr');
 else if((r.gust??0)>=40||(r.wind??0)>=25)caution.push('Güçlü rüzgâr hamlesi');
 if(code===65||code===82||(r.precipitation??0)>=7.5)avoid.push('Kuvvetli yağış');
 else if(forecastWet)caution.push('Yağış veya ıslak zemin riski');
 if(code===45||code===48)caution.push('Sis ve düşük görüş riski');
 if(!avoid.includes('Buzlanma riski')&&(r.temperature??Infinity)<=3)caution.push('Don riski');
 if(avoid.length)return{level:'avoid',reasons:[...avoid,...caution],incomplete};
 if(caution.length)return{level:'caution',reasons:caution,incomplete};
 return{level:incomplete?'unknown':'favorable',reasons:[],incomplete};
}

export async function getPlaceWeatherWindow(input:string,times:number[],signal:AbortSignal,strictPlace=false,publicPoint?:RoutePoint):Promise<RouteReading[]>{
 const point=publicPoint??await place(input,signal,strictPlace);
 const hourly='temperature_2m,wind_speed_10m,wind_gusts_10m,precipitation_probability,precipitation,weather_code';
 const query=new URLSearchParams({latitude:String(point.lat),longitude:String(point.lon),hourly,timezone:'GMT',timeformat:'unixtime',forecast_days:'3'});
 const data=(await get(FORECAST+'?'+query,signal))?.hourly as Record<string,unknown[]>|undefined;
 const readings=times.flatMap(at=>{
  const index=Array.isArray(data?.time)?data.time.indexOf(Math.floor(at/3600000)*3600):-1;
  if(index<0)return [];
  const measure=(field:string)=>number(data?.[field]?.[index]);
  const reading={name:point.name,at,km:0,temperature:measure('temperature_2m'),wind:measure('wind_speed_10m'),gust:measure('wind_gusts_10m'),rainChance:measure('precipitation_probability'),precipitation:measure('precipitation'),code:measure('weather_code')};
  return [reading.temperature,reading.wind,reading.gust,reading.rainChance,reading.precipitation,reading.code].every(v=>v===null)?[]:[reading];
 });
 if(!readings.length)throw new Error('Bu saat için hava tahmini bulunamadı.');
 return readings;
}

export async function getPlaceWeather(input:string,at:number,signal:AbortSignal,strictPlace=false,publicPoint?:RoutePoint):Promise<RouteReading>{
 return (await getPlaceWeatherWindow(input,[at],signal,strictPlace,publicPoint))[0];
}
