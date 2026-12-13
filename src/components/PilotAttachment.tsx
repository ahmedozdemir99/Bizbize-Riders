import { useCallback,useEffect,useRef,useState } from 'react';
import { ChevronUp,Download,FileText,Image,Mic,Paperclip,Video } from 'lucide-react';
import { acquireAttachmentFetch } from '../services/pilotAttachment';
import type { Session } from '../services/pilot';

const photoName=/\.(?:jpe?g|png|webp|gif)$/i;
const photoMime=new Set(['image/jpeg','image/png','image/webp','image/gif']);

export function PilotAttachment({id,label,session,kind='message',mediaType}:{
 id:string;label:string;session:Session;kind?:'message'|'quote';mediaType?:string;
}){
 const [item,setItem]=useState<{url:string;label:string;mime:string}|null>(null);
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const [expanded,setExpanded]=useState(false);
 const container=useRef<HTMLDivElement>(null);
 const version=useRef(0);
 const request=useRef<ReturnType<typeof acquireAttachmentFetch>|null>(null);
 const url=useRef('');
 const quote=kind==='quote';
 const photo=mediaType?photoMime.has(mediaType):photoName.test(label.trim());
 const voice=mediaType?mediaType.startsWith('audio/'):/^Riders-Ses-\d+\.(m4a|webm|ogg)$/i.test(label.trim());
 const video=mediaType?mediaType.startsWith('video/'):/\.(?:mp4|webm)$/i.test(label.trim())&&!voice;
 const pdf=mediaType?mediaType==='application/pdf':/\.pdf$/i.test(label.trim());

 useEffect(()=>{
  version.current++;
  setItem(null);setStatus('');setExpanded(false);setBusy(false);
  return()=>{
    version.current++;
    request.current?.release();
    request.current=null;
    if(url.current)URL.revokeObjectURL(url.current);
    url.current='';
  };
 },[id,session]);
 const load=useCallback(async()=>{
  if(request.current||url.current)return;
  const tag=version.current,lease=acquireAttachmentFetch(id,session);
  request.current=lease;setBusy(true);setStatus('');
  try{
   const file=await lease.promise;
   if(tag!==version.current)return;
   // Fetch the original only via the authenticated endpoint; quotes never copy media bytes.
   url.current=URL.createObjectURL(file.blob);
   setItem({url:url.current,label:file.label,mime:file.mime});
  }catch{if(tag===version.current)setStatus('Dosya açılmadı. Artık erişilemiyor olabilir.');}
  finally{lease.release();if(tag===version.current){request.current=null;setBusy(false);}}
 },[id,session]);
 useEffect(()=>{
  const node=container.current;
  if((!photo&&(quote||!voice))||!node||typeof IntersectionObserver==='undefined')return;
  const observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){
      observer.disconnect();void load();
    }
  },{rootMargin:'48px'});
  observer.observe(node);
  return()=>observer.disconnect();
 },[quote,photo,voice,load]);

 function hidePreview() {
  if(url.current)URL.revokeObjectURL(url.current);
  url.current='';
  setItem(null);setStatus('');setExpanded(false);
 }
 const image=item&&photoMime.has(item.mime);
 const Icon=photo?Image:voice?Mic:video?Video:pdf?FileText:Paperclip;
 const openLabel=photo?'Fotoğrafı aç':voice?'Ses kaydını aç':video?'Videoyu aç':pdf?'PDF’yi aç':'Dosyayı aç';
 return <div ref={container} className="w-full min-w-0 max-w-full space-y-1.5" aria-label={quote?'Alıntılanan ek':undefined}>
  {!item?<button type="button" onClick={()=>void load()} disabled={busy} aria-label={quote?openLabel+': '+label:undefined}
   className={'flex min-h-11 max-w-full min-w-0 items-center gap-2 rounded-lg border border-[#566987] px-3 text-left text-sm disabled:opacity-60 '+(photo&&!quote?'h-24 w-52 justify-center bg-black/15':'')}>
    <Icon size={16} className="shrink-0" aria-hidden="true"/>
    {quote?<span className="min-w-0">
      <span className="block text-xs font-semibold">{busy?'Açılıyor…':status?'Yeniden aç':openLabel}</span>
      <span className="block truncate text-[11px] text-[#cbdcf5]" title={label}>{label}</span>
    </span>:<span className="break-all">{busy?(photo?'Fotoğraf açılıyor…':'Açılıyor…'):status&&photo?'Fotoğrafı yeniden aç':voice?'Ses kaydı':label}</span>}
  </button>:<>
   {image&&(quote?<button type="button" aria-expanded={expanded}
       aria-label={(expanded?'Alıntılanan fotoğrafı küçült: ':'Alıntılanan fotoğrafı büyüt: ')+item.label}
       className="block min-h-11 max-w-full overflow-hidden rounded-lg border border-[#647a98] focus-visible:outline-2"
       onClick={()=>setExpanded(value=>!value)}>
     <img src={item.url} alt={item.label} decoding="async" onError={()=>setStatus('Fotoğraf bu cihazda görüntülenemedi; dosyayı indirebilirsin.')}
       className={'block max-w-full rounded-lg object-contain '+(expanded?'max-h-64':'max-h-20')}/>
   </button>:<img src={item.url} alt={item.label} decoding="async" draggable={false} data-quote-swipe=""
     onError={()=>setStatus('Fotoğraf bu cihazda görüntülenemedi; dosyayı indirebilirsin.')}
     className="block max-h-64 max-w-full rounded-lg object-contain"/>)}
   {item.mime.startsWith('audio/')&&<audio src={item.url} controls preload={quote?'none':'metadata'} className="w-full max-w-full" aria-label={quote?'Alıntılanan ses kaydı':'Ses kaydı'}/>}
   {item.mime.startsWith('video/')&&<video src={item.url} controls playsInline preload={quote?'none':'metadata'} className={'max-w-full rounded-lg '+(quote?'max-h-44':'max-h-64')} aria-label={item.label}/>}
   <div className="flex min-w-0 flex-wrap gap-1">
    <a className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-lg border border-[#566987] px-2 text-xs" href={item.url} download={item.label}>
     <Download size={15} aria-hidden="true"/>İndir
    </a>
    {quote&&<button type="button" onClick={hidePreview} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#566987] px-2 text-xs">
      <ChevronUp size={15} aria-hidden="true"/>Önizlemeyi kapat
    </button>}
   </div>
  </>}
  {status&&<p role="status" className="text-xs text-[#ffc0d3]">{status}</p>}
 </div>;
}
