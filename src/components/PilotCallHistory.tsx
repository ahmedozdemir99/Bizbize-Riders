import {PilotRidButton} from './RidFrog';
import {useEffect,useRef,useState} from 'react';
import {History,Phone,Trash2,Video,X} from 'lucide-react';
import {api,PilotError,type Session} from '../services/pilot';

type Entry={
  id:string;peerId:string;peerName:string;kind:'audio'|'video';
  direction:'incoming'|'outgoing';status:'missed'|'rejected'|'cancelled'|'ended';
  createdAt:string;
};
type Selection={kind:'single';call:Entry}|{kind:'all'};
const labels:Record<Entry['status'],string>={
  missed:'Cevapsız',rejected:'Reddedildi',cancelled:'İptal edildi',ended:'Sonlandı',
};
const date=new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium',timeStyle:'short'});
const historyPath='/call-history';

export function PilotCallHistory({session,onClose,onRid,onRedial,redialDisabled=false,hidden}:{
 session:Session;onClose:()=>void;onRid?:(target:HTMLButtonElement)=>void;
 onRedial:(target:{id:string;name:string},kind:Entry['kind'])=>void;redialDisabled?:boolean;hidden:string[];
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const lifecycle=useRef(0);
  const mutation=useRef(false);
  const [calls,setCalls]=useState<Entry[]>([]);
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading');
  const [retry,setRetry]=useState(0);
  const [selection,setSelection]=useState<Selection|null>(null);
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState('');
  const [danger,setDanger]=useState(false);

  useEffect(()=>{
    const element=dialog.current;
    if(element&&!element.open)element.showModal();
    return ()=>{ if(element?.open)element.close(); };
  },[]);
  useEffect(()=>{
    const tag=++lifecycle.current;
    api<{calls:Entry[]}>(historyPath,session)
      .then(result=>{if(tag===lifecycle.current){setCalls(result.calls);setState('ready');}})
      .catch(()=>{if(tag===lifecycle.current)setState('error');});
    return ()=>{lifecycle.current++;};
  },[session,retry]);

  function ask(value:Selection) {
    setSelection(value);setMessage('');setDanger(false);
  }
  async function remove() {
    if(!selection||mutation.current)return;
    const target=selection,tag=lifecycle.current;
    mutation.current=true;setWorking(true);setMessage('');setDanger(false);
    try{
      const path=target.kind==='all'?historyPath:historyPath+'/'+encodeURIComponent(target.call.id);
      try{await api<{removed:number}>(path,session,'DELETE');}
      catch(error){
        // An entry might have expired or been removed on the other device.
        if(target.kind!=='single'||!(error instanceof PilotError)||error.status!==404)throw error;
      }
      if(tag!==lifecycle.current)return;
      setSelection(null);
      setCalls(existing=>target.kind==='all'?[]:existing.filter(call=>call.id!==target.call.id));
      const success=target.kind==='all'?'Arama geçmişin temizlendi.':'Arama geçmişinden kaldırıldı.';
      setMessage(success);
      try {
        const next=await api<{calls:Entry[]}>(historyPath,session);
        if(tag===lifecycle.current)setCalls(next.calls);
      } catch {if(tag===lifecycle.current)setMessage(success+' Listeyi yenilemek için pencereyi yeniden açabilirsin.');}
    }catch{
      if(tag===lifecycle.current){setDanger(true);setMessage('Arama geçmişi değiştirilemedi. Yeniden dene.');}
    }finally{
      mutation.current=false;
      if(tag===lifecycle.current)setWorking(false);
    }
  }

  const visibleCalls=calls.filter(call=>!hidden.includes(call.peerId));
  return <dialog ref={dialog} aria-labelledby="riders-call-history"
    onCancel={event=>{event.preventDefault();if(working)return;if(selection)setSelection(null);else onClose();}}
    className="fixed inset-0 m-auto max-h-[85dvh] w-[min(92vw,32rem)] overflow-auto rounded-2xl border border-[#566987] bg-[#101827] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70">
    <header className="sticky top-0 flex items-start gap-3 border-b border-[#303c53] bg-[#101827] p-4">
      <History className="mt-1 text-[#a5d4ff]" size={21} aria-hidden="true"/>
      <div className="min-w-0 flex-1"><h2 id="riders-call-history" className="text-lg font-semibold">Arama geçmişi</h2>
      <p className="text-xs text-[#c5d2e6]">Son 50 kayıt · yalnızca senin hesabında</p></div>
      {onRid&&<PilotRidButton onOpen={onRid} disabled={working||!!selection}/>}
      <button type="button" onClick={onClose} disabled={working} autoFocus aria-label="Arama geçmişini kapat"
        className="rounded-lg border border-[#566987] p-2 disabled:opacity-50"><X size={18}/></button>
    </header>
    <div className="space-y-3 p-4">
      {state==='loading'&&<p role="status" className="text-sm text-[#d4e0f3]">Yükleniyor…</p>}
      {state==='error'&&<div className="space-y-3 text-sm"><p role="alert">Arama geçmişi alınamadı.</p>
      <button type="button" className="rounded-lg border border-zinc-600 px-3 py-2" onClick={()=>{setState('loading');setRetry(n=>n+1);}}>Tekrar dene</button></div>}
      {message&&<p role={danger?'alert':'status'} className={danger?'text-sm text-red-200':'text-sm text-green-200'}>{message}</p>}
      {state==='ready'&&visibleCalls.length>0&&visibleCalls.length===calls.length&&!selection&&<div className="flex justify-end">
        <button type="button" disabled={working} onClick={()=>ask({kind:'all'})}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-800 px-3 py-2 text-sm text-red-200 disabled:opacity-50">
          <Trash2 size={16} aria-hidden="true"/> Tümünü temizle
        </button>
      </div>}
      {selection&&<section aria-label="Arama kaydı kaldırma onayı" className="space-y-2 rounded-xl border border-red-800 bg-red-950/30 p-3">
        <h3 className="break-words font-semibold">{selection.kind==='all'?'Arama geçmişin temizlensin mi?':selection.call.peerName+' ile bu arama kaldırılsın mı?'}</h3>
        <p className="text-sm text-zinc-200">{selection.kind==='all'?'Geçmişteki tüm aramalar bu hesaptan kaldırılır.':'Bu kayıt yalnızca senin hesabından kaldırılır.'} Karşı tarafın geçmişi ve aktif aramalar değişmez.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={working} onClick={()=>{setSelection(null);setMessage('');}}
            className="min-h-11 rounded-lg border border-zinc-600 px-3 py-2 text-sm disabled:opacity-50">Vazgeç</button>
          <button type="button" disabled={working} onClick={()=>void remove()}
            className="min-h-11 rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {working?'İşleniyor…':selection.kind==='all'?'Geçmişi temizle':'Kaydı kaldır'}
          </button>
        </div>
      </section>}
      {state==='ready'&&(!visibleCalls.length?<p className="text-sm text-[#c5d2e6]">Henüz arama kaydı yok.</p>:
        <ul className="divide-y divide-zinc-800">{visibleCalls.map(call=>{
          const Icon=call.kind==='video'?Video:Phone;
          const when=Number.isFinite(Date.parse(call.createdAt))?date.format(new Date(call.createdAt)):'';
          return <li key={call.id} className="flex items-center gap-2 py-3 sm:gap-3">
            <button type="button" disabled={redialDisabled||!!selection||working}
              aria-label={call.peerName+' kişisini '+(call.kind==='video'?'görüntülü':'sesli')+' geri ara'}
              onClick={()=>onRedial({id:call.peerId,name:call.peerName},call.kind)}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-white/10 focus-visible:outline-2 disabled:opacity-50 sm:gap-3">
              <span className="min-w-0 flex-1"><span className="block break-words font-medium">{call.peerName}</span>
              <span className="block text-xs text-[#c5d2e6]">{call.direction==='incoming'?'Gelen':'Giden'} · {call.kind==='video'?'Görüntülü':'Sesli'} · {labels[call.status]}</span>
              {when&&<time dateTime={call.createdAt} className="text-xs text-[#c5d2e6]">{when}</time>}</span>
              <Icon size={18} aria-hidden="true" className="shrink-0 text-[#a5d4ff]"/>
            </button>
            <button type="button" disabled={!!selection||working} aria-label={call.peerName+' aramasını kaldır'+(when?', '+when:'')}
              onClick={()=>ask({kind:'single',call})}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#566987] text-red-200 disabled:opacity-50">
              <Trash2 size={17} aria-hidden="true"/>
            </button>
          </li>;
        })}</ul>)}
    </div>
  </dialog>;
}
