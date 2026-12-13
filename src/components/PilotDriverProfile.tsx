import {useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {ImagePlus,UserRound,X} from 'lucide-react';
import {api,PilotError,type Rider,type Session} from '../services/pilot';
import {encodeProfilePhoto,loadRiderProfile,profileAvatarSource,storeRiderProfile,type RiderProfile} from '../services/pilotProfiles';

const initial=(name:string)=>Array.from(name.trim())[0]?.toLocaleUpperCase('tr-TR')||'·';
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#566987] px-3 text-sm disabled:opacity-50';
function Avatar({name,photo,look}:{name:string;photo?:string|null;look:string}){
 const src=profileAvatarSource(photo);
 const [failed,setFailed]=useState<string>();
 return <span aria-hidden="true" data-profile-photo={!!src&&failed!==src} className={look+' overflow-hidden'}>
   {src&&failed!==src?<img alt="" src={src} onError={()=>setFailed(src)} className="size-full object-cover"/>:initial(name)}
 </span>;
}

export function PilotDriverIdentity({session,rider,look,children}:{session:Session;rider:Rider;look:string;children?:(status:string)=>ReactNode}){
 const anchor=useRef<HTMLSpanElement>(null);
 const [entry,setEntry]=useState<RiderProfile>();
 useEffect(()=>{
   const node=anchor.current;
   if(!node)return;
   let live=true,visible=false;
   const refresh=()=>{if(visible&&!document.hidden)void loadRiderProfile(session,rider.id).then(value=>{if(live&&value)setEntry(value);});};
   const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
     visible=entries.some(item=>item.isIntersecting);refresh();
   }):null;
   if(observer)observer.observe(node);else{visible=true;refresh();}
   const time=window.setInterval(refresh,45000);
   document.addEventListener('visibilitychange',refresh);
   return ()=>{live=false;clearInterval(time);observer?.disconnect();document.removeEventListener('visibilitychange',refresh);};
 },[session,rider.id]);
 const profile=entry?.id===rider.id?entry:undefined;
 return <><span ref={anchor} className="flex shrink-0"><Avatar name={rider.name} photo={profile?.avatar} look={look}/></span>{children?.(profile?.status||'')}</>;
}

export function PilotDriverProfile({session,onClose}:{session:Session;onClose:()=>void}){
 const modal=useRef<HTMLDialogElement>(null);
 const mounted=useRef(false),operation=useRef(false);
 const [status,setStatus]=useState('');
 const [current,setCurrent]=useState<RiderProfile>();
 const [avatar,setAvatar]=useState<string|null|undefined>(undefined);
 const [saving,setSaving]=useState(false),[decoding,setDecoding]=useState(false);
 const [note,setNote]=useState('');
 useEffect(()=>{
   mounted.current=true;
   const dialog=modal.current;dialog?.showModal();
   const controller=new AbortController();
   api<{profile:RiderProfile}>('/profile',session,'GET',undefined,controller.signal).then(result=>{
     if(!controller.signal.aborted&&result.profile){setCurrent(result.profile);setStatus(result.profile.status);}
     else if(!controller.signal.aborted)setNote('Profil henüz hazır değil.');
   }).catch(()=>{if(!controller.signal.aborted)setNote('Profil yüklenemedi. Kapatıp yeniden açmayı dene.');});
   return ()=>{mounted.current=false;controller.abort();dialog?.close();};
 },[session]);
 const photo=avatar===undefined?current?.avatar:avatar;
 async function select(file?:File){
   if(!file||operation.current)return;
   operation.current=true;setDecoding(true);setNote('');
   try{const image=await encodeProfilePhoto(file);if(mounted.current)setAvatar(image);}
   catch(error){if(mounted.current)setNote(error instanceof Error?error.message:'Fotoğraf hazırlanamadı.');}
   finally{operation.current=false;if(mounted.current)setDecoding(false);}
 }
 async function save(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(!current||operation.current)return;
   operation.current=true;setSaving(true);setNote('');
   try{
     const result=await api<{profile:RiderProfile}>('/profile',session,'PATCH',{status,...(avatar!==undefined?{avatar}:{})});
     if(!result.profile)throw Error('Missing result');
     storeRiderProfile(session,result.profile);
     if(mounted.current){setCurrent(result.profile);setStatus(result.profile.status);setAvatar(undefined);setNote('Profil kaydedildi.');}
   }catch(error){if(mounted.current)setNote(error instanceof PilotError&&error.status===429?'Çok sık kaydettin. Bir dakika sonra tekrar dene.':'Profil kaydedilemedi. Değişikliklerin burada duruyor.');}
   finally{operation.current=false;if(mounted.current)setSaving(false);}
 }
 return <dialog ref={modal} aria-label="Sürücü profilim" className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,26rem)] overflow-auto rounded-2xl border border-[#566987] bg-[#101827] p-4 text-white backdrop:bg-black/75"
   onCancel={e=>{e.preventDefault();if(!saving)onClose();}}>
   <header className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><UserRound size={19}/>Sürücü profilim</h2>
    <button type="button" onClick={onClose} disabled={saving} aria-label="Profili kapat" className={button}><X size={19}/></button></header>
   <form onSubmit={save} className="mt-3 space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <Avatar name={session.user.name} photo={photo} look="riders-chat-avatar !size-14"/>
      <label className={button+' cursor-pointer'}><ImagePlus size={16}/>Fotoğraf seç
        <input type="file" aria-label="Profil fotoğrafı seç" accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
          disabled={!current||saving||decoding} className="sr-only" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void select(file);}}/>
      </label>
      {photo&&<button type="button" className={button} disabled={saving||decoding} onClick={()=>setAvatar(null)}>Fotoğrafı kaldır</button>}
    </div>
    <label className="block text-sm"><span className="font-semibold">Durum yazısı</span>
      <input aria-label="Durum yazısı" value={status} disabled={!current||saving} onChange={e=>setStatus(e.target.value)}
        maxLength={100} placeholder="Örn. Bu hafta sonu yoldayım." className="biker-input mt-1 w-full rounded-lg p-2 text-base"/>
    </label>
    <p className="text-xs text-[#c5d2e6]">Fotoğraf ve durum, Riders’a giriş yapmış sürücüler tarafından görülür. İkisini de kaldırabilirsin.</p>
    {note&&<p role="status" className="text-sm text-[#dcecff]">{note}</p>}
    <button type="submit" disabled={!current||saving||decoding||(status===current.status&&avatar===undefined)} className={button+' bg-[#a52e57]'}>{saving?'Kaydediliyor…':decoding?'Fotoğraf hazırlanıyor…':'Profili kaydet'}</button>
   </form>
 </dialog>;
}
