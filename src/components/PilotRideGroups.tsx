import {PilotConvoyMedia,PilotConvoyMediaPlayback,convoyMediaMarker,convoyMediaLabel} from './PilotConvoyMedia';
import {PilotConvoyMap} from './PilotConvoyMap';
import {PilotConvoyVoice,PilotConvoyVoicePlayback,convoyVoiceMarker,convoyVoiceLabel} from './PilotConvoyVoice';
import {PilotConvoyVideo} from './PilotConvoyVideo';
import {PilotRidButton} from './RidFrog';
import {PilotSwipeQuote} from './PilotSwipeQuote';
import {PilotGroupVoice,type RoadAlertId} from './PilotGroupVoice';
import {PilotRideMeetup} from './PilotRideMeetup';
import {useEffect,useImperativeHandle,useRef,useState,type FormEvent,type Ref} from 'react';
import {ArrowLeft,AlertTriangle,CloudRain,Coffee,OctagonAlert,MoreHorizontal,Plus,Reply,Route,Send,Gauge,Smile,Trash2,Users,X} from 'lucide-react';
import {api,PilotError,type Rider,type Session} from '../services/pilot';

import {PilotRideQuickMessages} from './PilotRideQuickMessages';
import {PilotMotoGif,PilotMotoPicker} from './PilotMotoPicker';
import {encodeMotoGif,motoGifLabel,parseMotoGif,type MotoGifId} from '../services/pilotMotoGif';

type Group={id:string;name:string;owner:boolean;memberCount:number};
type Member={id:string;name:string;owner:boolean};
type Archived={id:string;name:string};
type Confirmation={action:'delete'|'leave'|'remove';label:string;member?:Member};
type Invite={id:string;name:string;ownerName:string};
type GroupQuote={id:string;senderId:string|null;senderName:string|null;text:string};
type Message=GroupQuote&{createdAt:string;replyTo?:GroupQuote|null};
function quoteText(text:string){
  if(text===convoyMediaMarker)return convoyMediaLabel;
  if(text===convoyVoiceMarker)return convoyVoiceLabel;
  const gif=parseMotoGif(text);
  return gif?motoGifLabel(gif):text.slice(0,160);
}
const clock=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
const roadAlerts=[
  {id:'mola',label:'Mola',text:'☕ Mola verelim.',Icon:Coffee},
  {id:'tehlike',label:'Yolda tehlike',text:'⚠️ Yolda tehlike var. Dikkatli olun.',Icon:AlertTriangle},
  {id:'yol-kapali',label:'Yol kapalı',text:'⛔ Yol kapalı. Güzergâhı kontrol edin.',Icon:OctagonAlert},
  {id:'yavasla',label:'Yavaşlayın',text:'⚠️ Lütfen yavaşlayın ve takip mesafesini koruyun.',Icon:Gauge},
  {id:'yagis',label:'Yağış var',text:'🌧️ Yağış var. Yol kaygan olabilir.',Icon:CloudRain},
] as const satisfies readonly {id:RoadAlertId;label:string;text:string;Icon:typeof Coffee}[];
const route='/ride-groups';
const path=(id:string,action:string)=>route+'/'+encodeURIComponent(id)+'/'+action;

