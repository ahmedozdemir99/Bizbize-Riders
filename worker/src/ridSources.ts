import {ridCities} from './ridCities';
const trips='https://goturkiye.com/tr/';
const kgmBulletin='https://www.kgm.gov.tr/Sayfalar/KGM/SiteTr/YolDanisma/GunlukYolDurumuBulteni.aspx';
export const foldRid=(value:string)=>value.replace(/[İI]/g,c=>c==='İ'?'i':'ı').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
const entityNames:Record<string,string>={amp:'&',nbsp:' ',apos:"'",quot:'"',ndash:'–',mdash:'—',rsquo:'’'};
function plain(raw:string){
 return raw.replace(/<[^>]+>/g,' ').replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,(_,id:string)=>{
  if(id[0]!=='#')return entityNames[id.toLowerCase()]??' ';
  const numeric=id[1].toLowerCase()==='x'?parseInt(id.slice(2),16):parseInt(id.slice(1),10);
  return numeric>31&&numeric<=0x10ffff&&!(numeric>=0xd800&&numeric<=0xdfff)?String.fromCodePoint(numeric):' ';
 }).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
}
async function boundedText(url:string,signal:AbortSignal,max:number){
 const response=await globalThis.fetch(url,{credentials:'omit',redirect:'manual',signal});
 if(!response.ok||!response.body||Number(response.headers.get('content-length')||0)>max)return '';
 const decode=new TextDecoder();
 const reader=response.body.getReader();
 let result='',length=0;
 while(true){
  const next=await reader.read();
  if(next.done)break;
  length+=next.value.length;
  if(length>max){await reader.cancel();return '';}
  result+=decode.decode(next.value,{stream:true});
 }
 return result+decode.decode();
}
export function findRidCities(query:string){
 const text=foldRid(query);
 return ridCities.flatMap(city=>{
  const name=foldRid(city[0]);
  const match=new RegExp('(?:^|[^a-z])('+name+")(?:['’]?(?:de|da|te|ta|den|dan|ten|tan|nin|nın|nun|nün|ye|ya|e|a))?(?=$|[^a-z])",'u').exec(text);
  return match?[{city,at:match.index}]:[];
 }).sort((a,b)=>a.at-b.at).map(x=>x.city);
}
export async function loadRidCityGuide(query:string,food:boolean,signal:AbortSignal){
 const results=await Promise.all(findRidCities(query).slice(0,2).map(async ([city,slug])=>{
  const base=trips+slug,url=base+(food?'/tat':'/gor');
  const html=await boundedText(url,signal,1_400_000).catch(()=>'');
  if(!html)return city+' için GoTürkiye il sayfası: '+base+' (ayrıntı sayfası bu sorguda doğrulanmadı).';
  const matches=html.matchAll(/<p(?:\s[^>]*)?>\s*<span[^>]*>\s*<strong[^>]*>([^<]{2,85})<\/strong>\s*<\/span>\s*<\/p>/gi);
  // Names only, not copied long descriptions; source page is cited for detail.
  const names=[...new Set([...matches].map(m=>plain(m[1])).filter(n=>/^\p{Lu}[\p{L}\p{M} .’'()-]{2,65}$/u.test(n)&&n.split(/\s/).length<=5))].slice(0,8);
  return city+' GoTürkiye '+(food?'mutfak':'gezi')+' kaynağı: '+url+(names.length?'. Kaynak sayfadaki başlıklar: '+names.join(', ')+'.':' (sayfa açıldı; okunabilir başlık bulunmadı).');
 }));
 return results.length?results.join('\n'):null;
}
export function parseRidKgm(html:string,places:string[]){
 const block=html.match(/<h2[^>]*>\s*Yol Durum Bülteni\s*<\/h2>[\s\S]{0,450}?<h5[^>]*>\s*(\d{2}\.\d{2}\.\d{4})\s*<\/h5>[\s\S]{0,600}?<table\b[^>]*>([\s\S]*?)<\/table>/i);
 if(!block||places.length!==2)return null;
 const [day,month,year]=block[1].split('.').map(Number);
 const age=Date.now()-(Date.UTC(year,month-1,day)-10800000);
 if(age<0||age>2*86400000)return null;
 const placeTokens=places.map(p=>foldRid(p).split(',')[0].trim());
 if(placeTokens[0]===placeTokens[1]||placeTokens.some(p=>p.length<2||!/^[-a-z ]+$/.test(p)))return null;
 const rows=[...block[2].matchAll(/<tr\b[^>]*>\s*<th\b[^>]*>\s*\d+\s*<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
   .map(m=>plain(m[1]));
 if(!rows.length)return null;
 const matched=rows.filter(row=>{
  const road=foldRid(row.slice(0,110));
  return placeTokens.every(p=>new RegExp('(?:^|[^a-z])'+p+'(?=$|[^a-z])','u').test(road));
 }).slice(0,2);
 return 'KGM '+block[1]+' tarihli Yol Durum Bülteni: '+(matched.length?
   'İki yer adıyla eşleşen yol kaydı (yönü ve kesimi koruyarak özetle): '+matched.map(r=>r.slice(0,700)).join(' '):
   'İki yer adıyla eşleşen kayıt bulunmadı. Bu, yolun açık olduğuna dair kanıt değil.')+' Kaynak: '+kgmBulletin;
}
export async function loadRidKgm(places:string[],signal:AbortSignal){
 const html=await boundedText(kgmBulletin,signal,550_000).catch(()=>'');
 return parseRidKgm(html,places);
}
