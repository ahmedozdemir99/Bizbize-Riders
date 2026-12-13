import {convoyViewport,districtOutline,loadConvoyDistricts,visibleDistricts,type MapDistrict} from '../services/convoyMapGeometry';
import {isRidersAndroid,ridersAndroid} from '../services/androidPush';
import {useEffect,useId,useMemo,useRef,useState,type MouseEvent} from 'react';
import {ExternalLink,MapPin,Radio} from 'lucide-react';
import {mapForPilotLocation,type PilotLocation} from '../services/pilotLocation';

export function validPilotPreviewPoint(point:PilotLocation){
 return Number.isFinite(point.latitude)&&Number.isFinite(point.longitude)&&Math.abs(point.latitude)<=90&&Math.abs(point.longitude)<=180;
}
export function openNativePilotMap(event:MouseEvent<HTMLAnchorElement>,point:PilotLocation){
 if(!isRidersAndroid()||event.defaultPrevented||!validPilotPreviewPoint(point))return;
 const href=event.currentTarget.href;
 event.preventDefault();
 void ridersAndroid.openRoadMap({latitude:point.latitude,longitude:point.longitude})
  .catch(()=>window.location.assign(href));
}
/** Coordinates are passed to Google only when the user taps the link. */
export function PilotGoogleMapLink({location,compact=false}:{location:PilotLocation;compact?:boolean}) {
 if(!validPilotPreviewPoint(location))return null;
 return <a className={'flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-[#566987] bg-[#192d45] px-2.5 font-semibold text-[#e9f7ff] '+(compact?'text-xs':'text-sm')}
   aria-label="Google Maps’te aç" onClick={event=>openNativePilotMap(event,location)}
   href={mapForPilotLocation(location)} target={isRidersAndroid()?undefined:'_blank'} rel="noopener noreferrer" referrerPolicy="no-referrer">
   <MapPin size={17} className="shrink-0 text-[#a9ead8]" aria-hidden="true"/>
   <span>Google Maps’te aç</span><ExternalLink size={14} className="ml-auto shrink-0" aria-hidden="true"/>
 </a>;
}

function contains(ring:number[],x:number,y:number){
 let found=false;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
   if((ring[i+1]>y)!==(ring[j+1]>y)&&x<(ring[j]-ring[i])*(y-ring[i+1])/(ring[j+1]-ring[i+1])+ring[i])found=!found;
 }
 return found;
}
/** Offline district geometry. No location or map request leaves this app until a link is tapped. */
export function PilotFreeMapPreview({location,live=false}:{location:PilotLocation;live?:boolean}){
 const id=useId(),root=useRef<HTMLDivElement>(null);
 const [districts,setDistricts]=useState<MapDistrict[]|null>(null);
 const {latitude,longitude}=location;
 const valid=validPilotPreviewPoint(location);
 useEffect(()=>{
   const node=root.current;
   if(!valid||!node)return;
   let active=true;
   const load=()=>void loadConvoyDistricts().then(data=>{if(active)setDistricts(data);}).catch(()=>{if(active)setDistricts([]);});
   const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
     if(entries.some(entry=>entry.isIntersecting)){observer?.disconnect();load();}
   },{rootMargin:'100px'}):null;
   if(observer)observer.observe(node);else load();
   return()=>{active=false;observer?.disconnect();};
 },[valid]);
 const view=useMemo(()=>convoyViewport([{latitude,longitude}],.73,{latitude,longitude}),[latitude,longitude]);
 const shapes=useMemo(()=>valid&&districts?visibleDistricts(districts,view).map(d=>({id:d.id,path:districtOutline(d,view)})):[],[valid,districts,view]);
 const place=useMemo(()=>districts?.find(d=>{
   const [w,s,e,n]=d.bounds;
   return longitude>=w&&longitude<=e&&latitude>=s&&latitude<=n&&d.rings.reduce((inside,ring)=>inside!==contains(ring,longitude,latitude),false);
 })?.name,[districts,latitude,longitude]);
 if(!valid)return null;
 const pin=live?'#a1eaff':'#a4efcf',title=live?'Canlı konum haritası':'Paylaşılan konum haritası';
 return <div ref={root} className={(live?'w-40 shrink-0 sm:w-52':'w-64')+' max-w-full overflow-hidden rounded-xl border border-[#58748b] bg-[#182c3e]'}>
   <a className="relative block focus-visible:outline-2 focus-visible:outline-inset" aria-label="Google Maps’te aç"
     onClick={event=>openNativePilotMap(event,location)} href={mapForPilotLocation(location)} target={isRidersAndroid()?undefined:'_blank'}
     rel="noopener noreferrer" referrerPolicy="no-referrer">
    <svg role="img" aria-label={place?title+' · '+place:title} viewBox="0 54 400 182" className="block h-auto w-full">
      <defs><pattern id={id+'grid'} width="35" height="35" patternUnits="userSpaceOnUse">
       <path d="M35 0H0V35" fill="none" stroke="#466773" strokeWidth=".9"/>
      </pattern></defs>
      <rect width="400" height="290" fill="#142b3d"/><rect width="400" height="290" fill={`url(#${id}grid)`}/>
      {shapes.map(shape=><path key={shape.id} d={shape.path} fill="#2b4e4c" fillRule="evenodd" stroke="#799a93" strokeWidth="1.1"/>)}
      <path d="M200 54v182M0 145h400" stroke="#9cd4c5" opacity=".32" strokeWidth="1" strokeDasharray="4 4"/>
      <circle cx="200" cy="145" r="22" fill={pin} opacity=".29"/>
      <path d="M200 149c-10 0-16-8-16-16a16 16 0 1132 0c0 8-7 16-16 23Z" fill={pin} stroke="#16334b" strokeWidth="2.8"/>
      <circle cx="200" cy="133" r="4.5" fill="#16334b"/>
      <text x="370" y="78" textAnchor="middle" fill="#d2ece8" fontSize="12" fontWeight="600">K</text>
    </svg>
    <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-[#152635] px-1.5 py-1 text-[10px] font-semibold text-[#eafff5]"><ExternalLink size={12} aria-hidden="true"/>Google Maps’te aç</span>
   </a>
   <div className="px-2 py-1 text-[10px] text-[#c8dcec]">
    {place?place+' · Yaklaşık ilçe sınırı':districts===null?'Harita altlığı yükleniyor…':'Konum işareti'}
    {shapes.length>0&&<> · <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></>}
   </div>
 </div>;
}

