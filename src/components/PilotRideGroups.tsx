import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,Plus,Send,Users,X} from 'lucide-react';
import {api,PilotError,type Rider,type Session} from '../services/pilot';

type Group={id:string;name:string;owner:boolean;memberCount:number};
type Invite={id:string;name:string;ownerName:string};
type Message={id:string;senderId:string|null;senderName:string|null;text:string;createdAt:string};
const clock=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
const route='/ride-groups';
const path=(id:string,action:string)=>route+'/'+encodeURIComponent(id)+'/'+action;

export function PilotRideGroups({session,peers,onClose}:{session:Session;peers:Rider[];onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const busyRef=useRef(false);
  const activeRef=useRef('');
  const bottom=useRef<HTMLDivElement>(null);
  const [groups,setGroups]=useState<Group[]>([]);
  const [invites,setInvites]=useState<Invite[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [selected,setSelected]=useState<Group|null>(null);
  const [messages,setMessages]=useState<Message[]>([]);
  const [messagesLoaded,setMessagesLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [name,setName]=useState('');
  const [rider,setRider]=useState('');
  const [draft,setDraft]=useState('');
  const activeId=selected?.id||'';
  const group=groups.find(item=>item.id===activeId)||selected;

  useEffect(()=>{
    const element=dialog.current;if(element&&!element.open)element.showModal();
    return()=>{if(element?.open)element.close();};
  },[]);
  const fetchGroups=()=>api<{groups:Group[];invites:Invite[]}>(route,session);
  const displayGroups=(data:Awaited<ReturnType<typeof fetchGroups>>)=>{
    setGroups(data.groups);setInvites(data.invites);setLoaded(true);
  };
  useEffect(()=>{
    let alive=true,running=false;
    const refresh=async()=>{
      if(document.hidden||running||busyRef.current)return;
      running=true;
      try{const data=await fetchGroups();if(alive)displayGroups(data);}
      catch{if(alive)setNotice('Kortej listesi alınamadı. Bağlantını kontrol et.');}
      finally{running=false;}
    };
    void refresh();
    const timer=setInterval(refresh,12000);
    document.addEventListener('visibilitychange',refresh);
    return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[session]);
  useEffect(()=>{
    if(!activeId)return;
    let alive=true,running=false;
    const refresh=async()=>{
      if(document.hidden||running||busyRef.current)return;
      running=true;
      try{const data=await api<{messages:Message[]}>(path(activeId,'messages'),session);if(alive){setMessages(data.messages);setMessagesLoaded(true);}}
      catch{if(alive)setNotice('Kortej mesajları alınamadı.');}
      finally{running=false;}
    };
    void refresh();const timer=setInterval(refresh,7000);
    document.addEventListener('visibilitychange',refresh);
    return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[activeId,session]);
  useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest'});},[activeId,messages.at(-1)?.id]);

  const open=(item:Group|null)=>{
    activeRef.current=item?.id||'';
    setSelected(item);setMessages([]);setMessagesLoaded(false);setNotice('');setDraft('');setRider('');
  };
  async function act(work:()=>Promise<void>,error:string){
    if(busyRef.current)return;
    busyRef.current=true;setBusy(true);setNotice('');
    try{await work();}
    catch(e){
      setNotice(e instanceof PilotError&&e.status===429?'Çok sık işlem yapıldı. Biraz bekle.':error);
    }
    finally{busyRef.current=false;setBusy(false);}
  }
  function create(e:FormEvent){
    e.preventDefault();if(name.trim().length<2)return;
    void act(async()=>{
      const data=await api<{group:Group}>(route,session,'POST',{name});
      setGroups(items=>[data.group,...items]);setName('');open(data.group);
      setMessagesLoaded(true);
    },'Kortej oluşturulamadı. Adı ve bağlantını kontrol et.');
  }
  function answer(id:string,accept:boolean){
    void act(async()=>{
      await api(path(id,'answer'),session,'POST',{accept});
      setInvites(items=>items.filter(item=>item.id!==id));
      try{displayGroups(await fetchGroups());}catch{setNotice('Yanıt kaydedildi. Liste birazdan güncellenecek.');}
    },'Davet artık geçerli olmayabilir.');
  }
  function invite(e:FormEvent){
    e.preventDefault();if(!rider||!activeId)return;
    void act(async()=>{
      await api(path(activeId,'invite'),session,'POST',{peerId:rider});
      if(activeRef.current===activeId){setRider('');setNotice('Davet gönderildi. Sürücü Kortejler ekranından kabul edebilir.');}
    },'Bu sürücü davet edilemedi. Zaten üyeyse veya grup doluysa davet gönderilmez.');
  }
  function send(e:FormEvent){
    e.preventDefault();if(!draft.trim()||!activeId)return;
    void act(async()=>{
      const data=await api<{message:Message}>(path(activeId,'messages'),session,'POST',{text:draft});
      if(activeRef.current===activeId){setMessages(old=>[...old.filter(m=>m.id!==data.message.id),data.message].slice(-100));setDraft('');}
    },'Mesaj gönderilemedi. Yazdığın metin duruyor.');
  }
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="pilot-groups-title"
    className="fixed inset-0 m-auto max-h-[87dvh] w-[min(94vw,38rem)] overflow-auto rounded-2xl border border-[#3b5573] bg-[#101a2d] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/75">
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#263954] bg-[#101a2d] p-3">
      {group?<button type="button" onClick={()=>open(null)} className="rounded-lg border border-[#3b5573] p-2" aria-label="Kortej listesine dön"><ArrowLeft size={18}/></button>:<Users size={23} className="text-orange-400" aria-hidden="true"/>}
      <div className="min-w-0 flex-1"><h2 id="pilot-groups-title" className="break-words text-lg font-semibold">{group?.name||'Kortejler'}</h2>
      <p className="text-xs text-[#b2c5dd]">{group?group.memberCount+' üye':'Özel davetli sürücü grupları'}</p></div>
      <button type="button" autoFocus onClick={onClose} className="rounded-lg border border-[#3b5573] p-2" aria-label="Kortejleri kapat"><X size={18}/></button>
    </header>
    <div className="space-y-3 p-3">
      {notice&&<p className="rounded-lg border border-orange-900 bg-orange-950/40 p-2 text-sm text-orange-100" role="status">{notice}</p>}
      {group?<>
        {group.owner&&peers.length>0&&<form onSubmit={invite} className="flex flex-wrap items-end gap-2 rounded-xl border border-[#263954] p-2">
          <label className="min-w-0 flex-1 text-xs">Sürücü davet et
            <select value={rider} onChange={e=>setRider(e.target.value)} className="biker-input mt-1 block w-full min-w-0 rounded-lg px-2 py-2 text-base">
              <option value="">Sürücü seç</option>{peers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <button type="submit" disabled={!rider||busy} className="rounded-lg border border-[#3b5573] px-3 py-2 text-sm disabled:opacity-50">Davet et</button>
        </form>}
        <div role="log" aria-label="Kortej mesajları" className="max-h-[40dvh] min-h-[20dvh] space-y-2 overflow-y-auto rounded-xl border border-[#263954] p-2">
          {!messages.length&&<p className="p-2 text-sm text-[#b2c5dd]">{messagesLoaded?'Henüz mesaj yok.':'Mesajlar yükleniyor…'}</p>}
          {messages.map(message=><article key={message.id} className={'max-w-[90%] rounded-xl p-2 '+(message.senderId===session.user.id?'ml-auto bg-orange-950':'mr-auto bg-[#182640]')}>
            <p className="break-words text-xs font-semibold text-orange-300">{message.senderId===session.user.id?'Sen':message.senderName||'Sürücü'}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
            {Number.isFinite(Date.parse(message.createdAt))&&<time dateTime={message.createdAt} className="text-[11px] text-[#b2c5dd]">{clock.format(new Date(message.createdAt))}</time>}
          </article>)}<div ref={bottom}/>
        </div>
        <form onSubmit={send} className="flex gap-2">
          <input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Korteje mesaj yaz…" aria-label="Kortej mesajı" maxLength={4000} className="biker-input min-w-0 flex-1 rounded-lg p-2 text-base"/>
          <button type="submit" disabled={busy||!draft.trim()} aria-label="Kortej mesajını gönder" className="rounded-lg bg-[#861d47] p-3 disabled:opacity-50"><Send size={18}/></button>
        </form>
      </>:<>
        <form onSubmit={create} className="space-y-2 rounded-xl border border-[#263954] p-2">
          <label className="text-sm">Kortej adı<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={60} required placeholder="Örn. Hafta sonu sürüşü" className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
          <button type="submit" disabled={busy||name.trim().length<2} className="flex items-center gap-2 rounded-lg bg-[#861d47] px-3 py-2 text-sm disabled:opacity-50"><Plus size={16}/>Kortej oluştur</button>
        </form>
        {!!invites.length&&<section aria-label="Kortej davetleri" className="space-y-2"><h3 className="font-semibold">Davetler</h3>
          {invites.map(item=><div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#263954] p-2">
            <p className="min-w-[7rem] flex-1 break-words text-sm">{item.name}<span className="block text-xs text-[#b2c5dd]">{item.ownerName} davet etti</span></p>
            <button type="button" disabled={busy} className="rounded-lg bg-green-800 px-2 py-2 text-sm" onClick={()=>answer(item.id,true)}>Katıl</button>
            <button type="button" disabled={busy} className="rounded-lg border border-[#3b5573] px-2 py-2 text-sm" onClick={()=>answer(item.id,false)}>Reddet</button>
          </div>)}
        </section>}
        <section aria-label="Kortej listesi" className="space-y-2">
          {groups.length===0?<p className="p-2 text-sm text-[#b2c5dd]">{loaded?'Henüz bir korteje katılmadın.':'Kortejler yükleniyor…'}</p>:
            groups.map(item=><button key={item.id} type="button" onClick={()=>open(item)} className="block w-full rounded-xl border border-[#263954] bg-[#182640] p-3 text-left">
              <span className="block break-words font-semibold">{item.name}</span><span className="text-xs text-[#b2c5dd]">{item.memberCount} üye{item.owner?' · Yönetici':''}</span>
            </button>)}
        </section>
      </>}
    </div>
  </dialog>;
}
