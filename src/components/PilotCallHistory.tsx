import {useEffect,useRef,useState} from 'react';
import {History,Phone,Video,X} from 'lucide-react';
import {api,type Session} from '../services/pilot';

type Entry={
  id:string;peerId:string;peerName:string;kind:'audio'|'video';
  direction:'incoming'|'outgoing';status:'missed'|'rejected'|'cancelled'|'ended';
  createdAt:string;
};
const labels:Record<Entry['status'],string>={
  missed:'Cevapsız',rejected:'Reddedildi',cancelled:'İptal edildi',ended:'Sonlandı',
};
const date=new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium',timeStyle:'short'});

export function PilotCallHistory({session,onClose}:{session:Session;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [calls,setCalls]=useState<Entry[]>([]);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const element=dialog.current;
    if(element&&!element.open)element.showModal();
    return ()=>{ if(element?.open)element.close(); };
  },[]);
  useEffect(()=>{
    let alive=true;
    api<{calls:Entry[]}>('/call-history',session)
      .then(result=>{if(alive){setCalls(result.calls);setState('ready');}})
      .catch(()=>{if(alive)setState('error');});
    return ()=>{alive=false;};
  },[session,retry]);
  return <dialog ref={dialog} aria-labelledby="riders-call-history" onCancel={onClose}
    className="fixed inset-0 m-auto max-h-[85dvh] w-[min(92vw,32rem)] overflow-auto rounded-2xl border border-[#3b5573] bg-[#101a2d] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70">
    <header className="sticky top-0 flex items-start gap-3 border-b border-[#263954] bg-[#101a2d] p-4">
      <History className="mt-1 text-orange-400" size={21} aria-hidden="true"/>
      <div className="min-w-0 flex-1"><h2 id="riders-call-history" className="text-lg font-semibold">Arama geçmişi</h2>
      <p className="text-xs text-[#b2c5dd]">Son 50 arama · yalnızca senin kayıtların</p></div>
      <button type="button" onClick={onClose} autoFocus aria-label="Arama geçmişini kapat" className="rounded-lg border border-[#3b5573] p-2"><X size={18}/></button>
    </header>
    <div className="p-4">
      {state==='loading'&&<p role="status" className="text-sm text-[#c8daf0]">Yükleniyor…</p>}
      {state==='error'&&<div className="space-y-3 text-sm"><p role="alert">Arama geçmişi alınamadı.</p>
      <button type="button" className="rounded-lg border border-zinc-600 px-3 py-2" onClick={()=>{setState('loading');setRetry(n=>n+1);}}>Tekrar dene</button></div>}
      {state==='ready'&&(!calls.length?<p className="text-sm text-[#b2c5dd]">Henüz arama kaydı yok.</p>:
        <ul className="divide-y divide-zinc-800">{calls.map(call=>{
          const Icon=call.kind==='video'?Video:Phone;
          return <li key={call.id} className="flex items-center gap-3 py-3">
            <Icon size={18} aria-hidden="true" className="shrink-0 text-orange-400"/>
            <div className="min-w-0 flex-1"><p className="break-words font-medium">{call.peerName}</p>
            <p className="text-xs text-[#b2c5dd]">{call.direction==='incoming'?'Gelen':'Giden'} · {call.kind==='video'?'Görüntülü':'Sesli'} · {labels[call.status]}</p></div>
            {Number.isFinite(Date.parse(call.createdAt))&&<time dateTime={call.createdAt} className="shrink-0 text-right text-xs text-[#b2c5dd]">{date.format(new Date(call.createdAt))}</time>}
          </li>;
        })}</ul>)}
    </div>
  </dialog>;
}
