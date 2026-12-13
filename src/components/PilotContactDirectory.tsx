import {PilotDriverIdentity} from './PilotDriverProfile';
import { useMemo,useState } from 'react';
import { ChevronRight,EyeOff,MessageCircle,RotateCcw,Search,SlidersHorizontal,Users } from 'lucide-react';
import type { Rider,Session } from '../services/pilot';

function readHidden(userId:string):string[]{
  try{const saved=JSON.parse(localStorage.getItem('riders-hidden-contacts:'+userId)||'[]');return Array.isArray(saved)?saved.filter(id=>typeof id==='string'):[];}
  catch{return [];}
}
export function PilotContactDirectory({session,peers,onSelect}:{session:Session;peers:Rider[];onSelect:(id:string)=>void}){
  const userId=session.user.id;
  const [hidden,setHidden]=useState(()=>readHidden(userId));
  const [selected,setSelected]=useState<string[]>([]);
  const [manage,setManage]=useState(false);
  const [showHidden,setShowHidden]=useState(false);
  const [query,setQuery]=useState('');
  const [notice,setNotice]=useState('');
  const filtered=useMemo(()=>peers.filter(rider=>hidden.includes(rider.id)===showHidden&&rider.name.toLocaleLowerCase('tr-TR').includes(query.trim().toLocaleLowerCase('tr-TR'))),[peers,hidden,query,showHidden]);
  const visibleSelected=selected.filter(id=>filtered.some(rider=>rider.id===id));
  const hiddenCount=peers.filter(rider=>hidden.includes(rider.id)).length;
  const save=(next:string[])=>{
    try{localStorage.setItem('riders-hidden-contacts:'+userId,JSON.stringify(next));setHidden(next);setSelected([]);setNotice('');}
    catch{setNotice('Liste bu cihazda kaydedilemedi.');}
  };
  const remove=(ids:string[])=>{
    if(!ids.length||!confirm(ids.length===1?'Bu kişi bu cihazdaki sürücü listenden kaldırılsın mı? Sohbet ve bildirimler silinmez.':
      ids.length+' kişi bu cihazdaki sürücü listenden kaldırılsın mı? Sohbetler ve bildirimler silinmez.'))return;
    save([...new Set([...hidden,...ids])]);
  };
  const restore=(ids:string[])=>save(hidden.filter(id=>!ids.includes(id)));
  const toggle=(id:string)=>setSelected(list=>list.includes(id)?list.filter(item=>item!==id):[...list,id]);
  return <section className="riders-bay riders-roster-bay" aria-label="Sürücü rehberi">
    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5"><span className="riders-instrument-icon"><Users size={19} aria-hidden="true"/></span><div className="min-w-0"><p className="riders-bay-caption">SÜRÜCÜ REHBERİ</p><h2 className="break-words text-lg leading-tight">{showHidden?'Gizlenen kişiler':'Sürücüler'}</h2></div></div>
      {!!peers.length&&<div className="flex flex-wrap gap-2">
        {!!hiddenCount&&<button type="button" className="min-h-11 rounded-lg border border-[#566987] px-2.5 text-xs" onClick={()=>{setSelected([]);setManage(false);setShowHidden(!showHidden);}}>{showHidden?'Sürücülere dön':'Gizlenenler ('+hiddenCount+')'}</button>}
        {!showHidden&&<button type="button" aria-label={manage?'Kişi yönetimini kapat':'Kişileri yönet'} aria-pressed={manage} className="riders-bay-control" onClick={()=>{setSelected([]);setManage(!manage);}}><SlidersHorizontal size={16} aria-hidden="true"/>{manage?'Bitti':'Yönet'}</button>}
      </div>}
    </div>
    {!!peers.length&&<div className="riders-roster-search"><Search size={16} aria-hidden="true"/><input aria-label="Sürücü ara" placeholder="Sürücü ara…" value={query} onChange={event=>{setSelected([]);setQuery(event.target.value);}}/></div>}
    {manage&&!!filtered.length&&<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="min-h-11 rounded-lg border border-[#566987] px-2.5 text-xs" onClick={()=>setSelected(visibleSelected.length===filtered.length?[]:filtered.map(r=>r.id))}>{visibleSelected.length===filtered.length?'Seçimi kaldır':'Görünenleri seç'}</button>
      <button type="button" disabled={!visibleSelected.length} className="min-h-11 rounded-lg bg-[#a52e57] px-2.5 text-xs disabled:opacity-50" onClick={()=>remove(visibleSelected)}>Seçilenleri kaldır ({visibleSelected.length})</button>
    </div>}
    {showHidden&&!!filtered.length&&<button type="button" className="mb-2 min-h-11 rounded-lg border border-[#566987] px-2.5 text-xs" onClick={()=>restore(filtered.map(r=>r.id))}>Görünenleri geri getir</button>}
    {notice&&<p role="status" className="text-sm text-[#ffc0d3]">{notice}</p>}
    {!filtered.length?<p className="text-sm text-[#c5d2e6]">{!peers.length?'Henüz başka sürücü yok. Diğer telefon davetle katılınca burada görünür.':'Eşleşen sürücü yok.'}</p>:
      <ul aria-label={showHidden?'Gizlenen kişiler':'Sürücüler'} className="space-y-2">
       {filtered.map(rider=><li key={rider.id} className="flex min-w-0 items-center gap-2">
        {manage&&<input type="checkbox" className="h-5 w-5 shrink-0 accent-[#ff9bbd]" checked={selected.includes(rider.id)} onChange={()=>toggle(rider.id)} aria-label={rider.name+' seç'}/>}
        <button type="button" aria-label={rider.name} className="riders-rider-row riders-roster-row" onClick={()=>showHidden?restore([rider.id]):manage?toggle(rider.id):onSelect(rider.id)}>
          <PilotDriverIdentity session={session} rider={rider} look="riders-roster-emblem">{status=><span className="min-w-0 flex-1 break-words">{rider.name}{status&&<span className="block truncate text-xs font-normal text-[#c5d2e6]" title={status}>{status}</span>}</span>}</PilotDriverIdentity>
          {showHidden?<RotateCcw size={18} className="shrink-0 text-[#ff9bbd]" aria-hidden="true"/>:!manage&&<span className="riders-roster-action" aria-hidden="true"><MessageCircle size={17}/><ChevronRight size={14}/></span>}
        </button>
        {manage&&<button type="button" aria-label={rider.name+' kişisini kaldır'} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg border border-[#566987]" onClick={()=>remove([rider.id])}><EyeOff size={18}/></button>}
       </li>)}
      </ul>}
  </section>;
}
