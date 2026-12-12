import {useEffect,useRef,useState,type FormEvent} from 'react';
import {CalendarDays,Check,MapPin,Route} from 'lucide-react';
import {api,PilotError,type Session} from '../services/pilot';
import {PilotRideMap} from './PilotRideMap';

type Meetup={startsAt:string;meetingPoint:string;route:string;revision:number;going:boolean;attendeeCount:number};
const date=new Intl.DateTimeFormat('tr-TR',{dateStyle:'long',timeStyle:'short'});
function localInput(utc:string){
 const d=new Date(utc);if(!Number.isFinite(+d))return '';
 return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function meetupError(error:unknown){
 if(error instanceof PilotError&&error.status===409)return 'Buluşma değişti veya saati geçti. Güncel kartı kontrol et.';
 if(error instanceof PilotError&&error.status===429)return 'Çok sık işlem yapıldı. Biraz bekle.';
 return 'İşlem tamamlanamadı. Bağlantını ve bilgileri kontrol et.';
}
export function PilotRideMeetup({groupId,owner,session,mapRequest=0}:{groupId:string;owner:boolean;session:Session;mapRequest?:number}){
 const base='/ride-groups/'+encodeURIComponent(groupId);
 const [meetup,setMeetup]=useState<Meetup|null>(null);
 const [loaded,setLoaded]=useState(false);
 const [editing,setEditing]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [when,setWhen]=useState('');
 const [point,setPoint]=useState('');
 const [route,setRoute]=useState('');
 const editingRev=useRef(0);
 const pending=useRef(false);
 const generation=useRef(0);
 const alive=useRef(false);
 const running=useRef(false);

 const refresh=async(quiet=false,force=false)=>{
   if(!alive.current||(!force&&(document.hidden||pending.current||running.current)))return;
   running.current=true;
   const current=++generation.current;
   try{
     const result=await api<{meetup:Meetup|null}>(base+'/meetup',session);
     if(alive.current&&current===generation.current){setMeetup(result.meetup);setLoaded(true);}
   }catch(e){
     if(alive.current&&current===generation.current){
       if(e instanceof PilotError&&e.status===404){setMeetup(null);setLoaded(false);}
       if(!quiet)setError('Buluşma bilgisi alınamadı.');
     }
   }finally{if(current===generation.current)running.current=false;}
 };
 useEffect(()=>{
   alive.current=true;
   void refresh(false,true);
   const focus=()=>void refresh(true);
   const timer=setInterval(focus,12000);
   document.addEventListener('visibilitychange',focus);
   return()=>{alive.current=false;generation.current++;running.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',focus);};
 },[groupId,session]);
 function edit(){
   editingRev.current=meetup?.revision||0;
   setWhen(meetup?localInput(meetup.startsAt):'');setPoint(meetup?.meetingPoint||'');setRoute(meetup?.route||'');
   setError('');setEditing(true);
 }
 async function change(path:string,data:object,after?:()=>void){
   if(pending.current)return;
   pending.current=true;
   generation.current++;
   setBusy(true);setError('');
   try{
     await api(base+path,session,'POST',data);
     if(alive.current){after?.();await refresh(false,true);}
   }catch(e){
     if(alive.current){setError(meetupError(e));await refresh(true,true);}
   }finally{pending.current=false;if(alive.current)setBusy(false);}
 }
 function save(e:FormEvent){
   e.preventDefault();
   const d=new Date(when);
   if(!Number.isFinite(+d)||+d<=Date.now()||+d>Date.now()+366*86400000||point.trim().length<2||route.trim().length<2){
     setError('Gelecekte bir tarih, buluşma noktası ve rota yaz.');return;
   }
   void change('/meetup',{startsAt:d.toISOString(),meetingPoint:point.trim(),route:route.trim(),revision:editingRev.current},()=>setEditing(false));
 }
 const isPast=!!meetup&&Date.parse(meetup.startsAt)<=Date.now();
 return <section aria-label="Kortej buluşması" className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/70 p-3 text-slate-100">
   <div className="flex flex-wrap items-center justify-between gap-2">
     <h3 className="flex items-center gap-2 font-semibold"><CalendarDays size={18} className="text-rose-300" aria-hidden="true"/>Kortej buluşması</h3>
     {loaded&&owner&&!editing&&<button type="button" onClick={edit} className="rounded-lg border border-slate-600 px-3 py-2 text-xs">{meetup?'Buluşmayı düzenle':'Buluşma oluştur'}</button>}
   </div>
   {error&&<p role="alert" className="text-sm text-rose-200">{error}</p>}
   {!loaded&&!editing&&<button type="button" onClick={()=>{setError('');void refresh(false,true);}} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Buluşmayı yenile</button>}
   {loaded&&!editing&&!meetup&&<p className="text-sm text-slate-300">Henüz buluşma planlanmadı.</p>}
   {editing?<form aria-label="Buluşma düzenle" onSubmit={save} className="space-y-2">
     <label className="block text-sm">Tarih ve saat<input type="datetime-local" required value={when} onChange={e=>setWhen(e.target.value)} className="biker-input mt-1 block w-full min-w-0 rounded-lg p-2 text-base [color-scheme:dark]"/></label>
     <label className="block text-sm">Buluşma noktası<input required minLength={2} maxLength={180} value={point} onChange={e=>setPoint(e.target.value)} className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
     <label className="block text-sm">Rota<textarea required minLength={2} maxLength={1200} rows={2} value={route} onChange={e=>setRoute(e.target.value)} className="biker-input mt-1 block w-full rounded-lg p-2 text-base"/></label>
     <p className="text-xs text-slate-300">Haritada pin göstermek için noktayı enlem, boylam olarak yaz (ör. 41.01, 39.72). Rota duraklarını ayrı satırlara yazabilirsin.</p>
     <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} className="rounded-lg bg-rose-900 px-3 py-2 text-sm disabled:opacity-50">Buluşmayı kaydet</button>
     <button type="button" disabled={busy} onClick={()=>{setEditing(false);setError('');}} className="rounded-lg border border-slate-600 px-3 py-2 text-sm">Vazgeç</button></div>
   </form>:meetup&&<>
     <time dateTime={meetup.startsAt} className="block break-words text-sm font-semibold text-rose-200">{date.format(new Date(meetup.startsAt))}</time>
     <dl className="space-y-2 text-sm">
       <div className="flex items-start gap-2"><MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-300"/><div className="min-w-0"><dt className="text-xs text-slate-300">Buluşma noktası</dt><dd className="break-words">{meetup.meetingPoint}</dd></div></div>
       <div className="flex items-start gap-2"><Route size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-300"/><div className="min-w-0"><dt className="text-xs text-slate-300">Rota</dt><dd className="whitespace-pre-wrap break-words">{meetup.route}</dd></div></div>
     </dl>
     <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-2"><span className="text-xs text-slate-300">{meetup.attendeeCount} kişi katılıyor</span>
       {isPast?<span className="text-xs text-slate-400">Buluşma saati geçti</span>:<button type="button" aria-label="Katılıyorum" aria-pressed={meetup.going} disabled={busy} onClick={()=>void change('/meetup-rsvp',{going:!meetup.going,revision:meetup.revision})} className={`flex items-center gap-1 rounded-lg px-3 py-2 text-sm disabled:opacity-50 ${meetup.going?'border border-emerald-500 text-emerald-200':'bg-rose-900 text-white'}`}><Check size={16} aria-hidden="true"/>{meetup.going?'Katılıyorum ✓':'Katılıyorum'}</button>}
     </div>
   </>}
   {!editing&&<PilotRideMap key={groupId} loaded={loaded} meetingPoint={meetup?.meetingPoint} route={meetup?.route} requestOpen={mapRequest}/>}
 </section>;
}
