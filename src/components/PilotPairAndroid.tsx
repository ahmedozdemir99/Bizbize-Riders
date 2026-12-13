import {useEffect,useRef,useState} from 'react';
import {api,PilotError,type Session} from '../services/pilot';
type PairCode={code:string;expiresAt:string};
export function PilotPairAndroid({session}:{session:Session}){
 const [pair,setPair]=useState<PairCode|null>(null);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>{
  if(!pair)return;
  const timer=setTimeout(()=>{setPair(null);setNotice('Kodun süresi doldu. Yeni kod oluşturabilirsin.');},Math.max(0,Date.parse(pair.expiresAt)-Date.now()));
  return()=>clearTimeout(timer);
 },[pair]);
 async function issue(){
  if(pending.current)return;
  setNotice('');setPair(null);setBusy(true);
  const c=new AbortController();pending.current=c;
  try{
   const next=await api<PairCode>('/device-pair',session,'POST',{},c.signal);
   if(!/^[a-f0-9]{32}$/.test(next.code)||!Number.isFinite(Date.parse(next.expiresAt)))throw Error('unexpected_pair');
   if(!c.signal.aborted)setPair(next);
  }catch(error){
   if(!c.signal.aborted)setNotice(error instanceof PilotError&&error.status===429?'Bir dakika bekleyip yeniden dene.':'Kod oluşturulamadı. Web oturumunu kapatmadan tekrar dene.');
  }finally{
   pending.current=null;
   if(!c.signal.aborted)setBusy(false);
  }
 }
 async function copy(code:string){
  try{await navigator.clipboard.writeText(code);setNotice('Kod kopyalandı. APK’ya yapıştır.');}
  catch{setNotice('Koda uzun basıp kopyala.');}
 }
 return <div className="mt-3 space-y-2 rounded-xl border border-[#566987] p-3">
  <h3 className="font-semibold">Bu hesabı Android’e bağla</h3>
  <p className="text-xs text-[#c5d2e6]">APK’da Mevcut hesabımı bağla seçeneğini aç. Kod 5 dakika geçerli ve tek kullanımlıktır. Başka kimseyle paylaşma.</p>
  {pair?<div className="flex flex-wrap items-center gap-2">
   <code className="select-all break-all rounded-md bg-[#223453] px-2 py-1.5 text-sm" aria-label="Android eşleştirme kodu">{pair.code.match(/.{4}/g)?.join('-')}</code>
   <button type="button" className="min-h-11 rounded-lg border border-[#566987] px-3 text-sm" onClick={()=>void copy(pair.code)}>Kodu kopyala</button>
  </div>:<button type="button" disabled={busy} onClick={()=>void issue()} className="min-h-11 rounded-lg border border-[#566987] px-3 text-sm disabled:opacity-50">{busy?'Hazırlanıyor…':'Eşleştirme kodu oluştur'}</button>}
  {notice&&<p role="status" className="text-xs text-[#addbff]">{notice}</p>}
 </div>;
}
