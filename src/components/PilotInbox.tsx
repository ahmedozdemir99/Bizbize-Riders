import {PilotRidButton} from './RidFrog';
import {RidersEngraving} from './RidersMotifs';
import {PilotDriverIdentity} from './PilotDriverProfile';
import {useEffect,useState} from 'react';
import {ArrowLeft,ChevronRight,MessageCircle,MessageSquarePlus,Search} from 'lucide-react';
import {api,type Rider,type Session} from '../services/pilot';

type Thread={id:string;name:string;preview:string;mine:boolean;createdAt:string;unread:boolean};
const time=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
const date=new Intl.DateTimeFormat('tr-TR',{day:'2-digit',month:'short'});
const timestamp=(iso:string)=>{
 const value=new Date(iso),now=new Date();
 if(!Number.isFinite(value.getTime()))return '';
 return value.toDateString()===now.toDateString()?time.format(value):date.format(value);
};

export function PilotInbox({session,visible,onBack,onNewChat,onSelect,onRecent,onRid,ridDisabled,hidden}:{session:Session;visible:boolean;onBack:()=>void;onNewChat:()=>void;onSelect:(entry:Thread)=>void;onRecent:(entries:Rider[])=>void;onRid?:(target:HTMLButtonElement)=>void;ridDisabled?:boolean;hidden:string[]}){
 const [threads,setThreads]=useState<Thread[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState(false);
 const [query,setQuery]=useState('');
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let live=true,pending=false;
  async function load(){
   if(!live||document.hidden||pending)return;pending=true;
   try{
    const data=await api<{threads:Thread[];recent?:Rider[]}>('/inbox',session);
    if(live){setThreads(data.threads);onRecent(data.recent??[]);setError(false);}
   }catch{if(live)setError(true);}
   finally{pending=false;if(live)setLoading(false);}
  }
  void load();
  const timer=setInterval(load,14000);
  document.addEventListener('visibilitychange',load);
  return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
 },[session,retry,onRecent]);
 if(!visible)return null;
 const filter=query.trim().toLocaleLowerCase('tr-TR');
 const visibleThreads=threads.filter(thread=>!hidden.includes(thread.id));
 const matching=visibleThreads.filter(thread=>thread.name.toLocaleLowerCase('tr-TR').includes(filter));
 return <section className="riders-bay riders-engraved-shell" aria-label="Sohbetler">
  <RidersEngraving kind="exhaust"/>
  <div className="mb-3 flex items-center gap-1 sm:gap-2">
    <button type="button" className="riders-chat-head-button" aria-label="Ana sayfaya dön" onClick={onBack}><ArrowLeft size={19} aria-hidden="true"/></button><span className="riders-instrument-icon riders-inbox-heading-icon"><MessageCircle size={19} aria-hidden="true"/></span>
    <div className="min-w-0 flex-1"><p className="riders-bay-caption truncate">RIDERS İLETİŞİM</p><h2 className="text-lg leading-tight">Sohbetler</h2></div>
    {onRid&&<PilotRidButton onOpen={onRid} disabled={ridDisabled}/>}
    <PilotNewChatButton onClick={onNewChat}/>
  </div>
  {!!visibleThreads.length&&<div className="riders-roster-search"><Search size={16} aria-hidden="true"/>
    <input aria-label="Sohbet ara" placeholder="Sohbet ara…" value={query} onChange={e=>setQuery(e.target.value)}/>
  </div>}
  {loading?<p className="text-sm text-[#c5d2e6]" role="status">Sohbetler yükleniyor…</p>:!matching.length?
   <div className="rounded-xl border border-dashed border-[#455878] px-3 py-4">
    <p className="text-sm text-[#c5d2e6]">{error?'Sohbet listesi alınamadı.':filter?'Bu isimle sohbet bulunamadı.':'Henüz sohbet yok. Yeni sohbet düğmesinden bir sürücü seç.'}</p>
    {error&&<button type="button" className="riders-bay-control mt-2" onClick={()=>setRetry(n=>n+1)}>Tekrar dene</button>}
   </div>:
   <ul aria-label="Son sohbetler" className="riders-inbox-stripes space-y-2">{matching.map(thread=><li key={thread.id}>
    <button type="button" aria-label={thread.name+(thread.unread?' · Okunmamış':'')} className="riders-roster-row riders-rider-row w-full" onClick={()=>onSelect(thread)}>
      <PilotDriverIdentity session={session} rider={thread} look="riders-roster-emblem">{status=><span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2"><strong className="max-w-full truncate">{thread.name}</strong>
          {status&&<span className="max-w-full truncate text-[11px] font-normal text-[#d8e2f6]" title={status}>{status}</span>}</span>
        <span className="block truncate text-xs font-normal text-[#c5d2e6]">{thread.mine?'Sen: ':''}{thread.preview}</span>
      </span>}</PilotDriverIdentity>
      <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] font-normal text-[#c5d2e6]"><time dateTime={thread.createdAt}>{timestamp(thread.createdAt)}</time>{thread.unread?<i aria-hidden="true" className="h-2 w-2 rounded-full bg-[#85c5ff]"/>:<ChevronRight size={13} aria-hidden="true"/>}</span>
    </button></li>)}</ul>}
 </section>;
}

export function PilotNewChatButton({onClick}:{onClick:()=>void}){
 return <button className="riders-new-chat" type="button" aria-label="Yeni sohbet" title="Yeni sohbet" onClick={onClick}><MessageSquarePlus size={19} aria-hidden="true"/><span>Yeni sohbet</span></button>;
}
