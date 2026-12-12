import { useEffect,useRef,useState } from 'react';
import { Download,Paperclip } from 'lucide-react';
import { fetchAttachment } from '../services/pilotAttachment';
import type { Session } from '../services/pilot';

export function PilotAttachment({id,label,session}:{id:string;label:string;session:Session}){
 const [item,setItem]=useState<{url:string;label:string;mime:string}|null>(null);
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const open=useRef(true);const url=useRef('');
 useEffect(()=>{open.current=true;return()=>{open.current=false;if(url.current)URL.revokeObjectURL(url.current);};},[]);
 async function load(){
  if(busy||item)return;
  setBusy(true);setStatus('');
  try{const file=await fetchAttachment(id,session);if(!open.current)return;url.current=URL.createObjectURL(file.blob);setItem({url:url.current,label:file.label,mime:file.mime});}
  catch{if(open.current)setStatus('Dosya açılmadı. Tekrar dene.');}
  finally{if(open.current)setBusy(false);}
 }
 return <div className="max-w-full space-y-2">
  {!item?<button type="button" onClick={()=>void load()} disabled={busy} className="flex min-h-11 max-w-full items-center gap-2 rounded-lg border border-[#645044] px-3 text-left text-sm"><Paperclip size={17} className="shrink-0"/><span className="break-all">{busy?'Açılıyor…':label}</span></button>:<>
   {item.mime.startsWith('image/')&&<img src={item.url} alt={item.label} className="max-h-64 max-w-full rounded-lg object-contain"/>}
   {item.mime.startsWith('audio/')&&<audio src={item.url} controls preload="metadata" className="max-w-full" aria-label="Ses kaydı"/>}
   {item.mime.startsWith('video/')&&<video src={item.url} controls playsInline preload="metadata" className="max-h-64 max-w-full rounded-lg" aria-label={item.label}/>}
   <a className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#645044] px-3 text-sm" href={item.url} download={item.label}><Download size={16}/>İndir</a>
  </>}
  {status&&<p role="status" className="text-xs text-[#ffd3a5]">{status}</p>}
 </div>;
}
