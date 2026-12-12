import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Mic,Square,Volume2} from 'lucide-react';

export type RoadAlertId='mola'|'tehlike'|'yol-kapali'|'yavasla'|'yagis';
type VoiceIntent={type:'map'}|{type:'alert';id:RoadAlertId};

const normalize=(text:string)=>text.toLocaleLowerCase('tr-TR').normalize('NFD')
 .replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i').replace(/[^a-z\s]/g,' ').trim().replace(/\s+/g,' ');
const alerts:Record<RoadAlertId,RegExp>={
 mola:/^(?:mola|mola verelim|mola verdim|mola uyarisi)$/,
 tehlike:/^(?:tehlike|tehlike var|yolda tehlike(?: var)?|tehlike uyarisi)$/,
 'yol-kapali':/^(?:yol kapali|yol kapanmis|yol kapanmasi|kapali yol|yol kapali uyarisi)$/,
 yavasla:/^(?:yavas|yavasla|yavaslayin|yavaslayalim|yavasla uyarisi)$/,
 yagis:/^(?:yagis|yagis var|yagmur|yagmur var|yagmur basladi|yagis uyarisi)$/,
};
export function parsePilotGroupVoice(text:string):VoiceIntent|null{
 const clean=normalize(text);
 if(/\b(?:hayir|iptal|degil(?:dir)?|yok|acma|gosterme|yavaslama|gonderme)\b/.test(clean))return null;
 const command=clean.replace(/^(?:lutfen|komut) /,'').replace(/ lutfen$/,'');
 if(/^(?:(?:kortej )?harita(?:si|sini|yi)?(?: ac| goster)?|haritaya git)$/.test(command))return {type:'map'};
 const match=(Object.keys(alerts) as RoadAlertId[]).find(key=>alerts[key].test(command));
 return match?{type:'alert',id:match}:null;
}

