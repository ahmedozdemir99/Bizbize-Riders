import {parseRidAppCommand,ridVoiceExamples,type RidCommand,type RidCommandResult} from '../services/ridAppCommands';
import {RidFrog} from './RidFrog';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {Mic,Send,Sparkles,Square,Volume2,X} from 'lucide-react';
import {getPlaceWeather,getRouteForecast} from '../services/routeWeather';
import {identifyKaskIntent,identifyRidDeparture,kaskFollowup,kaskHelp,kaskPlaceAnswer,kaskRouteAnswer,type KaskContext} from '../services/kask';
import {inferRidTopic,newsSection,ridGuideAnswer,ridNewsAnswer,ridNewsUnavailable,ridReferenceAnswer,ridReferenceQuery,ridReferenceUnavailable,ridTopics,ridTraffic,ridWelcome,type RidAnswer,type RidLookup,type RidReferenceLookup,type RidTopic} from '../services/ridGuide';

type Line={id:number;role:'user'|'kask';geminiPrompt?:string}&RidAnswer;
export type RidGemini= {status:(signal:AbortSignal)=>Promise<{enabled:boolean}>;ask:(prompt:string,signal:AbortSignal)=>Promise<{answer:string}>};
type Recognition={
 lang:string;continuous:boolean;interimResults:boolean;
 onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;
 onerror:((e:{error?:string})=>void)|null;
 onend:(()=>void)|null;start:()=>void;abort:()=>void;
};
const recognitionCtor=(): (new()=>Recognition)|undefined=>{const host=window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};return host.SpeechRecognition??host.webkitSpeechRecognition;};
const example=['Kokpiti aç','Yomra, Trabzon hava durumu','Trabzon → Rize'];
const control='grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl border border-[#566987] bg-[#223453] text-[#eaf3ff] hover:bg-[#324c73] focus-visible:outline-2 disabled:opacity-50';
const sourceNote='Yer adları yalnızca hava/rota sorgusunda tahmin servislerine iletilir. Hava: Open-Meteo. Rota: FOSSGIS / OpenStreetMap.';

