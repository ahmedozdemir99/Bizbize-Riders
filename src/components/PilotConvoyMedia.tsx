import {useEffect,useRef,useState} from 'react';
import {Download,Paperclip,Send,Trash2} from 'lucide-react';
import {api,PilotError,type Session} from '../services/pilot';
import {convoyMediaAccept,convoyMediaBytes,convoyMediaChunk,convoyMediaMime} from '../../shared/convoyMedia';
export {convoyMediaLabel,convoyMediaMarker} from '../../shared/convoyMedia';

type Quote={id:string;senderId:string|null;senderName:string|null;text:string};
type Message=Quote&{createdAt:string;replyTo?:Quote|null};
type Selected={id:string;file:File;mime:string;name:string};
type Meta={label:string;mime:string;bytes:number};
const path=(gid:string)=>'/ride-groups/'+encodeURIComponent(gid)+'/media';
const control='inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-[#58789b] px-3 text-sm font-semibold disabled:opacity-50';
const humanSize=(bytes:number)=>new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(bytes>=1000000?bytes/1000000:Math.max(1,bytes/1000))+(bytes>=1000000?' MB':' KB');
const maxChunk64=Math.ceil(convoyMediaChunk/3)*4;

function slice64(blob:Blob){
  return new Promise<string>((resolve,reject)=>{
    const r=new FileReader();
    r.onload=()=>resolve(String(r.result).split(',',2)[1]||'');
    r.onerror=()=>reject(r.error??new Error('file_read_failed'));
    r.readAsDataURL(blob);
  });
}
function guard(signal:AbortSignal){if(signal.aborted)throw new DOMException('Aborted','AbortError');}

export function PilotConvoyMedia({groupId,session,disabled=false,replyTo,onSent}:{
  groupId:string;session:Session;disabled?:boolean;replyTo?:string|null;
  onSent:(message:Message,replyId:string|null)=>void;
}) {
  const field=useRef<HTMLInputElement>(null);
  const abort=useRef<AbortController|null>(null);
  const [selected,setSelected]=useState<Selected|null>(null);
  const [progress,setProgress]=useState<number|null>(null);
  const [notice,setNotice]=useState('');
  const [quotaBlocked,setQuotaBlocked]=useState(false);
  useEffect(()=>()=>{abort.current?.abort();abort.current=null;},[]);
  function choose(file:File|undefined){
    setNotice('');
    if(!file)return;
    setQuotaBlocked(false);
    const raw=file.name.normalize('NFC').trim().replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\/\\]/g,'_');
    const ext=raw.split('.').at(-1)||'';
    const name=raw.length>120?raw.slice(0,119-ext.length)+'.'+ext:raw;
    const mime=convoyMediaMime(name,file.type);
    if(!file.size||file.size>convoyMediaBytes){setNotice('Dosya boş veya 10 MB’tan büyük.');return;}
    if(!mime){setNotice('Bu dosya biçimi desteklenmiyor. Fotoğraf, video, ses, PDF veya Office belgesi seç.');return;}
    setSelected({id:crypto.randomUUID(),file,mime,name});
  }
  async function send(){
    if(!selected||disabled||quotaBlocked||abort.current)return;
    const item=selected, selection=replyTo??null;
    const controller=new AbortController();
    abort.current=controller;
    const signal=controller.signal;
    setProgress(0);setNotice('');
    try{
      await api(path(groupId),session,'POST',{id:item.id,name:item.name,mime:item.mime,bytes:item.file.size},signal);
      const base=path(groupId)+'/'+encodeURIComponent(item.id);
      for(let offset=0,index=0;offset<item.file.size;offset+=convoyMediaChunk,index++){
        guard(signal);
        const next=Math.min(item.file.size,offset+convoyMediaChunk);
        const base64=await slice64(item.file.slice(offset,next));
        guard(signal);
        await api(base+'/'+index,session,'POST',{base64},signal);
        guard(signal);
        setProgress(Math.min(99,Math.round(next/item.file.size*100)));
      }
      const result=await api<{message:Message}>(base+'/finish',session,'POST',{replyTo:selection},signal);
      guard(signal);
      setSelected(null);
      onSent(result.message,selection);
    }catch(error){
      if(signal.aborted)return;
      const quota=error instanceof PilotError&&error.code==='group_media_quota';
      setQuotaBlocked(quota);
      setNotice(quota?'Bu dosya kalan ücretsiz depolama alanına sığmıyor. Daha küçük bir dosya seç.':
        error instanceof PilotError&&error.code==='invalid_group_media'?'Dosyanın içeriği seçilen biçimle uyuşmuyor.':
          error instanceof PilotError&&error.code==='rate_limited'?'Bir dakika bekleyip tekrar dene.':
          'Dosya gönderilemedi. Yeniden gönderebilirsin.');
    }finally{
      if(abort.current===controller){abort.current=null;if(!signal.aborted)setProgress(null);}
    }
  }

  return <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#425777] bg-[#131e33] p-2" aria-label="Korteje dosya ekle">
    <input ref={field} type="file" accept={convoyMediaAccept} hidden onChange={e=>{choose(e.target.files?.[0]);e.target.value='';}}/>
    {!selected?
      <button type="button" className={control+' bg-[#1a3653] text-[#d5ebff]'} disabled={disabled} onClick={()=>field.current?.click()}>
        <Paperclip size={17} aria-hidden="true"/>Dosya ekle <span className="text-xs opacity-80">· 10 MB</span>
      </button>:<>
      <div className="min-w-[6rem] flex-1">
        <p className="break-all text-sm font-semibold text-[#d7efff]">{selected.name}</p>
        <p className="text-xs text-[#b4c9de]">{humanSize(selected.file.size)} · {progress===null?'Gönderilmedi':`Yükleniyor %${progress}`}</p>
        {progress!==null&&<progress value={progress} max={100} className="mt-1 w-full" aria-label="Dosya yükleme ilerlemesi"/>}
      </div>
      <button type="button" className={control+' border-[#7b4058] text-[#ffc5d4]'} disabled={progress!==null} onClick={()=>{setSelected(null);setQuotaBlocked(false);setNotice('');}} aria-label="Dosya taslağını kaldır"><Trash2 size={17} aria-hidden="true"/></button>
      <button type="button" className={control+' border-[#b0466c] bg-[#842847] text-white'} disabled={disabled||quotaBlocked||progress!==null} onClick={()=>void send()}>
        <Send size={17} aria-hidden="true"/>{progress===null?'Dosyayı gönder':'Gönderiliyor…'}
      </button>
    </>}
    {notice&&<p role="status" className="basis-full text-xs text-[#ffc5d4]">{notice}</p>}
  </div>;
}