export type PilotGroupRidHandle={pending:()=>boolean;openMap:()=>boolean;addAlert:(id:RoadAlertId)=>boolean;addDraft:(text:string)=>boolean};
export function PilotRideGroups({session,peers,onClose,onRid,ridHandle}:{session:Session;peers:Rider[];onClose:()=>void;
  onRid?:(target:HTMLButtonElement)=>void;ridHandle?:Ref<PilotGroupRidHandle>}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const busyRef=useRef(false);
  const mutationRef=useRef(0);
  const activeRef=useRef('');
  const bottom=useRef<HTMLDivElement>(null);
  const quickMessages=useRef<HTMLDetailsElement>(null);
  const motoPicker=useRef<HTMLDetailsElement>(null);
  const roadAlertDetails=useRef<HTMLDetailsElement>(null);
  const groupMessageField=useRef<HTMLInputElement>(null);
  const [groups,setGroups]=useState<Group[]>([]);
  const [listManage,setListManage]=useState(false);
  const [chosen,setChosen]=useState<string[]>([]);
  const [bulkConfirm,setBulkConfirm]=useState(false);
  const [archived,setArchived]=useState<Archived[]>([]);
  const [deleteArchived,setDeleteArchived]=useState<Archived|null>(null);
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
  const [replyDraft,setReplyDraft]=useState<GroupQuote|null>(null);
  const [gifDraft,setGifDraft]=useState<MotoGifId|null>(null);
  const [toolsMessage,setToolsMessage]=useState('');
  const [mapOpen,setMapOpen]=useState(false);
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
    setDeleteArchived(null);setMapOpen(false);
    setSelected(item);setMessages([]);setMessagesLoaded(false);setNotice('');setDraft('');setReplyDraft(null);setGifDraft(null);setToolsMessage('');setRider('');setManage(false);setConfirmation(null);setMembers(null);setRename(item?.name||'');
  };
  function prepareDraft(text:string){
    if(!group||busyRef.current)return false;
    if(gifDraft){setNotice('Önce seçili GIF’i gönder veya kaldır.');return false;}
    const next=draft.trim()?draft.trimEnd()+' '+text:text;
    if(next.length>4000){setNotice('Taslağa eklemek için mesajı biraz kısalt.');return false;}
    setNotice('');setDraft(next);
    if(roadAlertDetails.current)roadAlertDetails.current.open=false;
    groupMessageField.current?.focus();return true;
  }
  function prepareRoadAlert(id:RoadAlertId){
    const alert=roadAlerts.find(item=>item.id===id);
    return alert?prepareDraft(alert.text):false;
  }
  useImperativeHandle(ridHandle,()=>({
    pending:()=>busyRef.current||!!draft.trim()||!!gifDraft||!!replyDraft,
    openMap:()=>{if(!group||busyRef.current)return false;setMapOpen(true);return true;},
    addAlert:prepareRoadAlert,addDraft:prepareDraft,
  }));
  async function act(work:()=>Promise<void>,error:string){
    if(busyRef.current)return;
    busyRef.current=true;mutationRef.current++;setBusy(true);setNotice('');
    try{await work();}
    catch(e){
      const known:Record<string,string>={group_limit:'20 aktif kortej sınırına ulaştın. Yer açmak için yönetiminden bir korteji kalıcı olarak silebilirsin.',
        invalid_group_name:'Kortej adı 2–60 karakter olmalı.',rate_limited:'Çok sık işlem yapıldı. Bir dakika bekle.',
        authentication_required:'Oturum bu işlem için doğrulanamadı. Uygulamayı silme veya çıkış yapma.',
        group_reply_not_available:'Yanıtladığın mesaj artık görünmüyor. Yanıtı kaldırıp tekrar gönder.',
        group_message_not_available:'Bu mesaj artık görünmüyor.',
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
    e.preventDefault();if((!draft.trim()&&!gifDraft)||!activeId)return;
    const groupId=activeId, selectedGif=gifDraft;
    const text=selectedGif?encodeMotoGif(selectedGif):draft;
    const selectedReply=replyDraft?.id??null;
    void act(async()=>{
      const data=await api<{message:Message}>(path(groupId,'messages'),session,'POST',{text,replyTo:selectedReply});
      if(activeRef.current===groupId){
        setMessages(old=>[...old.filter(m=>m.id!==data.message.id),data.message].slice(-100));
        if(selectedGif)setGifDraft(old=>old===selectedGif?null:old);
        else setDraft(old=>old===text?'':old);
        setReplyDraft(old=>old?.id===selectedReply?null:old);
      }
    },'Mesaj gönderilemedi. Taslağın duruyor.');
  }
  function hideMessage(message:Message){
    if(!activeId||!window.confirm('Mesaj yalnızca senin görünümünden silinecek. Diğer üyeler görmeye devam eder. Silinsin mi?'))return;
    const groupId=activeId;
    void act(async()=>{
      await api(path(groupId,'message-hide'),session,'POST',{messageId:message.id});
      if(activeRef.current===groupId){
        setMessages(old=>old.filter(item=>item.id!==message.id).map(item=>item.replyTo?.id===message.id?{...item,replyTo:null}:item));
        setReplyDraft(old=>old?.id===message.id?null:old);
      }
    },'Mesaj yalnızca senden silinemedi.');
  }
  function quoteMessage(message:Message){
    setReplyDraft(message);
    groupMessageField.current?.focus();
  }
  const sender=(message:GroupQuote)=>message.senderId===session.user.id?'Sen':message.senderName||'Sürücü';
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
      await api(path(id,selectedAction.action),session,'POST',selectedAction.action==='delete'?{confirmDelete:true}:selectedAction.member?{peerId:selectedAction.member.id}:{});
      if(activeRef.current===id){
        setConfirmation(null);
        if(selectedAction.action!=='remove'){
          setGroups(items=>items.filter(item=>item.id!==id));open(null);
          setNotice(selectedAction.action==='delete'?'Kortej kalıcı olarak silindi.':'Kortejden ayrıldın.');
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
      const {changed}=await api<{changed:{id:string;action:'deleted'|'left'}[]}>(route+'/delete-or-leave',session,'POST',{
        confirmDelete:true,deleteIds:now.filter(item=>item.owner).map(item=>item.id),leaveIds:now.filter(item=>!item.owner).map(item=>item.id)});
      const done=new Set(changed.map(item=>item.id));
      setGroups(list=>list.filter(item=>!done.has(item.id)));
      setChosen([]);setBulkConfirm(false);setListManage(false);
      await syncAfterChange();
      if(!done.size)setNotice('Seçili kortejlerde değişiklik yapılamadı.');
      else {
        const deleted=changed.filter(item=>item.action==='deleted').length;
        const left=changed.filter(item=>item.action==='left').length;
        const summary=[deleted?deleted+' kortej kalıcı olarak silindi.':'',left?left+' kortejden ayrıldın.':''].filter(Boolean).join(' ');
        setNotice(summary+(done.size<now.length?' Diğerleri değişmedi.':''));
      }
    },'Kortejler kaldırılamadı. Bağlantını kontrol et.');
  }
  function permanentlyDeleteArchived(item:Archived){
    if(deleteArchived?.id!==item.id)return;
    void act(async()=>{
      await api(path(item.id,'delete'),session,'POST',{confirmDelete:true});
      setArchived(items=>items.filter(g=>g.id!==item.id));
      setGroups(items=>items.filter(g=>g.id!==item.id));
      setDeleteArchived(null);
      setNotice('Kortej arşivden de kalıcı olarak silindi.');
      await syncAfterChange();
    },'Kortej kalıcı olarak silinemedi. Bağlantını kontrol et.');
  }
  function restore(item:Archived){
    void act(async()=>{
      await api(path(item.id,'restore'),session,'POST',{});
      setArchived(items=>items.filter(g=>g.id!==item.id));
      setNotice('Kortej arşivden geri alındı.');
      await syncAfterChange();
    },'Kortej açılamadı. En fazla 20 aktif kortej oluşturulabilir.');
  }
  function appendMedia(groupId:string,message:Message,replyId:string|null){
    if(activeRef.current!==groupId)return;
    mutationRef.current++;
    setMessages(previous=>previous.some(m=>m.id===message.id)?previous:[...previous,message]);
    if(replyId)setReplyDraft(previous=>previous?.id===replyId?null:previous);
  }
  return <dialog ref={dialog} onCancel={onClose} aria-labelledby="pilot-groups-title"
    className="fixed inset-0 m-auto max-h-[87dvh] w-[min(94vw,38rem)] overflow-auto rounded-2xl border border-[#566987] bg-[#101827] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/75">
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#303c53] bg-[#101827] p-3">
      {group?<button type="button" onClick={()=>open(null)} className="rounded-lg border border-[#566987] p-2" aria-label="Kortej listesine dön"><ArrowLeft size={18}/></button>:<Users size={23} className="text-[#a5d4ff]" aria-hidden="true"/>}
      <div className="min-w-0 flex-1"><h2 id="pilot-groups-title" className="break-words text-lg font-semibold">{group?.name||'Kortejler'}</h2>
      <p className="text-xs text-[#c5d2e6]">{group?group.memberCount+' üye':'Yalnızca davetle katılım'}</p></div>
      {onRid&&<PilotRidButton onOpen={onRid} disabled={busy}/>}
      <button type="button" autoFocus onClick={onClose} className="rounded-lg border border-[#566987] p-2" aria-label="Kortejleri kapat"><X size={18}/></button>
    </header>
    <div className="space-y-3 p-3">
      {notice&&<p className="rounded-lg border border-[#566987] bg-[#17243a] p-2 text-sm text-[#edf3ff]" role="status">{notice}</p>}
      {group?<div key={'group:'+group.id} className="space-y-3">
        <PilotRideMeetup key={group.id} groupId={group.id} owner={group.owner} session={session}/>
        <button type="button" onClick={()=>setMapOpen(true)} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[#72a4b2] bg-[#1b3d4b] px-3 text-sm font-semibold"><Route size={18}/> Canlı kortej haritası</button>
        {mapOpen&&<PilotConvoyMap session={session} groupId={group.id} groupName={group.name} onClose={()=>setMapOpen(false)}/>}
        <button type="button" onClick={toggleManage} aria-expanded={manage} className="rounded-lg border border-[#566987] px-3 py-2 text-sm">{group.owner?'Korteji yönet':'Kortej üyeleri ve ayarlar'}</button>
        {manage&&<section aria-label="Kortej üyeleri ve yönetimi" className="space-y-3 rounded-xl border border-[#303c53] p-3">
          {group.owner&&<form onSubmit={renameGroup} className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-xs">Yeni kortej adı<input value={rename} onChange={e=>setRename(e.target.value)} minLength={2} maxLength={60} required className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
            <button disabled={busy||!!confirmation||rename.trim().length<2||rename.trim()===group.name} type="submit" className="rounded-lg border border-[#566987] px-3 py-2 text-sm disabled:opacity-50">Adı değiştir</button>
          </form>}
          <h3 className="font-semibold">Üyeler</h3>
          {!members?<p className="text-sm text-[#c5d2e6]">Üye listesi yükleniyor…</p>:<ul className="space-y-2">
            {members.map(member=><li key={member.id} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 break-words">{member.name}{member.owner?' · Yönetici':''}</span>
              {group.owner&&!member.owner&&<button type="button" disabled={busy||!!confirmation} className="shrink-0 rounded-lg border border-[#566987] px-2 py-1" onClick={()=>setConfirmation({action:'remove',member,label:member.name+' kortejden çıkarılsın mı?'})}>Çıkar<span className="sr-only">{': '+member.name}</span></button>}
            </li>)}
          </ul>}
          {!confirmation&&<button type="button" disabled={busy} className="rounded-lg border border-red-800 px-3 py-2 text-sm text-red-200" onClick={()=>setConfirmation(group.owner?
            {action:'delete',label:'“'+group.name+'” kalıcı olarak silinsin mi? Kortej, mesajları, davetleri ve buluşma bilgileri tüm üyeler için silinir. Arşivde kalmaz ve geri alınamaz.'}:
            {action:'leave',label:'Kortejden ayrılmak istediğine emin misin? Yeniden katılmak için davet gerekir.'})}>{group.owner?'Korteji kalıcı olarak sil':'Kortejden ayrıl'}</button>}
          {confirmation&&<div role="group" aria-label="İşlemi onayla" className="space-y-2 rounded-lg border border-red-900 p-2">
            <p className="text-sm">{confirmation.label}</p><div className="flex flex-wrap gap-2">
            <button type="button" onClick={confirm} disabled={busy} className="min-h-11 rounded-lg bg-red-900 px-3 py-2 text-sm">{confirmation.action==='delete'?'Kalıcı sil':'Onayla'}</button>
            <button type="button" onClick={()=>setConfirmation(null)} disabled={busy} className="rounded-lg border border-[#566987] px-3 py-2 text-sm">Vazgeç</button></div>
          </div>}
        </section>}

        {group.owner&&peers.length>0&&<form onSubmit={invite} className="flex flex-wrap items-end gap-2 rounded-xl border border-[#303c53] p-2">
          <label className="min-w-0 flex-1 text-xs">Sürücü davet et
            <select value={rider} onChange={e=>setRider(e.target.value)} className="biker-input mt-1 block w-full min-w-0 rounded-lg px-2 py-2 text-base">
              <option value="">Sürücü seç</option>{peers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <button type="submit" disabled={!rider||busy} className="rounded-lg border border-[#566987] px-3 py-2 text-sm disabled:opacity-50">Davet et</button>
        </form>}
        <div role="log" aria-label="Kortej mesajları" className="max-h-[40dvh] min-h-[20dvh] space-y-2 overflow-y-auto rounded-xl border border-[#303c53] p-2">
          {!messages.length&&<p className="p-2 text-sm text-[#c5d2e6]">{messagesLoaded?'Henüz mesaj yok.':'Mesajlar yükleniyor…'}</p>}
          {messages.map(message=>{
            const gif=parseMotoGif(message.text);
            const mine=message.senderId===session.user.id;
            return <PilotSwipeQuote key={message.id} disabled={busy} onQuote={()=>quoteMessage(message)} data-mine={mine}
              className={'riders-message-bubble max-w-[90%] px-2.5 py-1.5 '+(mine?'ml-auto':'mr-auto')}>
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 break-words text-xs font-semibold text-[#ffd5e3]">{sender(message)}</p>
                <button type="button" aria-label="Kortej mesajı seçenekleri" aria-expanded={toolsMessage===message.id} onClick={()=>setToolsMessage(old=>old===message.id?'':message.id)}
                  className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-black/25"><MoreHorizontal size={17} aria-hidden="true"/></button>
              </div>
              {toolsMessage===message.id&&<div aria-label="Kortej mesajı işlemleri" className="mb-2 flex flex-wrap gap-1 rounded-lg border border-[#4a6381] bg-[#0d192d] p-1">
                <button type="button" disabled={busy} className="flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md px-2 text-xs hover:bg-[#293d5c]" onClick={()=>{setToolsMessage('');quoteMessage(message);}}><Reply size={14} aria-hidden="true"/>Yanıtla</button>
                <button type="button" disabled={busy} className="flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md px-2 text-xs text-[#ffb7c9] hover:bg-[#293d5c]" onClick={()=>{setToolsMessage('');hideMessage(message);}}><Trash2 size={14} aria-hidden="true"/>Benden sil</button>
              </div>}
              {message.replyTo&&<blockquote className="riders-message-quote my-1 min-w-0 px-2 py-1.5 text-xs">
                <p className="truncate font-semibold text-[#c0e8ff]">{sender(message.replyTo)}</p>
                <p className="line-clamp-2 break-words text-[#d3deef]">{quoteText(message.replyTo.text)}</p>
              </blockquote>}
              {message.text===convoyMediaMarker?<PilotConvoyMediaPlayback groupId={group.id} messageId={message.id} session={session}/>:message.text===convoyVoiceMarker?<PilotConvoyVoicePlayback groupId={group.id} messageId={message.id} session={session}/>:gif?<PilotMotoGif id={gif}/>:<p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>}
              {Number.isFinite(Date.parse(message.createdAt))&&<time dateTime={message.createdAt} className="text-[11px] text-[#c5d2e6]">{clock.format(new Date(message.createdAt))}</time>}
            </PilotSwipeQuote>;
          })}<div ref={bottom}/>
        </div>
        <details key={group.id} ref={quickMessages} className="rounded-lg border border-[#36465e] px-2">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm font-semibold text-[#c5d2e6] [&::-webkit-details-marker]:hidden">
            <Route size={16} className="text-[#a5d4ff]" aria-hidden="true"/> Hazır mesajlar
          </summary>
          <div className="pb-2"><PilotRideQuickMessages draft={draft} disabled={busy} onChoose={next=>{
            setDraft(next);if(quickMessages.current)quickMessages.current.open=false;
            groupMessageField.current?.focus();
          }}/></div>
        </details>
        <details key={'alerts:'+group.id} ref={roadAlertDetails} className="rounded-lg border border-[#836449] px-2">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm font-semibold text-[#ffe0a4] [&::-webkit-details-marker]:hidden">
            <AlertTriangle size={16} aria-hidden="true"/> Hazır yol uyarıları
          </summary>
          <div aria-label="Yol uyarısı seçenekleri" className="grid grid-cols-2 gap-1.5 pb-2">
            <p className="col-span-2 text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. Uyarı taslağa eklenir; gönderene kadar kimseye gitmez.</p>
            {roadAlerts.map(({id,label,Icon})=><button type="button" key={id} disabled={busy} onClick={()=>prepareRoadAlert(id)}
              className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg border border-[#836449] bg-[#403122] px-2 py-1 text-left text-xs font-semibold text-[#fff0cd] hover:bg-[#563e25] disabled:opacity-50">
              <Icon size={16} className="shrink-0 text-[#ffcd77]" aria-hidden="true"/>{label}
            </button>)}
          </div>
        </details>
        <PilotConvoyVideo key={group.id} groupId={group.id} groupName={group.name} session={session} disabled={busy}/>
        {onRid?<PilotRidButton onOpen={onRid} disabled={busy} label="Vınvın · Sesli komut" wide/>:<PilotGroupVoice key={'voice:'+group.id} disabled={busy} onOpenMap={()=>setMapOpen(true)} onAlert={prepareRoadAlert}/>}
        {replyDraft&&<div className="flex items-center gap-2 rounded-lg border border-[#36465e] px-2 py-1" aria-label="Kortej yanıt taslağı">
          <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#c0e8ff]">{sender(replyDraft)} · Yanıt</p>
            <p className="truncate text-xs text-[#d3deef]">{quoteText(replyDraft.text)}</p></div>
          <button type="button" aria-label="Kortej yanıtını kaldır" onClick={()=>setReplyDraft(null)} className="grid size-9 shrink-0 place-items-center rounded-lg border border-[#566987]"><X size={16}/></button>
        </div>}
        {gifDraft&&<div className="flex items-start gap-2 rounded-lg border border-[#36465e] p-2" aria-label="Kortej GIF önizlemesi">
          <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#c0e8ff]">{motoGifLabel(gifDraft)} · Gönderilmedi</p><PilotMotoGif id={gifDraft}/></div>
          <button type="button" aria-label="Kortej GIF seçimini kaldır" onClick={()=>setGifDraft(null)} className="grid size-9 shrink-0 place-items-center rounded-lg border border-[#566987]"><X size={16}/></button>
        </div>}
        <details key={'moto:'+group.id} ref={motoPicker} className="rounded-lg border border-[#36465e] px-2">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm font-semibold text-[#c5d2e6] [&::-webkit-details-marker]:hidden">
            <Smile size={16} className="text-[#a5d4ff]" aria-hidden="true"/> Emoji / GIF
          </summary>
          <div className="pb-2"><PilotMotoPicker disabled={busy} onEmoji={emoji=>{
            setDraft(old=>old.length+emoji.length<=4000?old+emoji:old);
            if(motoPicker.current)motoPicker.current.open=false;
            groupMessageField.current?.focus();
          }} onGif={id=>{
            setGifDraft(id);
            if(motoPicker.current)motoPicker.current.open=false;
            groupMessageField.current?.focus();
          }}/></div>
        </details>
        <div className="flex flex-wrap items-start gap-2">
          <PilotConvoyMedia groupId={group.id} session={session} disabled={busy} replyTo={replyDraft?.id}
            onSent={(message,replyId)=>appendMedia(group.id,message,replyId)}/>
          <PilotConvoyVoice groupId={group.id} session={session} disabled={busy} replyTo={replyDraft?.id}
            onSent={(message,replyId)=>appendMedia(group.id,message,replyId)}/>
        </div>
        <form onSubmit={send} className="flex items-center gap-2">
          <input ref={groupMessageField} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Korteje mesaj yaz…" aria-label="Kortej mesajı" maxLength={4000} className="biker-input min-w-0 flex-1 rounded-lg p-2 text-base"/>
          <button type="submit" disabled={busy||(!draft.trim()&&!gifDraft)} aria-label={gifDraft?'Kortej GIF’ini gönder':'Kortej mesajını gönder'} className="rounded-lg bg-[#a52e57] p-3 disabled:opacity-50"><Send size={18}/></button>
        </form>
      </div>:<div key="group-list" className="space-y-3">
        <form onSubmit={create} className="space-y-2 rounded-xl border border-[#303c53] p-2">
          <label className="text-sm">Kortej adı<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={60} required placeholder="Örn. Hafta sonu sürüşü" className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
          <button type="submit" disabled={busy||name.trim().length<2} className="flex items-center gap-2 rounded-lg bg-[#a52e57] px-3 py-2 text-sm disabled:opacity-50"><Plus size={16}/>Kortej oluştur</button>
        </form>
        {!!invites.length&&<section aria-label="Kortej davetleri" className="space-y-2"><h3 className="font-semibold">Davetler</h3>
          {invites.map(item=><div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#303c53] p-2">
            <p className="min-w-[7rem] flex-1 break-words text-sm">{item.name}<span className="block text-xs text-[#c5d2e6]">{item.ownerName} davet etti</span></p>
            <button type="button" disabled={busy} className="rounded-lg bg-green-800 px-2 py-2 text-sm" onClick={()=>answer(item.id,true)}>Katıl</button>
            <button type="button" disabled={busy} className="rounded-lg border border-[#566987] px-2 py-2 text-sm" onClick={()=>answer(item.id,false)}>Reddet</button>
          </div>)}
        </section>}
        {!!archived.length&&<details className="rounded-xl border border-[#303c53] p-3">
          <summary className="cursor-pointer font-medium">Arşivdeki kortejler ({archived.length})</summary>
          <ul className="mt-2 space-y-2">{archived.map(item=><li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-[#303c53] p-2 text-sm">
            <span className="min-w-[6rem] flex-1 break-words">{item.name}</span>
            <button type="button" disabled={busy||!!deleteArchived} onClick={()=>restore(item)} className="min-h-11 rounded-lg border border-[#566987] px-2">Geri al<span className="sr-only">{': '+item.name}</span></button>
            <button type="button" disabled={busy||!!deleteArchived} onClick={()=>setDeleteArchived(item)} aria-label={'Sil: '+item.name} className="min-h-11 rounded-lg border border-red-800 px-2 text-red-200">Sil</button>
            {deleteArchived?.id===item.id&&<div role="group" aria-label="Arşivden kalıcı silme onayı" className="w-full space-y-2 rounded-lg border border-red-800 p-2">
              <p>“{item.name}” arşivden de kalıcı olarak silinsin mi? Mesajlar ve buluşma bilgileri geri alınamaz.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={()=>permanentlyDeleteArchived(item)} className="min-h-11 rounded-lg bg-red-900 px-3">Kalıcı sil</button>
                <button type="button" disabled={busy} onClick={()=>setDeleteArchived(null)} className="min-h-11 rounded-lg border border-[#566987] px-3">Vazgeç</button>
              </div>
            </div>}
          </li>)}</ul>
        </details>}
        <section aria-label="Kortej listesi" className="space-y-2">
          {!!groups.length&&<div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Kortejlerim</h3>
            <button onClick={()=>{setListManage(!listManage);setChosen([]);setBulkConfirm(false);}} type="button" disabled={busy} aria-pressed={listManage} className="min-h-11 rounded-lg border border-[#566987] px-2.5 text-xs">{listManage?'Bitti':'Kortejleri yönet'}</button>
          </div>}
          {listManage&&!!groups.length&&<div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy||bulkConfirm} onClick={()=>setChosen(pendingGroups.length===groups.length?[]:groups.map(item=>item.id))} className="min-h-11 rounded-lg border border-[#566987] px-2.5 text-xs">{pendingGroups.length===groups.length?'Seçimi kaldır':'Tümünü seç'}</button>
            <button type="button" disabled={!pendingGroups.length||busy||bulkConfirm} onClick={()=>setBulkConfirm(true)} className="min-h-11 rounded-lg bg-[#a52e57] px-2.5 text-xs disabled:opacity-50">Sil / ayrıl ({pendingGroups.length})</button>
          </div>}
          {bulkConfirm&&<div role="group" aria-label="Kortejleri silme veya ayrılma onayı" className="space-y-2 rounded-lg border border-[#9d4367] px-3 py-2">
            {!!pendingGroups.filter(item=>item.owner).length&&<p className="text-sm">Yönettiğin {pendingGroups.filter(item=>item.owner).length} kortej tüm üyeler için mesajlarıyla birlikte kalıcı olarak silinecek. Arşivde kalmaz ve geri alınamaz.</p>}
            {!!pendingGroups.filter(item=>!item.owner).length&&<p className="text-sm">Üyesi olduğun {pendingGroups.filter(item=>!item.owner).length} kortejden ayrılacaksın. Bu kortejler diğer üyeler için silinmez.</p>}
            <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!pendingGroups.length} onClick={bulkRemove} className="min-h-11 rounded-lg bg-red-900 px-3 text-sm">{pendingGroups.some(item=>item.owner)?'Kalıcı silmeyi onayla':'Ayrılmayı onayla'}</button>
            <button type="button" disabled={busy} onClick={()=>setBulkConfirm(false)} className="min-h-11 rounded-lg border border-[#566987] px-3 text-sm">Vazgeç</button></div>
          </div>}
          {groups.length===0?<p className="p-2 text-sm text-[#c5d2e6]">{loaded?'Henüz bir korteje katılmadın.':'Kortejler yükleniyor…'}</p>:
            groups.map(item=><div key={item.id} className="flex items-center gap-2">
              {listManage&&<input type="checkbox" checked={chosen.includes(item.id)} disabled={busy||bulkConfirm} onChange={()=>setChosen(list=>list.includes(item.id)?list.filter(id=>id!==item.id):[...list,item.id])} aria-label={item.name+' seç'} className="h-5 w-5 shrink-0 accent-[#ff9bbd]"/>}
              <button type="button" disabled={busy||bulkConfirm} onClick={()=>listManage?setChosen(list=>list.includes(item.id)?list.filter(id=>id!==item.id):[...list,item.id]):open(item)} className="block min-w-0 flex-1 rounded-xl border border-[#303c53] bg-[#17243a] p-3 text-left">
                <span className="block break-words font-semibold">{item.name}</span><span className="text-xs text-[#c5d2e6]">{item.memberCount} üye{item.owner?' · Yönetici':''}</span>
              </button>
            </div>)}
        </section>
      </div>}
    </div>
  </dialog>;
}