type Recognition={
 lang:string;continuous:boolean;interimResults:boolean;
 onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;
 onerror:((e:{error?:string})=>void)|null;
 onend:(()=>void)|null;start:()=>void;abort:()=>void;
};
const recognitionCtor=(): (new()=>Recognition)|undefined=>{
 const host=window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};
 return host.SpeechRecognition??host.webkitSpeechRecognition;
};
const button='inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#516788] bg-[#283650] px-2.5 text-xs font-semibold text-[#eaf4ff] hover:bg-[#374d71] focus-visible:outline-2 disabled:opacity-50';
export function PilotGroupVoice({disabled=false,onOpenMap,onAlert}:{
 disabled?:boolean;onOpenMap:()=>void;onAlert:(id:RoadAlertId)=>void;
}){
 const [open,setOpen]=useState(false);
 const [listening,setListening]=useState(false);
 const [typed,setTyped]=useState('');
 const [notice,setNotice]=useState('');
 const voice=useRef<Recognition|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const live=useRef({disabled,onOpenMap,onAlert});
 const hasVoice=typeof window!=='undefined'&&!!recognitionCtor();
 useEffect(()=>{live.current={disabled,onOpenMap,onAlert};},[disabled,onOpenMap,onAlert]);
 function stop(){
  clearTimeout(timer.current);timer.current=undefined;
  const receiver=voice.current;voice.current=null;
  try{receiver?.abort();}catch{/* some engines throw if already ended */}
  setListening(false);
 }
 useEffect(()=>()=>{clearTimeout(timer.current);const receiver=voice.current;voice.current=null;try{receiver?.abort();}catch{/* no resources remain */}},[]);
 useEffect(()=>{if(disabled)stop();},[disabled]);
 function run(text:string){
  if(live.current.disabled)return;
  const intent=parsePilotGroupVoice(text);
  if(!intent){setNotice('Komut anlaşılmadı. “Haritayı aç”, “Mola”, “Tehlike”, “Yol kapalı”, “Yavaşla” veya “Yağış” diyebilirsin.');return;}
  setTyped('');
  if(intent.type==='map'){
   setNotice('');setOpen(false);live.current.onOpenMap();
  }else{
   setNotice('');setOpen(false);live.current.onAlert(intent.id);
  }
 }
 function listen(){
  setNotice('');
  if(voice.current){stop();return;}
  const Ctor=recognitionCtor();
  if(!Ctor)return;
  try{
   const receiver=new Ctor();
   receiver.lang='tr-TR';receiver.continuous=false;receiver.interimResults=false;
   receiver.onresult=e=>{
    if(voice.current!==receiver)return;
    const heard=Array.from(e.results).map(row=>row[0]?.transcript??'').join(' ').trim();
    stop();
    if(heard)run(heard);
    else setNotice('Ses anlaşılmadı. Tekrar deneyebilir veya komutu yazabilirsin.');
   };
   receiver.onerror=e=>{
    if(voice.current!==receiver)return;
    stop();
    setNotice(e.error==='not-allowed'?'Mikrofon izni verilmedi. Komutu yazabilir veya hazır uyarıları seçebilirsin.':'Ses tanınamadı. Tekrar deneyebilir veya komutu yazabilirsin.');
   };
   receiver.onend=()=>{if(voice.current===receiver){clearTimeout(timer.current);timer.current=undefined;voice.current=null;setListening(false);}};
   voice.current=receiver;receiver.start();setListening(true);
   timer.current=setTimeout(()=>{if(voice.current===receiver){stop();setNotice('Dinleme sona erdi. Tekrar deneyebilir veya komutu yazabilirsin.');}},12000);
  }catch{stop();setNotice('Mikrofon açılamadı. Komutu yazabilir veya hazır uyarıları seçebilirsin.');}
 }
 function submit(event:FormEvent){
  event.preventDefault();
  if(!disabled&&!listening&&typed.trim())run(typed);
 }
 return <details open={open} onToggle={event=>{
  const value=event.currentTarget.open;
  setOpen(value);
  if(!value&&voice.current)stop();
 }} className="rounded-lg border border-[#36465e] px-2">
  <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm font-semibold text-[#c5d2e6] [&::-webkit-details-marker]:hidden">
   <Volume2 size={16} className="text-[#a5d4ff]" aria-hidden="true"/> Sesli komut
  </summary>
  <section aria-label="Kortej komutları" className="space-y-2 pb-2">
   <p className="text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. “Haritayı aç” haritayı gösterir. “Yol kapalı” gibi uyarılar taslağa yazılır, kendiliğinden gönderilmez.</p>
   <p className="text-xs text-[#c5d2e6]">{hasVoice?'Mikrofonu açarsan ses tarayıcının ses tanıma servisine gidebilir.':'Bu tarayıcı ses tanımayı desteklemiyor. Komutu yazabilir veya hazır uyarıları seçebilirsin.'}</p>
   <form onSubmit={submit} className="flex flex-wrap items-center gap-1.5">
    {hasVoice&&<button type="button" disabled={disabled} aria-pressed={listening} className={button}
      aria-label={listening?'Komutu dinlemeyi durdur':'Türkçe komut söyle'} onClick={listen}>{listening?<Square size={16} aria-hidden="true"/>:<Mic size={16} aria-hidden="true"/>}</button>}
    <input value={typed} onChange={event=>setTyped(event.target.value)} maxLength={70} aria-label="Kortej komutu" placeholder="Ör. Haritayı aç"
      className="biker-input min-h-11 min-w-[7rem] flex-1 rounded-lg px-2 text-base" disabled={disabled}/>
    <button type="submit" disabled={disabled||!typed.trim()||listening} className={button}>Uygula</button>
   </form>
   {listening&&<p role="status" className="text-xs text-[#addbff]">Dinleniyor…</p>}
   {notice&&<p role="status" className="text-xs text-[#addbff]">{notice}</p>}
  </section>
 </details>;
}
