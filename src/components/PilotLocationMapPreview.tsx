import {isRidersAndroid} from '../services/androidPush';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {ExternalLink,Radio} from 'lucide-react';
import {convoyViewport,districtOutline,loadConvoyDistricts,visibleDistricts,type MapDistrict} from '../services/convoyMapGeometry';
import {mapForPilotLocation,type PilotLocation} from '../services/pilotLocation';

export function validPilotPreviewPoint(point:PilotLocation){
 return Number.isFinite(point.latitude)&&Number.isFinite(point.longitude)&&Math.abs(point.latitude)<=90&&Math.abs(point.longitude)<=180;
}
function inside(ring:number[],x:number,y:number){
 let found=false;
 for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
  if((ring[i+1]>y)!==(ring[j+1]>y)&&x<(ring[j]-ring[i])*(y-ring[i+1])/(ring[j+1]-ring[i+1])+ring[i])found=!found;
 }
 return found;
}
function currentDistrict(districts:MapDistrict[],point:PilotLocation){
 const x=point.longitude,y=point.latitude;
 return districts.find(d=>{
  const b=d.bounds;
  return x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]&&d.rings.reduce((v,r)=>inside(r,x,y)?!v:v,false);
 })?.name;
}

/** No third-party map calls: viewport and districts are rendered on this device.
 * Open the external map only after tapping its explicitly labelled link. */
export function PilotLocationMapPreview({location,mode='static',compact=false,showLink=true}:{location:PilotLocation;
 mode?:'static'|'live';compact?:boolean;showLink?:boolean}) {
 const id=useId(),ref=useRef<HTMLDivElement>(null);
 const [wanted,setWanted]=useState(false),[districts,setDistricts]=useState<MapDistrict[]|null>(null);
 const valid=validPilotPreviewPoint(location);
 const {latitude,longitude}=location;
 useEffect(()=>{
  const root=ref.current;
  if(!root||wanted||!valid)return;
  if(typeof IntersectionObserver==='undefined'){setWanted(true);return;}
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting)){observer.disconnect();setWanted(true);}
  },{rootMargin:'100px'});
  observer.observe(root);
  return()=>observer.disconnect();
 },[valid,wanted]);
 useEffect(()=>{
  if(!wanted)return;
  let active=true;
  void loadConvoyDistricts().then(data=>{if(active)setDistricts(data);}).catch(()=>{if(active)setDistricts([]);});
  return()=>{active=false;};
 },[wanted]);
 const view=useMemo(()=>convoyViewport([{latitude,longitude}],.73,{latitude,longitude}),[latitude,longitude]);
 const shapes=useMemo(()=>!districts||!valid?[]:visibleDistricts(districts,view).map(d=>({id:d.id,path:districtOutline(d,view)})),[districts,view,valid]);
 const place=useMemo(()=>districts?.length&&valid?currentDistrict(districts,{latitude,longitude}):undefined,[districts,latitude,longitude,valid]);
 if(!valid)return null;
 const mapTitle=mode==='live'?'Canlı konum haritası':'Paylaşılan konum haritası';
 const art=<svg role="img" aria-label={place?mapTitle+' · '+place:mapTitle} aria-describedby={id+'status'} viewBox="0 54 400 182" className="block h-auto w-full">
  <defs>
   <pattern id={id+'grid'} width="35" height="35" patternUnits="userSpaceOnUse"><path d="M35 0H0V35" fill="none" stroke="#466773" strokeWidth=".9"/></pattern>
  </defs>
  <rect width="400" height="290" fill="#142b3d"/>
  <rect width="400" height="290" fill={`url(#${id}grid)`}/>
  {shapes.map(s=><path key={s.id} d={s.path} fill="#2b4e4c" fillRule="evenodd" stroke="#799a93" strokeWidth="1.1"/>)}
  <path d="M200 54v182M0 145h400" stroke="#9cd4c5" opacity=".32" strokeWidth="1" strokeDasharray="4 4"/>
  <circle cx="200" cy="145" r="22" fill={mode==='live'?'#a1eaff':'#a4efcf'} opacity=".29"/>
  <path d="M200 149c-10 0-16-8-16-16a16 16 0 1132 0c0 8-7 16-16 23Z" fill={mode==='live'?'#a1eaff':'#a4efcf'} stroke="#16334b" strokeWidth="2.8"/>
  <circle cx="200" cy="133" r="4.5" fill="#16334b"/>
  <text x="370" y="78" textAnchor="middle" fill="#d2ece8" fontSize="12" fontWeight="600">K</text>
 </svg>;
 const size=compact?'w-36 rounded-lg':mode==='live'?'w-44 shrink-0 rounded-xl sm:w-56':'w-64 rounded-xl';
 return <div ref={ref} className={size+' max-w-full overflow-hidden border border-[#58748b] bg-[#182c3e]'}>
  {showLink?<a className="relative block focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-white"
    aria-label="Google Maps’te aç" href={mapForPilotLocation(location)} target={isRidersAndroid()?undefined:"_blank"} rel="noopener noreferrer" referrerPolicy="no-referrer">
   {art}<span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-[#152635] px-1.5 py-1 text-[10px] font-semibold text-[#eafff5]"><ExternalLink size={compact?10:12} aria-hidden="true"/>{!compact&&'Google Maps’te aç'}</span>
  </a>:art}
  <div id={id+'status'} className={compact?'sr-only':'px-2 py-1 text-[10px] text-[#c8dcec]'}>
   {place?place+' · Yaklaşık ilçe sınırı':districts===null?'Konum işareti · Harita altlığı yükleniyor':shapes.length?'Konum işareti · Yaklaşık ilçe sınırları':'Konum işareti · İlçe altlığı yok'}
   {!compact&&shapes.length>0&&<><span aria-hidden="true"> · </span><a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></>}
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
  <PilotLocationMapPreview location={location} mode="live"/>
  <div className="min-w-0 flex-1 space-y-1">
   <p className="inline-flex items-center gap-1.5 text-sm font-semibold"><Radio size={15} className="text-[#b0e5ff]" aria-hidden="true"/>{age!==null&&age<40?'Canlı konum':'Son konum'}</p>
   <p className="break-words text-xs text-[#d5e4f2]">{senderName} · {freshness}{typeof accuracy==='number'&&accuracy>0&&Number.isFinite(accuracy)?' · ±'+Math.round(accuracy)+' m':''}</p>
  </div>
 </aside>;
}