export function PilotConvoyMediaPlayback({groupId,messageId,session}:{
  groupId:string;messageId:string;session:Session;
}) {
  const [item,setItem]=useState<(Meta&{url:string})|null>(null);
  const [working,setWorking]=useState(false);
  const [problem,setProblem]=useState('');
  const state=useRef<{url:string;controller:AbortController|null}>({url:'',controller:null});
  useEffect(()=>{
    const current={url:'',controller:null as AbortController|null};
    state.current=current;
    setItem(null);setWorking(false);setProblem('');
    return()=>{current.controller?.abort();if(current.url)URL.revokeObjectURL(current.url);};
  },[groupId,messageId,session]);
  async function load(){
    const current=state.current;
    if(current.controller||current.url)return;
    const controller=new AbortController(), signal=controller.signal;
    current.controller=controller;setWorking(true);setProblem('');
    try{
      const base=path(groupId)+'/'+encodeURIComponent(messageId);
      const meta=await api<Meta>(base,session,'GET',undefined,signal);
      const mime=convoyMediaMime(meta.label,meta.mime);
      if(!mime||!Number.isInteger(meta.bytes)||meta.bytes<1||meta.bytes>convoyMediaBytes)throw Error('invalid_media');
      const chunks:ArrayBuffer[]=[];
      for(let offset=0,index=0;offset<meta.bytes;offset+=convoyMediaChunk,index++){
        guard(signal);
        const {base64}=await api<{base64:string}>(base+'/'+index,session,'GET',undefined,signal);
        if(typeof base64!=='string'||base64.length>maxChunk64)throw Error('invalid_part');
        const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
        if(bytes.length!==Math.min(convoyMediaChunk,meta.bytes-offset))throw Error('invalid_part');
        chunks.push(bytes.buffer);
      }
      guard(signal);
      if(current!==state.current)return;
      current.url=URL.createObjectURL(new Blob(chunks,{type:mime}));
      setItem({...meta,mime,url:current.url});
    }catch{if(!signal.aborted&&current===state.current)setProblem('Dosya açılamadı.');}
    finally{if(!signal.aborted&&current===state.current){current.controller=null;setWorking(false);}}
  }
  return <div className="my-1 min-w-0 space-y-1">
    {item?<>
      <p className="break-all text-sm">{item.label} <span className="text-xs opacity-80">· {humanSize(item.bytes)}</span></p>
      {item.mime.startsWith('image/')&&<img src={item.url} alt={item.label} className="max-h-56 max-w-full rounded-lg object-contain" decoding="async"/>}
      {item.mime.startsWith('audio/')&&<audio src={item.url} controls preload="metadata" className="max-w-full" aria-label={item.label}/>}
      {item.mime.startsWith('video/')&&<video src={item.url} controls playsInline preload="metadata" className="max-h-60 max-w-full rounded-lg" aria-label={item.label}/>}
      <a className={control+' text-[#d7efff]'} href={item.url} download={item.label}><Download size={16} aria-hidden="true"/>İndir</a>
    </>:<button type="button" className={control+' text-[#d7efff]'} disabled={working} onClick={()=>void load()}><Paperclip size={16} aria-hidden="true"/>{working?'Dosya açılıyor…':'Dosyayı aç'}</button>}
    {problem&&<p role="status" className="text-xs text-[#ffc5d4]">{problem}</p>}
  </div>;
}
