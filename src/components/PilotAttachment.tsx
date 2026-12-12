import { useCallback,useEffect,useRef,useState } from 'react';
import { Download,Image,Mic,Paperclip } from 'lucide-react';
import { fetchAttachment } from '../services/pilotAttachment';
import type { Session } from '../services/pilot';

const photoName=/\.(?:jpe?g|png|webp|gif)$/i;
const photoMime=new Set(['image/jpeg','image/png','image/webp','image/gif']);

export function PilotAttachment({id,label,session}:{id:string;label:string;session:Session}){
 const [item,setItem]=useState<{url:string;label:string;mime:string}|null>(null);
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const container=useRef<HTMLDivElement>(null);
 const version=useRef(0);
 const inFlight=useRef(false);
 const url=useRef('');
 const photo=photoName.test(label.trim());
 const voice=/^Riders-Ses-\d+\.(m4a|webm|ogg)$/i.test(label.trim());

 useEffect(()=>{
  version.current++;inFlight.current=false;
  setItem(null);setStatus('');setBusy(false);
  return()=>{
    version.current++;inFlight.current=false;
    if(url.current)URL.revokeObjectURL(url.current);
    url.current='';
  };
 },[id,session]);
 const load=useCallback(async()=>{
  if(inFlight.current||url.current)return;
  const tag=version.current;inFlight.current=true;setBusy(true);setStatus('');
  try{
   const file=await fetchAttachment(id,session);
   if(tag!==version.current)return;
   // Preview only allowlisted binary media from the authenticated attachment API.
   url.current=URL.createObjectURL(file.blob);
   setItem({url:url.current,label:file.label,mime:file.mime});
  }catch{if(tag===version.current)setStatus('Dosya açılmadı. Tekrar dene.');}
  finally{if(tag===version.current){inFlight.current=false;setBusy(false);}}
 },[id,session]);
 useEffect(()=>{
  const node=container.current;
  if((!photo&&!voice)||!node||typeof IntersectionObserver==='undefined')return;
  const observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){
      observer.disconnect();void load();
    }
  },{rootMargin:'48px'});
  observer.observe(node);
  return()=>observer.disconnect();
 },[photo,voice,load]);

 const image=item&&photoMime.has(item.mime);
 const Icon=photo?Image:voice?Mic:Paperclip;
 return <div ref={container} className="w-full max-w-full space-y-2">
  {!item?<button type="button" onClick={()=>void load()} disabled={busy}
   className={'flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-[#645044] px-3 text-left text-sm disabled:opacity-60 '+(photo?'h-24 w-52 justify-center bg-black/15':'')}>
    <Icon size={17} className="shrink-0" aria-hidden="true"/><span className="break-all">{busy?(photo?'Fotoğraf açılıyor…':'Açılıyor…'):status&&photo?'Fotoğrafı yeniden aç':voice?'Ses kaydı':label}</span>
  </button>:<>
   {image&&<img src={item.url} alt={item.label} decoding="async"
     onError={()=>setStatus('Fotoğraf bu cihazda görüntülenemedi; dosyayı indirebilirsin.')}
     className="block max-h-64 max-w-full rounded-lg object-contain"/>}
   {item.mime.startsWith('audio/')&&<audio src={item.url} controls preload="metadata" className="max-w-full" aria-label="Ses kaydı"/>}
   {item.mime.startsWith('video/')&&<video src={item.url} controls playsInline preload="metadata" className="max-h-64 max-w-full rounded-lg" aria-label={item.label}/>}
   <a className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#645044] px-3 text-sm" href={item.url} download={item.label}>
     <Download size={16} aria-hidden="true"/>İndir
   </a>
  </>}
  {status&&<p role="status" className="text-xs text-[#ffd3a5]">{status}</p>}
 </div>;
}
