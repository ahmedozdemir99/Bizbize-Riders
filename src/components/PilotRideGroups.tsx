import {PilotRideMeetup} from './PilotRideMeetup';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowLeft,Plus,Send,Users,X} from 'lucide-react';
import {api,PilotError,type Rider,type Session} from '../services/pilot';

type Group={id:string;name:string;owner:boolean;memberCount:number};
type Member={id:string;name:string;owner:boolean};
type Archived={id:string;name:string};
type Confirmation={action:'archive'|'leave'|'remove';label:string;member?:Member};
type Invite={id:string;name:string;ownerName:string};
type Message={id:string;senderId:string|null;senderName:string|null;text:string;createdAt:string};
const clock=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
const route='/ride-groups';
const path=(id:string,action:string)=>route+'/'+encodeURIComponent(id)+'/'+action;

export function PilotRideGroups({session,peers,onClose}:{session:Session;peers:Rider[];onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const busyRef=useRef(false);
  const mutationRef=useRef(0);
  const activeRef=useRef('');
  const bottom=useRef<HTMLDivElement>(null);
  const [groups,setGroups]=useState<Group[]>([]);
  const [listManage,setListManage]=useState(false);
  const [chosen,setChosen]=useState<string[]>([]);
  const [bulkConfirm,setBulkConfirm]=useState(false);
  const [archived,setArchived]=useState<Archived[]>([]);
  const [members,setMembers]=useState<Member[]|null>(null);
  const [manage,setManage]=useState(false);
  const [rename,setRename]=useState('');
  const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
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
  const pendingGroups=groups.filter(item=>chosen.includes(item.id));

  useEffect(()=>{
    const element=dialog.current;if(element&&!element.open)element.showModal();
    return()=>{if(element?.open)element.close();};
  },[]);
  const fetchGroups=()=>api<{groups:Group[];invites:Invite[];archived:Archived[]}>(route,session);
  const displayGroups=(data:Awaited<ReturnType<typeof fetchGroups>>)=>{
    setGroups(data.groups);setInvites(data.invites);setArchived(data.archived||[]);setLoaded(true);
  };
  useEffect(()=>{
    let alive=true,running=false;
    const refresh=async()=>{
      if(document.hidden||running||busyRef.current)return;
      running=true; const version=mutationRef.current;
      try{const data=await fetchGroups();if(alive&&version===mutationRef.current)displayGroups(data);}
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
      running=true; const version=mutationRef.current;
      try{const data=await api<{messages:Message[]}>(path(activeId,'messages'),session);if(alive&&version===mutationRef.current){setMessages(data.messages);setMessagesLoaded(true);}}
      catch(error){
        if(alive&&version===mutationRef.current){
          if(error instanceof PilotError&&error.status===404){
            setGroups(items=>items.filter(item=>item.id!==activeId));open(null);
            setNotice('Bu kortej artık kullanılamıyor.');
          }else setNotice('Kortej mesajları alınamadı.');
        }
      }
      finally{running=false;}
    };
    void refresh();const timer=setInterval(refresh,7000);
    document.addEventListener('visibilitychange',refresh);
    return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[activeId,session]);
  useEffect(()=>{bottom.current?.scrollIntoView({block:'nearest'});},[activeId,messages.at(-1)?.id]);

  const open=(item:Group|null)=>{
    activeRef.current=item?.id||'';
    setSelected(item);setMessages([]);setMessagesLoaded(false);setNotice('');setDraft('');setRider('');setManage(false);setConfirmation(null);setMembers(null);setRename(item?.name||'');
  };
  async function act(work:()=>Promise<void>,error:string){
    if(busyRef.current)return;
    busyRef.current=true;mutationRef.current++;setBusy(true);setNotice('');
    try{await work();}
    catch(e){
      const known:Record<string,string>={group_limit:'20 aktif kortej sınırına ulaştın. Bir korteji arşive aldıktan sonra tekrar dene.',
        invalid_group_name:'Kortej adı 2–60 karakter olmalı.',rate_limited:'Çok sık işlem yapıldı. Bir dakika bekle.',
        authentication_required:'Oturum bu işlem için doğrulanamadı. Uygulamayı silme veya çıkış yapma.',
        service_unavailable:'Kortej sunucusu yanıt veremedi. Biraz sonra tekrar dene.'};
      setNotice(e instanceof PilotError ? (known[e.code]||error+' ('+e.status+')') : error);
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
  const fetchMembers=(id:string)=>api<{members:Member[]}>(path(id,'roster'),session);
  function toggleManage(){
    if(manage){setManage(false);setConfirmation(null);return;}
    if(!activeId||!group)return;
    setManage(true);setMembers(null);setRename(group.name);
    const id=activeId;
    void fetchMembers(id).then(data=>{if(activeRef.current===id)setMembers(data.members);})
      .catch(()=>{if(activeRef.current===id)setNotice('Üye listesi alınamadı.');});
  }
  async function syncAfterChange(){
    try{displayGroups(await fetchGroups());}
    catch{setNotice('Değişiklik kaydedildi. Liste birazdan güncellenecek.');}
  }
  function renameGroup(e:FormEvent){
    e.preventDefault();if(!activeId||rename.trim().length<2)return;
    const id=activeId;
    void act(async()=>{
      const result=await api<{name:string}>(path(id,'rename'),session,'POST',{name:rename});
      setGroups(items=>items.map(item=>item.id===id?{...item,name:result.name}:item));
      setSelected(item=>item?.id===id?{...item,name:result.name}:item);
      if(activeRef.current===id)setNotice('Kortej adı güncellendi.');
    },'Kortej adı değiştirilemedi.');
  }
  function confirm(){
    if(!activeId||!confirmation)return;
    const id=activeId, selectedAction=confirmation;
    void act(async()=>{
      await api(path(id,selectedAction.action),session,'POST',selectedAction.member?{peerId:selectedAction.member.id}:{});
      if(activeRef.current===id){
        setConfirmation(null);
        if(selectedAction.action!=='remove'){
          setGroups(items=>items.filter(item=>item.id!==id));open(null);
          setNotice(selectedAction.action==='archive'?'Kortej arşive alındı. Mesajlar silinmedi.':'Kortejden ayrıldın.');
        }else{
          setMembers(items=>items?.filter(item=>item.id!==selectedAction.member?.id)||[]);
          setNotice('Sürücü kortejden çıkarıldı.');
        }
      }
      await syncAfterChange();
    },'İşlem tamamlanamadı. Üyelik veya yönetici yetkisi değişmiş olabilir.');
  }
  function bulkRemove(){
    if(!pendingGroups.length||!bulkConfirm)return;
    void act(async()=>{
      const now=pendingGroups;
      const {changed}=await api<{changed:{id:string;action:'archived'|'left'}[]}>(route+'/bulk-remove',session,'POST',{
        archiveIds:now.filter(item=>item.owner).map(item=>item.id),leaveIds:now.filter(item=>!item.owner).map(item=>item.id)});
      const done=new Set(changed.map(item=>item.id));
      setGroups(list=>list.filter(item=>!done.has(item.id)));
      setChosen([]);setBulkConfirm(false);setListManage(false);
      await syncAfterChange();
      if(!done.size)setNotice('Seçili kortejlerde değişiklik yapılamadı.');
      else setNotice(done.size+' kortejden işlem tamamlandı.'+(done.size<now.length?' Diğerleri değişmedi.':' Mesajlar silinmedi.'));
    },'Kortejler kaldırılamadı. Bağlantını kontrol et.');
  }
  function restore(item:Archived){
    void act(async()=>{
      await api(path(item.id,'restore'),session,'POST',{});
      setArchived(items=>items.filter(g=>g.id!==item.id));
      setNotice('Kortej arşivden geri alındı.');
      await syncAfterChange();
    },'Kortej açılamadı. En fazla 20 aktif kortej oluşturulabilir.');
  }
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="pilot-groups-title"
    className="fixed inset-0 m-auto max-h-[87dvh] w-[min(94vw,38rem)] overflow-auto rounded-2xl border border-[#645044] bg-[#151413] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/75">
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#332b26] bg-[#151413] p-3">
      {group?<button type="button" onClick={()=>open(null)} className="rounded-lg border border-[#645044] p-2" aria-label="Kortej listesine dön"><ArrowLeft size={18}/></button>:<Users size={23} className="text-orange-400" aria-hidden="true"/>}
      <div className="min-w-0 flex-1"><h2 id="pilot-groups-title" className="break-words text-lg font-semibold">{group?.name||'Kortejler'}</h2>
      <p className="text-xs text-[#d3c7bc]">{group?group.memberCount+' üye':'Yalnızca davetle katılım'}</p></div>
      <button type="button" autoFocus onClick={onClose} className="rounded-lg border border-[#645044] p-2" aria-label="Kortejleri kapat"><X size={18}/></button>
    </header>
    <div className="space-y-3 p-3">
      {notice&&<p className="rounded-lg border border-orange-900 bg-orange-950/40 p-2 text-sm text-orange-100" role="status">{notice}</p>}
      {group?<>
        <PilotRideMeetup key={group.id} groupId={group.id} owner={group.owner} session={session}/>
        <button type="button" onClick={toggleManage} aria-expanded={manage} className="rounded-lg border border-[#645044] px-3 py-2 text-sm">{group.owner?'Korteji yönet':'Kortej üyeleri ve ayarlar'}</button>
        {manage&&<section aria-label="Kortej üyeleri ve yönetimi" className="space-y-3 rounded-xl border border-[#332b26] p-3">
          {group.owner&&<form onSubmit={renameGroup} className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-xs">Yeni kortej adı<input value={rename} onChange={e=>setRename(e.target.value)} minLength={2} maxLength={60} required className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
            <button disabled={busy||!!confirmation||rename.trim().length<2||rename.trim()===group.name} type="submit" className="rounded-lg border border-[#645044] px-3 py-2 text-sm disabled:opacity-50">Adı değiştir</button>
          </form>}
          <h3 className="font-semibold">Üyeler</h3>
          {!members?<p className="text-sm text-[#d3c7bc]">Üye listesi yükleniyor…</p>:<ul className="space-y-2">
            {members.map(member=><li key={member.id} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 break-words">{member.name}{member.owner?' · Yönetici':''}</span>
              {group.owner&&!member.owner&&<button type="button" disabled={busy||!!confirmation} className="shrink-0 rounded-lg border border-[#645044] px-2 py-1" onClick={()=>setConfirmation({action:'remove',member,label:member.name+' kortejden çıkarılsın mı?'})}>Çıkar<span className="sr-only">{': '+member.name}</span></button>}
            </li>)}
          </ul>}
          {!confirmation&&<button type="button" disabled={busy} className="rounded-lg border border-red-800 px-3 py-2 text-sm text-red-200" onClick={()=>setConfirmation(group.owner?
            {action:'archive',label:'Kortej kaldırılsın mı? Üyeler artık açamaz; mesajlar silinmez ve korteji arşivden geri alabilirsin.'}:
            {action:'leave',label:'Kortejden ayrılmak istediğine emin misin? Yeniden katılmak için davet gerekir.'})}>{group.owner?'Korteji kaldır':'Kortejden ayrıl'}</button>}
          {confirmation&&<div role="group" aria-label="İşlemi onayla" className="space-y-2 rounded-lg border border-red-900 p-2">
            <p className="text-sm">{confirmation.label}</p><div className="flex flex-wrap gap-2">
            <button type="button" onClick={confirm} disabled={busy} className="rounded-lg bg-red-900 px-3 py-2 text-sm">Onayla</button>
            <button type="button" onClick={()=>setConfirmation(null)} disabled={busy} className="rounded-lg border border-[#645044] px-3 py-2 text-sm">Vazgeç</button></div>
          </div>}
        </section>}

        {group.owner&&peers.length>0&&<form onSubmit={invite} className="flex flex-wrap items-end gap-2 rounded-xl border border-[#332b26] p-2">
          <label className="min-w-0 flex-1 text-xs">Sürücü davet et
            <select value={rider} onChange={e=>setRider(e.target.value)} className="biker-input mt-1 block w-full min-w-0 rounded-lg px-2 py-2 text-base">
              <option value="">Sürücü seç</option>{peers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <button type="submit" disabled={!rider||busy} className="rounded-lg border border-[#645044] px-3 py-2 text-sm disabled:opacity-50">Davet et</button>
        </form>}
        <div role="log" aria-label="Kortej mesajları" className="max-h-[40dvh] min-h-[20dvh] space-y-2 overflow-y-auto rounded-xl border border-[#332b26] p-2">
          {!messages.length&&<p className="p-2 text-sm text-[#d3c7bc]">{messagesLoaded?'Henüz mesaj yok.':'Mesajlar yükleniyor…'}</p>}
          {messages.map(message=><article key={message.id} className={'max-w-[90%] rounded-xl p-2 '+(message.senderId===session.user.id?'ml-auto bg-orange-950':'mr-auto bg-[#211c18]')}>
            <p className="break-words text-xs font-semibold text-orange-300">{message.senderId===session.user.id?'Sen':message.senderName||'Sürücü'}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
            {Number.isFinite(Date.parse(message.createdAt))&&<time dateTime={message.createdAt} className="text-[11px] text-[#d3c7bc]">{clock.format(new Date(message.createdAt))}</time>}
          </article>)}<div ref={bottom}/>
        </div>
        <form onSubmit={send} className="flex gap-2">
          <input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Korteje mesaj yaz…" aria-label="Kortej mesajı" maxLength={4000} className="biker-input min-w-0 flex-1 rounded-lg p-2 text-base"/>
          <button type="submit" disabled={busy||!draft.trim()} aria-label="Kortej mesajını gönder" className="rounded-lg bg-[#a43812] p-3 disabled:opacity-50"><Send size={18}/></button>
        </form>
      </>:<>
        <form onSubmit={create} className="space-y-2 rounded-xl border border-[#332b26] p-2">
          <label className="text-sm">Kortej adı<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={60} required placeholder="Örn. Hafta sonu sürüşü" className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
          <button type="submit" disabled={busy||name.trim().length<2} className="flex items-center gap-2 rounded-lg bg-[#a43812] px-3 py-2 text-sm disabled:opacity-50"><Plus size={16}/>Kortej oluştur</button>
        </form>
        {!!invites.length&&<section aria-label="Kortej davetleri" className="space-y-2"><h3 className="font-semibold">Davetler</h3>
          {invites.map(item=><div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#332b26] p-2">
            <p className="min-w-[7rem] flex-1 break-words text-sm">{item.name}<span className="block text-xs text-[#d3c7bc]">{item.ownerName} davet etti</span></p>
            <button type="button" disabled={busy} className="rounded-lg bg-green-800 px-2 py-2 text-sm" onClick={()=>answer(item.id,true)}>Katıl</button>
            <button type="button" disabled={busy} className="rounded-lg border border-[#645044] px-2 py-2 text-sm" onClick={()=>answer(item.id,false)}>Reddet</button>
          </div>)}
        </section>}
        {!!archived.length&&<details className="rounded-xl border border-[#332b26] p-3">
          <summary className="cursor-pointer font-medium">Arşivdeki kortejler ({archived.length})</summary>
          <ul className="mt-2 space-y-2">{archived.map(item=><li key={item.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 break-words">{item.name}</span>
            <button type="button" disabled={busy} onClick={()=>restore(item)} className="shrink-0 rounded-lg border border-[#645044] px-2 py-1">Geri al<span className="sr-only">{': '+item.name}</span></button>
          </li>)}</ul>
        </details>}
        <section aria-label="Kortej listesi" className="space-y-2">
          {!!groups.length&&<div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Kortejlerim</h3>
            <button onClick={()=>{setListManage(!listManage);setChosen([]);setBulkConfirm(false);}} type="button" disabled={busy} aria-pressed={listManage} className="min-h-11 rounded-lg border border-[#645044] px-2.5 text-xs">{listManage?'Bitti':'Kortejleri yönet'}</button>
          </div>}
          {listManage&&!!groups.length&&<div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy||bulkConfirm} onClick={()=>setChosen(pendingGroups.length===groups.length?[]:groups.map(item=>item.id))} className="min-h-11 rounded-lg border border-[#645044] px-2.5 text-xs">{pendingGroups.length===groups.length?'Seçimi kaldır':'Tümünü seç'}</button>
            <button type="button" disabled={!pendingGroups.length||busy||bulkConfirm} onClick={()=>setBulkConfirm(true)} className="min-h-11 rounded-lg bg-[#a43812] px-2.5 text-xs disabled:opacity-50">Seçileni kaldır ({pendingGroups.length})</button>
          </div>}
          {bulkConfirm&&<div role="group" aria-label="Kortejleri kaldırmayı onayla" className="space-y-2 rounded-lg border border-[#ae5532] px-3 py-2">
            <p className="text-sm">Yönettiğin {pendingGroups.filter(item=>item.owner).length} kortej arşive alınacak. Üyesi olduğun {pendingGroups.filter(item=>!item.owner).length} kortejden ayrılacaksın. Mesajlar silinmez.</p>
            <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={bulkRemove} className="min-h-11 rounded-lg bg-[#a43812] px-3 text-sm">Kaldırmayı onayla</button>
            <button type="button" disabled={busy} onClick={()=>setBulkConfirm(false)} className="min-h-11 rounded-lg border border-[#645044] px-3 text-sm">Vazgeç</button></div>
          </div>}
          {groups.length===0?<p className="p-2 text-sm text-[#d3c7bc]">{loaded?'Henüz bir korteje katılmadın.':'Kortejler yükleniyor…'}</p>:
            groups.map(item=><div key={item.id} className="flex items-center gap-2">
              {listManage&&<input type="checkbox" checked={chosen.includes(item.id)} disabled={busy||bulkConfirm} onChange={()=>setChosen(list=>list.includes(item.id)?list.filter(id=>id!==item.id):[...list,item.id])} aria-label={item.name+' seç'} className="h-5 w-5 shrink-0 accent-[#ffa85f]"/>}
              <button type="button" disabled={busy||bulkConfirm} onClick={()=>listManage?setChosen(list=>list.includes(item.id)?list.filter(id=>id!==item.id):[...list,item.id]):open(item)} className="block min-w-0 flex-1 rounded-xl border border-[#332b26] bg-[#211c18] p-3 text-left">
                <span className="block break-words font-semibold">{item.name}</span><span className="text-xs text-[#d3c7bc]">{item.memberCount} üye{item.owner?' · Yönetici':''}</span>
              </button>
            </div>)}
        </section>
      </>}
    </div>
  </dialog>;
}