export function PilotSharedLiveLocation({location,senderName,updatedAt,expiresAt,accuracy}:{
 location:PilotLocation;senderName:string;updatedAt:string;expiresAt:string;accuracy?:number|null;
}) {
 const [now,setNow]=useState(Date.now);
 const expiry=Date.parse(expiresAt),updated=Date.parse(updatedAt);
 useEffect(()=>{
  const tick=()=>setNow(Date.now());
  tick();
  if(!Number.isFinite(expiry)||expiry<=Date.now())return;
  const interval=window.setInterval(tick,5000);
  const finish=window.setTimeout(tick,Math.min(2147483647,Math.max(1,expiry-Date.now()+25)));
  document.addEventListener('visibilitychange',tick);
  return()=>{window.clearInterval(interval);window.clearTimeout(finish);document.removeEventListener('visibilitychange',tick);};
 },[expiry]);
 if(!Number.isFinite(expiry)||expiry<=Math.max(now,Date.now())||!validPilotPreviewPoint(location))return null;
 const age=Number.isFinite(updated)?Math.max(0,Math.floor((now-updated)/1000)):null;
 const freshness=age===null?'Güncelleme zamanı bilinmiyor':age<10?'Şimdi güncellendi':age<60?age+' sn önce güncellendi':Math.floor(age/60)+' dk önce güncellendi';
 return <aside aria-label="Paylaşılan canlı konum" className="flex max-w-full flex-wrap items-center gap-2 border-b border-[#303c53] px-3 py-2">
  <PilotFreeMapPreview location={location} live/>
  <div className="min-w-0 flex-1 space-y-1">
   <p className="inline-flex items-center gap-1.5 text-sm font-semibold"><Radio size={15} className="text-[#b0e5ff]" aria-hidden="true"/>{age!==null&&age<40?'Canlı konum':'Son konum'}</p>
   <p className="break-words text-xs text-[#d5e4f2]">{senderName} · {freshness}{typeof accuracy==='number'&&accuracy>0&&Number.isFinite(accuracy)?' · ±'+Math.round(accuracy)+' m':''}</p>
  </div>
 </aside>;
}

