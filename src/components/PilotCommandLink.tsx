import {useState} from 'react';
import {CalendarDays} from 'lucide-react';
import {api,type Session} from '../services/pilot';

const portal='https://dijital-evren.pages.dev/komuta';
export function PilotCommandLink({session}:{session:Session}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function connect(){
  if(busy)return;
  setBusy(true);setNotice('');
  try{
   const {token}=await api<{token:string}>('/command/link',session,'POST');
   if(!/^[a-f0-9]{64}$/.test(token))throw Error();
   window.location.assign(portal+'#riders-link='+token);
  }catch{setNotice('Bağlantı kurulamadı. Tekrar dene.');}
  finally{setBusy(false);}
 }
 async function disconnect(){
  if(busy)return;
  setBusy(true);setNotice('');
  try{await api('/command/link',session,'DELETE');setNotice('Komuta Merkezi bağlantısı kesildi.');}
  catch{setNotice('Bağlantı kesilemedi. Tekrar dene.');}
  finally{setBusy(false);}
 }
 return <section className="mt-4 rounded-xl border border-[#36465e] p-3" aria-label="Komuta Merkezi bağlantısı">
  <h3 className="flex items-center gap-2 text-base"><CalendarDays size={17} aria-hidden="true"/>Komuta Merkezi</h3>
  <p className="mt-1 text-xs text-[#c5d2e6]">Yalnızca yaklaşan kortejin tarih ve saati gösterilir. Konum, grup bilgisi ve sohbet paylaşılmaz. Kendi cihazında bağla.</p>
  <div className="mt-2 flex flex-wrap gap-2">
   <button type="button" className="riders-bay-control" disabled={busy} onClick={()=>void connect()}>Komuta Merkezi’ne bağla</button>
   <button type="button" className="riders-bay-control" disabled={busy} onClick={()=>void disconnect()}>Bağı kes</button>
  </div>
  {notice&&<p className="mt-2 text-xs text-[#d5e0f3]" role="status">{notice}</p>}
 </section>;
}
