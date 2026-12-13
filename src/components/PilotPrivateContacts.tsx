import {isRidersAndroid,ridersAndroid} from '../services/androidPush';
import {useEffect,useState} from 'react';
import {parsePilotContactLink,pilotContactLink} from '../services/pilotContactLink';
import {api,type Rider,type Session} from '../services/pilot';

export function PilotPrivateContacts({session,onAdded,initialCode,onConsumed}:{session:Session;onAdded:(rider:Rider)=>void;initialCode:string;onConsumed:()=>void}){
 const [generated,setGenerated]=useState('');
 const [pasted,setPasted]=useState(()=>pilotContactLink(initialCode));
 useEffect(()=>{if(initialCode)setPasted(pilotContactLink(initialCode));},[initialCode]);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 async function create() {
  setBusy(true);setNotice('');
  try{const {code}=await api<{code:string}>('/contacts/link',session,'POST');setGenerated(pilotContactLink(code));}
  catch{setNotice('Bağlantı oluşturulamadı. Biraz sonra tekrar dene.');}
  finally{setBusy(false);}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(generated);setNotice('Bağlantı kopyalandı.');}
  catch{setNotice('Bağlantıya uzun basıp kopyalayabilirsin.');}
 }
 async function share(){
  if(isRidersAndroid()){try{await ridersAndroid.shareContact({code:parsePilotContactLink(generated)});}catch{await copy();}return;}
  if(!navigator.share){await copy();return;}
  try{await navigator.share({title:'BizBize Riders',text:'Riders’da beni ekle',url:generated});}
  catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))await copy();}
 }
 async function add(){
  const code=parsePilotContactLink(pasted);
  if(!/^[a-f0-9]{32}$/.test(code)){setNotice('Bir Riders kişi bağlantısı yapıştır.');return;}
  setBusy(true);setNotice('');
  try{
    const {peer}=await api<{peer:Rider}>('/contacts/add',session,'POST',{code});
    if(code===initialCode)onConsumed();
    setPasted('');onAdded(peer);
  }catch{setNotice('Bağlantı geçersiz, kullanılmış veya süresi dolmuş. Arkadaşından yenisini iste.');}
  finally{setBusy(false);}
 }
 return <details className="my-3 rounded-xl border border-[#526583] p-3" open={pasted?true:undefined}>
   <summary className="cursor-pointer py-2 font-semibold">Kişi ekle veya davet et</summary>
   <p className="mb-3 text-sm text-[#c5d2e6]">Bağlantıyı yalnız eklemek istediğin kişiye gönder. Tek kullanımlık ve 24 saat geçerli. Hesabına giriş vermez.</p>
   <button type="button" className="min-h-11 w-full rounded-lg bg-[#a52e57] px-3 text-sm font-semibold" disabled={busy} onClick={()=>void create()}>Kişi bağlantısı oluştur</button>
   {generated&&<div className="my-2 flex flex-wrap gap-2">
     <input aria-label="Oluşturulan kişi bağlantısı" className="biker-input min-w-0 flex-1 rounded-lg p-2" readOnly value={generated} onFocus={e=>e.target.select()}/>
     <button type="button" className="min-h-11 rounded-lg border border-[#526583] px-3" onClick={()=>void share()}>Paylaş</button>
     <button type="button" className="min-h-11 rounded-lg border border-[#526583] px-3" onClick={()=>void copy()}>Kopyala</button>
   </div>}
   <label className="mt-3 block text-sm">Arkadaşının bağlantısı
     <input className="biker-input mt-1 block w-full rounded-lg p-2" autoCapitalize="none" autoComplete="off" spellCheck={false}
       value={pasted} maxLength={220} placeholder="Kişi bağlantısını yapıştır" onChange={e=>setPasted(e.target.value)}/>
   </label>
   <button className="mt-2 min-h-11 w-full rounded-lg border border-[#526583] px-3" type="button" disabled={busy||!pasted.trim()} onClick={()=>void add()}>{initialCode?'Kişiyi ekle ve sohbeti aç':'Kişiyi ekle'}</button>
   {notice&&<p className="mt-2 text-sm" role="status">{notice}</p>}
 </details>;
}
