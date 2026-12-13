import {useState} from 'react';
import {api,type Rider,type Session} from '../services/pilot';

const contactLink='https://bizbize-riders-pilot.vercel.app/#kisi=';
export function PilotPrivateContacts({session,onAdded}:{session:Session;onAdded:(rider:Rider)=>void}){
 const [generated,setGenerated]=useState('');
 const [pasted,setPasted]=useState(()=>{
  const url=new URL(window.location.href);
  return /^#kisi=[a-f0-9]{32}$/.test(url.hash)?contactLink+url.hash.slice(6):'';
 });
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 async function create() {
  setBusy(true);setNotice('');
  try{const {code}=await api<{code:string}>('/contacts/link',session,'POST');setGenerated(contactLink+code);}
  catch{setNotice('Bağlantı oluşturulamadı. Biraz sonra tekrar dene.');}
  finally{setBusy(false);}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(generated);setNotice('Bağlantı kopyalandı.');}
  catch{setNotice('Bağlantıya uzun basıp kopyalayabilirsin.');}
 }
 async function add(){
  const raw=pasted.trim();
  const code=/^[a-f0-9]{32}$/.test(raw)?raw:raw.startsWith(contactLink)?raw.slice(contactLink.length):'';
  if(!/^[a-f0-9]{32}$/.test(code)){setNotice('Bir Riders kişi bağlantısı yapıştır.');return;}
  setBusy(true);setNotice('');
  try{
    const {peer}=await api<{peer:Rider}>('/contacts/add',session,'POST',{code});
    if(window.location.hash==='#kisi='+code)history.replaceState(history.state,'',window.location.pathname+window.location.search);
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
     <button type="button" className="min-h-11 rounded-lg border border-[#526583] px-3" onClick={()=>void copy()}>Kopyala</button>
   </div>}
   <label className="mt-3 block text-sm">Arkadaşının bağlantısı
     <input className="biker-input mt-1 block w-full rounded-lg p-2" autoCapitalize="none" autoComplete="off" spellCheck={false}
       value={pasted} maxLength={220} placeholder="Kişi bağlantısını yapıştır" onChange={e=>setPasted(e.target.value)}/>
   </label>
   <button className="mt-2 min-h-11 w-full rounded-lg border border-[#526583] px-3" type="button" disabled={busy||!pasted.trim()} onClick={()=>void add()}>Kişiyi ekle</button>
   {notice&&<p className="mt-2 text-sm" role="status">{notice}</p>}
 </details>;
}