export function PilotKask({open,onClose,lookup,reference,onCommand,gemini}:{open:boolean;onClose:()=>void;lookup?:RidLookup;reference?:RidReferenceLookup;onCommand?:(command:RidCommand)=>RidCommandResult;gemini?:RidGemini}){
 const id=useId();
 const dialog=useRef<HTMLDialogElement>(null);
 const input=useRef<HTMLInputElement>(null);
 const last=useRef<HTMLDivElement>(null);
 const ctl=useRef<AbortController|null>(null);
 const voice=useRef<Recognition|null>(null);
 const context=useRef<KaskContext|null>(null);
 const waitingOrigin=useRef<{place:string;at:number}|null>(null);
 const lastTopic=useRef<RidTopic>('auto');
 const serial=useRef(1);
 const reading=useRef(false);
 const [draft,setDraft]=useState('');
 const [topic,setTopic]=useState<RidTopic>('auto');
 const [geminiAvailable,setGeminiAvailable]=useState(false);
 const [geminiDisclosure,setGeminiDisclosure]=useState(false);
 const topicConfig=ridTopics.find(item=>item.id===topic)??ridTopics[0];
 const [lines,setLines]=useState<Line[]>([{id:0,role:'kask',text:ridWelcome}]);
 const [busy,setBusy]=useState(false);
 const [busyText,setBusyText]=useState('Tahmin alınıyor…');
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
 const geminiStatus=useRef(gemini?.status);
 geminiStatus.current=gemini?.status;
 useEffect(()=>{
  if(!open||!geminiStatus.current)return;
  const abort=new AbortController();
  void geminiStatus.current(abort.signal).then(state=>{
   if(!abort.signal.aborted)setGeminiAvailable(state.enabled===true);
  }).catch(()=>{if(!abort.signal.aborted)setGeminiAvailable(false);});
  return()=>abort.abort();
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
    if(text&&!draft.trim()&&applyCommand(text)){voice.current=null;setListening(false);try{active.abort();}catch{};return;}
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
 function append(role:Line['role'],answer:string|RidAnswer,geminiPrompt?:string){
  const line:Line={id:serial.current++,role,geminiPrompt,...(typeof answer==='string'?{text:answer}:answer)};
  setLines(old=>[...old.slice(-19),line]);
 }
 async function askReference(query:string){
  if(!query||!reference||ctl.current||listening)return;
  const controller=new AbortController();
  ctl.current=controller;setBusyText('Türkçe Vikipedi’de kaynak aranıyor…');setBusy(true);
  const timer=setTimeout(()=>{if(ctl.current===controller){
   ctl.current=null;controller.abort();setBusy(false);append('kask',ridReferenceUnavailable);
  }},12000);
  try{
   const data=await reference(query,controller.signal);
   if(ctl.current===controller)append('kask',ridReferenceAnswer(Array.isArray(data.items)?data.items:[]));
  }catch{if(ctl.current===controller)append('kask',ridReferenceUnavailable);}
  finally{clearTimeout(timer);if(ctl.current===controller){ctl.current=null;setBusy(false);}}
 }
 async function askGemini(prompt:string,fromDraft=false){
  const text=prompt.trim();
  if(!geminiAvailable||!gemini||!text||ctl.current||listening)return;
  if(applyCommand(text))return;
  const controller=new AbortController();ctl.current=controller;
  setBusy(true);setBusyText('Gemini yanıtı hazırlanıyor…');setNotice('');
  if(fromDraft){append('user',text);setDraft('');}
  const fail='Gemini bu soruya şu anda yanıt veremedi. Yerel Rid ve kaynak araması kullanılabilir.';
  const timer=setTimeout(()=>{if(ctl.current===controller){ctl.current=null;controller.abort();setBusy(false);append('kask',fail);}},15000);
  try{
   const result=await gemini.ask(text,controller.signal);
   if(ctl.current===controller){
    const answer=typeof result.answer==='string'?result.answer.trim().slice(0,3000):'';
    append('kask',answer?{text:'Gemini yanıtı · Güncel veya kritik bilgileri kaynaktan doğrula.\n\n'+answer,links:[]}:fail);
   }
  }catch{if(ctl.current===controller)append('kask',fail);}
  finally{clearTimeout(timer);if(ctl.current===controller){ctl.current=null;setBusy(false);}}
 }
 function applyCommand(query:string){
  if(!onCommand)return false;
  const command=parseRidAppCommand(query);
  if(!command)return false;
  const result=onCommand(command);
  setDraft('');
  if(result.close)onClose();
  else{append('user',query);append('kask',result.notice);}
  return true;
 }
 async function ask(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const query=draft.trim();
  if(!query||ctl.current||listening)return;
  setNotice('');
  if(applyCommand(query))return;
  append('user',query);setDraft('');
  let intent=identifyKaskIntent(query);
  const requested=topic==='auto'?inferRidTopic(query,lastTopic.current):topic;
  if(waitingOrigin.current&&intent.type==='help'&&(requested==='weather'||requested==='auto')){
    const origin=identifyRidDeparture(query),pending=waitingOrigin.current;
    if(origin&&origin.toLocaleLowerCase('tr-TR')!==pending.place.toLocaleLowerCase('tr-TR')){
     intent={type:'route',stops:[origin,pending.place],at:Math.max(Date.now(),pending.at)};
     waitingOrigin.current=null;
    }
  }
  const inferred=topic==='auto'&&(intent.type==='route'||intent.type==='destination')?'weather':requested;
  lastTopic.current=inferred;
  if(inferred==='news'){
   if(!lookup){append('kask',ridNewsUnavailable);return;}
   const controller=new AbortController();
   ctl.current=controller;setBusyText('Haber akışı kontrol ediliyor…');setBusy(true);
   const timer=setTimeout(()=>{if(ctl.current===controller){
    ctl.current=null;controller.abort();setBusy(false);append('kask',ridNewsUnavailable);
   }},12000);
   try{
    const section=newsSection(query);
    const data=await lookup(section,controller.signal);
    if(ctl.current===controller)append('kask',ridNewsAnswer(section,Array.isArray(data.headlines)?data.headlines:[]));
   }catch{if(ctl.current===controller)append('kask',ridNewsUnavailable);}
   finally{clearTimeout(timer);if(ctl.current===controller){ctl.current=null;setBusy(false);}}
   return;
  }
  if(inferred!=='weather'&&inferred!=='auto'){append('kask',ridGuideAnswer(inferred,query));return;}
  if(intent.type==='traffic'){append('kask',ridTraffic);return;}
  if(intent.type==='unsupportedTime'){append('kask','Şimdi, yarın veya en fazla 24 saat sonrası için bakabilirim. Örneğin “2 saat sonra Trabzon → Rize”.');return;}
  if(intent.type==='help'){
   const q=topic==='auto'&&reference?ridReferenceQuery(query):'';
   append('kask',topic==='weather'?kaskHelp:{text:'Bu soru için hazır doğrulanmış bir yanıtım yok. '+(q.length>=3?'İstersen Türkçe Vikipedi’de kısa, kaynaklı bir arama yapabilirim.':ridWelcome+' Üstteki başlıklardan birini seçip örneği deneyebilirsin.'),...(q.length>=3?{referenceQuery:q}:{})},geminiAvailable?query:undefined);
   return;
  }
  if(intent.type==='followup'){append('kask',kaskFollowup(context.current,intent.topic));return;}
  context.current=null;
  if(intent.type==='destination')waitingOrigin.current={place:intent.place,at:intent.at};
  else if(intent.type==='route'||intent.type==='weather')waitingOrigin.current=null;
  const travelHint='Nereden çıkacaksın? Çıkış ilçesini yazarsan yol boyundaki yağış ve rüzgârı kontrol edebilirim. Canlı trafik, kapanma ve yol zemini bilgisi bu tahminde yok.';
  const signal=new AbortController();
  ctl.current=signal;setBusyText('Tahmin alınıyor…');setBusy(true);
  const timeout=setTimeout(()=>signal.abort(),25000);
  try{
   if(intent.type==='weather'||intent.type==='destination'){
    const data=await getPlaceWeather(intent.place,intent.at,signal.signal);
    if(ctl.current!==signal)return;
    context.current={type:'place',data};
    append('kask',intent.type==='destination'?{text:kaskPlaceAnswer(data)+'\n\n'+travelHint,links:ridTraffic.links}:kaskPlaceAnswer(data));
   }else if(intent.type==='route'){
    const data=await getRouteForecast(intent.stops,intent.at,signal.signal);
    if(ctl.current!==signal)return;
    context.current={type:'route',data};append('kask',{text:kaskRouteAnswer(data,intent.stops),links:ridTraffic.links});
   }
  }catch(err){
   if(ctl.current!==signal)return;
   const message=signal.signal.aborted?'Tahmin servisi zamanında yanıt vermedi. Biraz sonra tekrar dene.':
    err instanceof TypeError?'Tahmin servisine ulaşılamadı. Bağlantını kontrol et.':
    err instanceof Error?err.message:'Tahmin alınamadı.';
   append('kask',intent.type==='destination'?{text:message+' '+travelHint,links:ridTraffic.links}:message);
  }finally{
   clearTimeout(timeout);
   if(ctl.current===signal){ctl.current=null;setBusy(false);}
  }
 }
 return <dialog ref={dialog} aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose();}}
  className="fixed inset-0 m-auto max-h-[90dvh] w-[min(95vw,34rem)] overflow-hidden rounded-[1.35rem] border border-[#74628c] bg-[#121b2d] p-0 text-[#edf3ff] shadow-2xl backdrop:bg-black/75">
  <div className="flex max-h-[90dvh] min-h-0 flex-col">
   <header className="flex items-center gap-2.5 border-b border-[#36465e] bg-[#1b2944] p-3">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#a4d991] bg-[#224c35]"><RidFrog size={30}/></span>
    <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold" id={id}>Rid</h2><p className="text-xs text-[#c5d2e6]">Uygulama komutları ve kaynaklı rehber</p></div>
    <button autoFocus type="button" className={control} aria-label="Rid’i kapat" onClick={onClose}><X size={19} aria-hidden="true"/></button>
   </header>
   <nav aria-label="Rid konuları" className="flex shrink-0 flex-wrap gap-1 border-b border-[#344865] px-2.5 pb-1 pt-1.5">
    {ridTopics.map(item=><button type="button" key={item.id} aria-pressed={topic===item.id} onClick={()=>{setTopic(item.id);setNotice('');}}
     className={'min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold focus-visible:outline-2 '+(topic===item.id?'border-[#8fb494] bg-[#244c38] text-[#e9faea]':'border-[#496085] bg-[#192843] text-[#c5dcf7]')}>{item.label}</button>)}
   </nav>
   <div role="log" aria-label="Rid konuşması" aria-live="polite" className="min-h-24 flex-1 space-y-2 overflow-auto p-3">
    {lines.map(line=><article key={line.id} className={`max-w-[94%] whitespace-pre-line break-words rounded-xl border px-3 py-2 text-sm leading-relaxed ${line.role==='user'?'ml-auto border-[#805171] bg-[#3a2342]':'border-[#405776] bg-[#1c2d4a]'}`}>
     <p className="mb-1 text-xs font-semibold text-[#c5d2e6]">{line.role==='user'?'Sen':'Rid'}</p>
     <p>{line.text}</p>
     {line.referenceQuery&&<div className="mt-2 rounded-lg border border-[#50647d] p-2">
      <p className="text-xs text-[#cfdaec]">Yalnızca bu arama metni Türkçe Vikipedi’ye iletilir; sohbet geçmişi gönderilmez.</p>
      <button type="button" disabled={busy||listening} className="mt-1 min-h-11 rounded-lg border border-[#6894b2] px-2 text-xs font-semibold text-[#bce3ff] disabled:opacity-50"
       onClick={()=>void askReference(line.referenceQuery!)}>Vikipedi’de kaynaklı ara</button>
     </div>}
     {line.geminiPrompt&&geminiAvailable&&<div className="mt-2 rounded-lg border border-[#71845e] p-2">
      <p className="text-xs text-[#cfdaec]">Bu düğme yalnızca yazdığın soruyu Google Gemini’ye gönderir. Kişisel bilgi yazma.</p>
      <button type="button" disabled={busy||listening} onClick={()=>void askGemini(line.geminiPrompt!)}
       className="mt-1 flex min-h-11 items-center gap-1.5 rounded-lg border border-[#9aba7a] px-2 text-xs font-semibold text-[#d1eca9] disabled:opacity-50">
       <Sparkles size={15} aria-hidden="true"/> Bu soruyu Gemini’ye sor</button>
     </div>}
     {!!line.links?.length&&<ul className="mt-2 space-y-1" aria-label="Kaynaklar ve bağlantılar">
      {line.links.map((link,index)=><li key={link.url+'-'+index}>
       <a href={link.url} target="_blank" rel="noreferrer noopener" className="flex min-h-11 flex-col justify-center rounded-lg border border-[#4f678b] bg-[#15243c] px-2 py-1.5 text-xs text-[#bce3ff] hover:bg-[#2b4260] focus-visible:outline-2">
        <span className="break-words font-semibold underline">{link.label}</span>{link.detail&&<small className="mt-0.5 text-[#cfdaec]">{link.detail}</small>}
       </a>
      </li>)}
     </ul>}
     {hasSpeech&&line.role==='kask'&&<button type="button" aria-label="Rid yanıtını sesli oku" className="mt-1 flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-xs text-[#addbff] hover:bg-white/10" onClick={()=>readAloud(line.text+(line.links?.some(link=>link.detail?.startsWith('TRT Haber'))?' '+line.links.map(link=>link.label).join('. '):''))}>
      <Volume2 size={15} aria-hidden="true"/> Sesli oku
     </button>}
    </article>)}
    {busy&&<p role="status" className="text-sm text-[#c5d2e6]">{busyText}</p>}
    <div ref={last}/>
   </div>
   {(!draft.trim()&&((topic==='auto'&&lines.length===1)||topic!=='auto'))&&<div className="flex shrink-0 gap-1.5 overflow-x-auto border-t border-[#30415c] px-3 pt-1.5">
    {(topic==='auto'?example:[topicConfig.example]).map(value=><button type="button" key={value} className="min-h-11 shrink-0 rounded-lg border border-[#566987] px-2 text-xs text-[#b8dcff]" onClick={()=>{setDraft(value);input.current?.focus();}}>{value}</button>)}
   </div>}
   {!!onCommand&&<details className="mx-3 mt-1 shrink-0 rounded-lg border border-[#405a61] px-2">
    <summary className="flex min-h-9 cursor-pointer items-center text-xs font-semibold text-[#c7eca8]">Uygulama komutları</summary>
    <div className="flex flex-wrap gap-1.5 pb-2">
     {ridVoiceExamples.map(value=><button type="button" key={value} className="min-h-9 rounded-lg border border-[#566987] px-2 text-xs text-[#b8dcff]"
       onClick={()=>{setDraft(value);input.current?.focus();}}>{value}</button>)}
    </div>
   </details>}
   {geminiAvailable&&<div className="mx-3 mt-1 shrink-0 rounded-lg border border-[#526a55] px-2">
    <button type="button" aria-expanded={geminiDisclosure} onClick={()=>setGeminiDisclosure(value=>!value)}
      className="flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#c7eca8]"><Sparkles size={15} aria-hidden="true"/> Gemini ile serbest soru</button>
    {geminiDisclosure&&<div className="space-y-1 pb-2 text-xs text-[#cfdaec]">
     <p>Yalnızca şu an yazdığın soru Google’a gönderilir; sohbetlerin ve konumun gönderilmez. Ücretsiz kullanımda Google bu içeriği hizmetlerini geliştirmek için kullanabilir.</p>
     <button type="button" disabled={!draft.trim()||busy||listening} onClick={()=>void askGemini(draft,true)}
      className="min-h-11 rounded-lg border border-[#9aba7a] px-2 font-semibold text-[#d1eca9] disabled:opacity-50">Yazdığımı Gemini’ye sor</button>
    </div>}
   </div>}
   <div className="shrink-0 p-3">
    <p className="mb-1.5 text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. {hasMic?'Mikrofonu açarsan tarayıcın sesi kendi ses tanıma servisine iletebilir.':'Bu tarayıcı ses tanımayı desteklemiyor; sorunu yazabilirsin.'}</p>
    <form onSubmit={ask} className="flex items-end gap-1.5">
     {hasMic&&<button type="button" disabled={busy} className={control} aria-label={listening?'Dinlemeyi durdur':'Türkçe konuş'} aria-pressed={listening} onClick={listen}>{listening?<Square size={17} aria-hidden="true"/>:<Mic size={18} aria-hidden="true"/>}</button>}
     <input ref={input} aria-label="Rid’e sor" maxLength={250} className="biker-input min-h-11 min-w-0 flex-1 rounded-xl px-2.5 text-base" value={draft} onChange={e=>setDraft(e.target.value)} placeholder={topicConfig.hint}/>
     <button type="submit" className={control+' !bg-[#82264e]'} aria-label="Sor" disabled={busy||listening||!draft.trim()}><Send size={18} aria-hidden="true"/></button>
    </form>
    {notice&&<p role="status" className="mt-1 text-xs text-[#addbff]">{notice}</p>}
    <p className="mt-1.5 text-[11px] leading-relaxed text-[#c5d2e6]">{sourceNote} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OSM katkıda bulunanlar</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer" className="underline">Haritayı düzelt</a></p>
   </div>
  </div>
 </dialog>;
}
