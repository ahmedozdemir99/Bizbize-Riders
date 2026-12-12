import { useMemo,useState } from 'react';
import { ChevronRight,EyeOff,RotateCcw,Users } from 'lucide-react';
import type { Rider } from '../services/pilot';

function readHidden(userId:string):string[]{
  try{const saved=JSON.parse(localStorage.getItem('riders-hidden-contacts:'+userId)||'[]');return Array.isArray(saved)?saved.filter(id=>typeof id==='string'):[];}
  catch{return [];}
}
export function PilotContactDirectory({userId,peers,onSelect}:{userId:string;peers:Rider[];onSelect:(id:string)=>void}){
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
  return <section className="rounded-2xl border border-[#332b26] bg-[#151413] p-4">
    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-xl"><Users size={19}/>{showHidden?'Gizlenen kişiler':'Sürücüler'}</h2>
      {!!peers.length&&<div className="flex flex-wrap gap-2">
        {!!hiddenCount&&<button type="button" className="min-h-11 rounded-lg border border-[#645044] px-2.5 text-xs" onClick={()=>{setSelected([]);setManage(false);setShowHidden(!showHidden);}}>{showHidden?'Sürücülere dön':'Gizlenenler ('+hiddenCount+')'}</button>}
        {!showHidden&&<button type="button" aria-pressed={manage} className="min-h-11 rounded-lg border border-[#645044] px-2.5 text-xs" onClick={()=>{setSelected([]);setManage(!manage);}}>{manage?'Bitti':'Kişileri yönet'}</button>}
      </div>}
    </div>
    {peers.length>1&&<input className="biker-input mb-3 w-full rounded-xl p-3 text-base" aria-label="Sürücü ara" placeholder="Sürücü ara…" value={query} onChange={event=>{setSelected([]);setQuery(event.target.value);}}/>}
    {manage&&!!filtered.length&&<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="min-h-11 rounded-lg border border-[#645044] px-2.5 text-xs" onClick={()=>setSelected(visibleSelected.length===filtered.length?[]:filtered.map(r=>r.id))}>{visibleSelected.length===filtered.length?'Seçimi kaldır':'Görünenleri seç'}</button>
      <button type="button" disabled={!visibleSelected.length} className="min-h-11 rounded-lg bg-[#a43812] px-2.5 text-xs disabled:opacity-50" onClick={()=>remove(visibleSelected)}>Seçilenleri kaldır ({visibleSelected.length})</button>
    </div>}
    {showHidden&&!!filtered.length&&<button type="button" className="mb-2 min-h-11 rounded-lg border border-[#645044] px-2.5 text-xs" onClick={()=>restore(filtered.map(r=>r.id))}>Görünenleri geri getir</button>}
    {notice&&<p role="status" className="text-sm text-[#ffd3a5]">{notice}</p>}
    {!filtered.length?<p className="text-sm text-[#d3c7bc]">{!peers.length?'Henüz başka sürücü yok. Diğer telefon davetle katılınca burada görünür.':'Eşleşen sürücü yok.'}</p>:
      <ul aria-label={showHidden?'Gizlenen kişiler':'Sürücüler'} className="space-y-2">
       {filtered.map(rider=><li key={rider.id} className="flex min-w-0 items-center gap-2">
        {manage&&<input type="checkbox" className="h-5 w-5 shrink-0 accent-[#ffa85f]" checked={selected.includes(rider.id)} onChange={()=>toggle(rider.id)} aria-label={rider.name+' seç'}/>}
        <button type="button" aria-label={rider.name} className="riders-rider-row flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl border border-[#332b26] bg-[#221e1a] px-3 py-2 text-left font-semibold hover:border-[#985a31] hover:bg-[#332418]" onClick={()=>showHidden?restore([rider.id]):manage?toggle(rider.id):onSelect(rider.id)}>
          <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#653218] text-sm text-[#ffd9b8]">{Array.from(rider.name.trim())[0]?.toLocaleUpperCase('tr-TR')}</span><span className="min-w-0 flex-1 break-words">{rider.name}</span>
          {showHidden?<RotateCcw size={18} className="shrink-0 text-[#ffa85f]" aria-hidden="true"/>:!manage&&<ChevronRight size={18} className="shrink-0 text-[#ffa85f]" aria-hidden="true"/>}
        </button>
        {manage&&<button type="button" aria-label={rider.name+' kişisini kaldır'} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg border border-[#645044]" onClick={()=>remove([rider.id])}><EyeOff size={18}/></button>}
       </li>)}
      </ul>}
  </section>;
}
