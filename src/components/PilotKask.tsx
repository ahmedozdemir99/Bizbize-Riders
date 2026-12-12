import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {Mic,Send,Square,Volume2,X} from 'lucide-react';
import {getPlaceWeather,getRouteForecast} from '../services/routeWeather';
import {identifyKaskIntent,kaskFollowup,kaskHelp,kaskPlaceAnswer,kaskRouteAnswer,kaskTraffic,type KaskContext} from '../services/kask';

export function KaskHelmet({size=24,className}:{size?:number;className?:string}){
 return <svg width={size} height={size} className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M17 4a11 11 0 0 0-11 11v6.3c0 2.5 2 4.7 4.6 5l11.9 1.2c2.2.2 4-1.3 4.3-3.4l.6-4.8-6.8-1.4a2.5 2.5 0 0 1 .5-5h5.5C25.3 7.6 21.7 4 17 4Z" fill="#a52e57" stroke="#f3c7da" strokeWidth="1.4" strokeLinejoin="round"/>
  <path d="M27 13h-7a2.5 2.5 0 0 0-.5 5l8 1.7.2-2.6a9 9 0 0 0-.7-4.1Z" fill="#75c7ff" stroke="#d6f0ff" strokeWidth="1.15" strokeLinejoin="round"/>
  <path d="M9 15a8 8 0 0 1 8-8M10 22h3" stroke="#f6b6cb" strokeWidth="1.2" strokeLinecap="round"/>
 </svg>;
}
type Line={id:number;role:'user'|'kask';text:string};
type Recognition={
 lang:string;continuous:boolean;interimResults:boolean;
 onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;
 onerror:((e:{error?:string})=>void)|null;
 onend:(()=>void)|null;start:()=>void;abort:()=>void;
};
const recognitionCtor=(): (new()=>Recognition)|undefined=>{const host=window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};return host.SpeechRecognition??host.webkitSpeechRecognition;};
const example=['Yomra, Trabzon hava durumu','Trabzon → Rize','Trabzon → Of → Rize'];
const control='grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl border border-[#566987] bg-[#223453] text-[#eaf3ff] hover:bg-[#324c73] focus-visible:outline-2 disabled:opacity-50';
const sourceNote='Hava: Open-Meteo. Rota: FOSSGIS / OpenStreetMap. Yazdığın yer adları tahmin servislerine iletilir.';

