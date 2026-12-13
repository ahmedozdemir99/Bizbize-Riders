import {isRidersAndroid,ridersAndroid} from '../services/androidPush';
import {useEffect,useState,type MouseEvent} from 'react';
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
  <div className="min-w-0 flex-1 space-y-1">
   <p className="inline-flex items-center gap-1.5 text-sm font-semibold"><Radio size={15} className="text-[#b0e5ff]" aria-hidden="true"/>{age!==null&&age<40?'Canlı konum':'Son konum'}</p>
   <p className="break-words text-xs text-[#d5e4f2]">{senderName} · {freshness}{typeof accuracy==='number'&&accuracy>0&&Number.isFinite(accuracy)?' · ±'+Math.round(accuracy)+' m':''}</p>
  </div>
  <PilotGoogleMapLink location={location} compact/>
 </aside>;
}

