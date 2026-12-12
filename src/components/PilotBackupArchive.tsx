import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import {Archive, Download, FileUp, X} from 'lucide-react';
import {
  archivedType, createVisibleConversationBackup, maxBackupFileBytes, prepareBackupArchive, type ArchivedChat,
} from '../services/backupArchive';
import type {Message, Rider} from '../services/pilot';

type Props = {conversation?: {self: Rider; peer: Rider; messages: readonly Message[]}};
const archiveDate=new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium',timeStyle:'short'});
const pageSize=40;

export function PilotBackupArchive({conversation}: Props) {
  const [open,setOpen]=useState(false);
  const [chats,setChats]=useState<ArchivedChat[] | null>(null);
  const [activeId,setActiveId]=useState('');
  const [visibleCount,setVisibleCount]=useState(pageSize);
  const [search,setSearch]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const attempt=useRef(0);
  useEffect(()=>()=>{attempt.current++;},[]);
  function clear() {
    attempt.current++;setChats(null);setActiveId('');setSearch('');setVisibleCount(pageSize);
    setNotice('');setBusy(false);
  }
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0];
    event.currentTarget.value='';
    if(!file)return;
    clear();
    const key=attempt.current;
    if(file.size>maxBackupFileBytes){setNotice('En fazla 12 MB boyutunda v2 yedeği seç.');return;}
    setBusy(true);
    try{
      const content=await file.text();
      if(key!==attempt.current)return;
      const loaded=prepareBackupArchive(content);
      setChats(loaded);setActiveId(loaded[0]?.id||'');
      setNotice(loaded.length?'Yedek yalnızca bu ekranda açıldı.':'Bu yedekte görüntülenecek sohbet yok.');
    }catch(error){
      if(key===attempt.current)setNotice(error instanceof SyntaxError?'Dosya geçerli bir Riders JSON yedeği değil.':
        error instanceof Error?error.message:'Yedek okunamadı.');
    }finally{if(key===attempt.current)setBusy(false);}
  }
  function download() {
    if(!conversation?.messages.length)return;
    const {filename,data}=createVisibleConversationBackup(conversation.self,conversation.peer,conversation.messages);
    if(!data.messages.length)return;
    const link=document.createElement('a');
    const object=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.href=object;link.download=filename;document.body.append(link);link.click();link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(object),1500);
  }
  const current=chats?.find(chat=>chat.id===activeId);
  const term=search.trim().toLocaleLowerCase('tr');
  const filtered=chats?.filter(chat=>chat.id===activeId || !term || (chat.title+' '+chat.kind).toLocaleLowerCase('tr').includes(term))||[];
  return (
    <section className="my-3 rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-100">
      <button type="button" aria-expanded={open} className="flex w-full items-center justify-between gap-2 rounded-2xl px-4 py-3 text-left font-semibold text-[#edf3ff]"
        onClick={()=>{if(open)clear();setOpen(!open);}}>
        <span className="flex items-center gap-2"><Archive size={18} aria-hidden="true"/>Sohbet yedeği</span>
        {open&&<X size={17} aria-hidden="true"/>}
      </button>
      {open&&<div className="space-y-3 border-t border-zinc-800 px-4 py-4">
        <p className="text-sm text-zinc-300">Eski BizBize Riders v2 yedeğini burada okuyabilirsin. Dosya yüklenmez, bu cihazdan çıkmaz ve mevcut sohbetlerle birleştirilmez.</p>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-[#a52e57] px-3 py-2 font-semibold text-white focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#a5d4ff]">
            <FileUp size={17} aria-hidden="true"/>V2 yedeğini aç
            <input type="file" accept=".json,application/json" className="sr-only" aria-label="V2 yedeğini aç" onChange={event=>void read(event)} />
          </label>
          {conversation&&<button type="button" onClick={download}
            disabled={!conversation.messages.length}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-700 px-3 py-2 font-semibold text-zinc-100 disabled:opacity-50">
            <Download size={17} aria-hidden="true"/>Görünen sohbeti indir
          </button>}
          {chats&&<button type="button" onClick={clear} className="min-h-11 rounded-xl border border-zinc-700 px-3 py-2 text-sm">Arşivi kapat</button>}
        </div>
        {conversation&&<p className="text-xs text-zinc-400">İndirme, bu ekrandaki son 100 mesaja kadar içerir. JSON dosyası şifrelenmez.</p>}
        {(busy||notice)&&<p role="status" className="text-sm text-[#c5d2e6]">{busy?'Yedek okunuyor…':notice}</p>}
        {!!chats?.length&&<>
          <div className="grid gap-2 sm:grid-cols-2">
            {chats.length>6&&<label className="flex min-w-0 flex-col gap-1 text-sm">Sohbet ara
              <input type="search" value={search} onChange={event=>setSearch(event.target.value)} className="biker-input w-full rounded-lg px-3 py-2" />
            </label>}
            <label className="flex min-w-0 flex-col gap-1 text-sm">Yedekteki sohbetler
              <select value={activeId} onChange={event=>{setActiveId(event.target.value);setVisibleCount(pageSize);}}
                className="biker-input w-full rounded-lg px-3 py-2">
                {filtered.map(chat=><option key={chat.id} value={chat.id}>{chat.title} · {chat.kind} ({chat.entries.length})</option>)}
              </select>
            </label>
          </div>
          <p className="text-xs text-zinc-400">Fotoğraf, video, ses, dosya ve konum açılmaz; yalnızca tür bilgisi gösterilir.</p>
          {current&&<section aria-label={current.title} className="min-w-0 space-y-2">
            <h3 className="break-words font-semibold">{current.title}</h3>
            {current.entries.length===0&&<p className="text-sm text-zinc-400">Bu sohbette kayıtlı mesaj yok.</p>}
            <ol className="space-y-2">
              {current.entries.slice(0,visibleCount).map((entry,index)=><li key={current.id+':'+index}
                className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                  <span className="break-words font-semibold text-[#c5d2e6]">{entry.sender}</span>
                  {entry.time!==null&&<time className="text-zinc-400">{archiveDate.format(entry.time)}</time>}
                </div>
                {entry.deleted?<p className="text-sm italic text-zinc-400">Silinmiş mesaj</p>:
                  entry.type==='text'?<p className="whitespace-pre-wrap break-words text-sm">{entry.text||'Boş mesaj'}</p>:
                    <p className="break-words text-sm text-zinc-300">{archivedType[entry.type]}{entry.attachment?' · '+entry.attachment:''}</p>}
              </li>)}
            </ol>
            {visibleCount<current.entries.length&&<button type="button" onClick={()=>setVisibleCount(count=>count+pageSize)}
              className="min-h-11 rounded-xl border border-zinc-700 px-3 py-2 text-sm">Daha eski kayıtları göster</button>}
          </section>}
        </>}
      </div>}
    </section>
  );
}