export function PilotKask({open,onClose}:{open:boolean;onClose:()=>void}){
 const id=useId();
 const dialog=useRef<HTMLDialogElement>(null);
 const input=useRef<HTMLInputElement>(null);
 const last=useRef<HTMLDivElement>(null);
 const ctl=useRef<AbortController|null>(null);
 const voice=useRef<Recognition|null>(null);
 const context=useRef<KaskContext|null>(null);
 const serial=useRef(1);
 const reading=useRef(false);
 const [draft,setDraft]=useState('');
 const [lines,setLines]=useState<Line[]>([{id:0,role:'kask',text:kaskHelp}]);
 const [busy,setBusy]=useState(false);
 const [listening,setListening]=useState(false);
 const [notice,setNotice]=useState('');
 const hasMic=typeof window!=='undefined'&&!!recognitionCtor();
 const hasSpeech=typeof window!=='undefined'&&'speechSynthesis' in window&&'SpeechSynthesisUtterance' in window;

 useEffect(()=>{
  const el=dialog.current;
  if(open&&el&&!el.open)el.showModal();
  if(open)return;
  if(el?.open)el.close();
  ctl.current?.abort();ctl.current=null;setBusy(false);
  const active=voice.current;voice.current=null;active?.abort();setListening(false);
  if(reading.current&&'speechSynthesis' in window)window.speechSynthesis.cancel();
  reading.current=false;setNotice('');
 },[open]);
 useEffect(()=>()=>{ctl.current?.abort();ctl.current=null;voice.current?.abort();voice.current=null;if(reading.current&&'speechSynthesis' in window)window.speechSynthesis.cancel();},[]);
 useEffect(()=>{if(open)last.current?.scrollIntoView({block:'nearest'});},[open,lines.length,busy]);

 function listen(){
  setNotice('');
  if(voice.current){const active=voice.current;voice.current=null;active.abort();setListening(false);return;}
  const Ctor=recognitionCtor();
  if(!Ctor){setNotice('Bu tarayıcıda ses tanıma yok. Sorunu yazabilirsin.');return;}
  if(reading.current&&hasSpeech)window.speechSynthesis.cancel();
  try{
   const active=new Ctor();
   active.lang='tr-TR';active.continuous=false;active.interimResults=false;
   active.onresult=e=>{
    if(voice.current!==active)return;
    const text=Array.from(e.results).map(row=>row[0]?.transcript??'').join(' ').trim();
    if(text){setDraft(old=>(old.trim()?old.trimEnd()+' '+text:text).slice(0,250));setNotice('Metin hazır. Düzenleyip sorabilirsin.');}
    else setNotice('Ses anlaşılmadı. Tekrar deneyebilir veya yazabilirsin.');
   };
   active.onerror=e=>{
    if(voice.current!==active)return;
    setNotice(e.error==='not-allowed'?'Mikrofon izni verilmedi. Sorunu yazabilirsin.':'Ses tanınamadı. Tekrar dene veya sorunu yaz.');
    voice.current=null;setListening(false);
   };
   active.onend=()=>{if(voice.current===active){voice.current=null;setListening(false);}};
   voice.current=active;active.start();setListening(true);
  }catch{voice.current=null;setListening(false);setNotice('Mikrofon açılmadı. Sorunu yazabilirsin.');}
 }
 function readAloud(text:string){
  if(!hasSpeech)return;
  try{
   if(voice.current){const active=voice.current;voice.current=null;active.abort();setListening(false);}
   window.speechSynthesis.cancel();
   const spoken=new SpeechSynthesisUtterance(text.replaceAll('→',' üzerinden ').replaceAll('km/sa','kilometre saat'));
   spoken.lang='tr-TR';spoken.rate=.95;
   const tr=window.speechSynthesis.getVoices().find(v=>v.lang.toLocaleLowerCase().startsWith('tr'));
   if(tr)spoken.voice=tr;
   spoken.onend=()=>{reading.current=false;};
   spoken.onerror=e=>{reading.current=false;if(!['canceled','interrupted'].includes(e.error))setNotice('Türkçe okuma bu cihazda başlatılamadı.');};
   reading.current=true;window.speechSynthesis.speak(spoken);
  }catch{reading.current=false;setNotice('Sesli okuma bu cihazda başlatılamadı.');}
 }
 function append(role:Line['role'],text:string){
  const line={id:serial.current++,role,text};
  setLines(old=>[...old.slice(-19),line]);
 }
 async function ask(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const query=draft.trim();
  if(!query||ctl.current||listening)return;
  setNotice('');append('user',query);setDraft('');
  const intent=identifyKaskIntent(query);
  if(intent.type==='traffic'){append('kask',kaskTraffic);return;}
  if(intent.type==='unsupportedTime'){append('kask','Şimdi, yarın veya en fazla 24 saat sonrası için bakabilirim. Örneğin “2 saat sonra Trabzon → Rize”.');return;}
  if(intent.type==='help'){append('kask',kaskHelp);return;}
  if(intent.type==='followup'){append('kask',kaskFollowup(context.current,intent.topic));return;}
  context.current=null;
  const signal=new AbortController();
  ctl.current=signal;setBusy(true);
  const timeout=setTimeout(()=>signal.abort(),25000);
  try{
   if(intent.type==='weather'){
    const data=await getPlaceWeather(intent.place,intent.at,signal.signal);
    if(ctl.current!==signal)return;
    context.current={type:'place',data};append('kask',kaskPlaceAnswer(data));
   }else if(intent.type==='route'){
    const data=await getRouteForecast(intent.stops,intent.at,signal.signal);
    if(ctl.current!==signal)return;
    context.current={type:'route',data};append('kask',kaskRouteAnswer(data,intent.stops));
   }
  }catch(err){
   if(ctl.current!==signal)return;
   append('kask',signal.signal.aborted?'Tahmin servisi zamanında yanıt vermedi. Biraz sonra tekrar dene.':
    err instanceof TypeError?'Tahmin servisine ulaşılamadı. Bağlantını kontrol et.':
    err instanceof Error?err.message:'Tahmin alınamadı.');
  }finally{
   clearTimeout(timeout);
   if(ctl.current===signal){ctl.current=null;setBusy(false);}
  }
 }
 return <dialog ref={dialog} aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose();}}
  className="fixed inset-0 m-auto max-h-[90dvh] w-[min(95vw,34rem)] overflow-hidden rounded-[1.35rem] border border-[#74628c] bg-[#121b2d] p-0 text-[#edf3ff] shadow-2xl backdrop:bg-black/75">
  <div className="flex max-h-[90dvh] min-h-0 flex-col">
   <header className="flex items-center gap-2.5 border-b border-[#36465e] bg-[#1b2944] p-3">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#b9658b] bg-[#442540]"><KaskHelmet size={30}/></span>
    <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold" id={id}>Rid</h2><p className="text-xs text-[#c5d2e6]">Hava ve güzergâh yardımcısı</p></div>
    <button autoFocus type="button" className={control} aria-label="Rid’i kapat" onClick={onClose}><X size={19} aria-hidden="true"/></button>
   </header>
   <div role="log" aria-label="Rid konuşması" aria-live="polite" className="min-h-24 flex-1 space-y-2 overflow-auto p-3">
    {lines.map(line=><article key={line.id} className={`max-w-[94%] whitespace-pre-line break-words rounded-xl border px-3 py-2 text-sm leading-relaxed ${line.role==='user'?'ml-auto border-[#805171] bg-[#3a2342]':'border-[#405776] bg-[#1c2d4a]'}`}>
     <p className="mb-1 text-xs font-semibold text-[#c5d2e6]">{line.role==='user'?'Sen':'Rid'}</p>
     <p>{line.text}</p>
     {hasSpeech&&line.role==='kask'&&<button type="button" aria-label="Rid yanıtını sesli oku" className="mt-1 flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-xs text-[#addbff] hover:bg-white/10" onClick={()=>readAloud(line.text)}>
      <Volume2 size={15} aria-hidden="true"/> Sesli oku
     </button>}
    </article>)}
    {busy&&<p role="status" className="text-sm text-[#c5d2e6]">Tahmin alınıyor…</p>}
    <div ref={last}/>
   </div>
   {lines.length===1&&<div className="flex flex-wrap gap-1.5 border-t border-[#30415c] px-3 pt-2">
    {example.map(value=><button type="button" key={value} className="min-h-11 rounded-lg border border-[#566987] px-2 text-xs text-[#b8dcff]" onClick={()=>{setDraft(value);input.current?.focus();}}>{value}</button>)}
   </div>}
   <div className="shrink-0 p-3">
    <p className="mb-1.5 text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. {hasMic?'Mikrofonu açarsan tarayıcın sesi kendi ses tanıma servisine iletebilir.':'Bu tarayıcı ses tanımayı desteklemiyor; sorunu yazabilirsin.'}</p>
    <form onSubmit={ask} className="flex items-end gap-1.5">
     {hasMic&&<button type="button" disabled={busy} className={control} aria-label={listening?'Dinlemeyi durdur':'Türkçe konuş'} aria-pressed={listening} onClick={listen}>{listening?<Square size={17} aria-hidden="true"/>:<Mic size={18} aria-hidden="true"/>}</button>}
     <input ref={input} aria-label="Rid’e sor" maxLength={250} className="biker-input min-h-11 min-w-0 flex-1 rounded-xl px-2.5 text-base" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Hava veya güzergâh sor…"/>
     <button type="submit" className={control+' !bg-[#82264e]'} aria-label="Sor" disabled={busy||listening||!draft.trim()}><Send size={18} aria-hidden="true"/></button>
    </form>
    {notice&&<p role="status" className="mt-1 text-xs text-[#addbff]">{notice}</p>}
    <p className="mt-1.5 text-[11px] leading-relaxed text-[#c5d2e6]">{sourceNote} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OSM katkıda bulunanlar</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer" className="underline">Haritayı düzelt</a></p>
   </div>
  </div>
 </dialog>;
}
