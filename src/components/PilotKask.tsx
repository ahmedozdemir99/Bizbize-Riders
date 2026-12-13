import {addVinvinTurn,type VinvinPrevious} from '../../shared/vinvinContext';
import {parseRidAppCommand,type RidCommand,type RidCommandResult} from '../services/ridAppCommands';
import {isRidersAndroid,ridersAndroid} from '../services/androidPush';
import {splitSpokenVinvin,splitVinvinAddress} from '../services/vinvinAddress';
import {PilotError} from '../services/pilot';
import {VinvinSquirrel} from './RidFrog';
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {Mic,Send,Square,Volume2,X} from 'lucide-react';

type Line={id:number;role:'user'|'gemini';text:string};
export type RidGemini= {status:(signal:AbortSignal)=>Promise<{enabled:boolean}>;ask:(prompt:string,signal:AbortSignal,previous?:VinvinPrevious[])=>Promise<{answer:string}>};
type Recognition={
 lang:string;continuous:boolean;interimResults:boolean;maxAlternatives:number;
 onresult:((e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null;
 onerror:((e:{error?:string})=>void)|null;
 onend:(()=>void)|null;start:()=>void;abort:()=>void;
};
const recognitionCtor=(): (new()=>Recognition)|undefined=>{const host=window as unknown as {SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition};return host.SpeechRecognition??host.webkitSpeechRecognition;};
const control='grid min-h-11 min-w-11 shrink-0 place-items-center rounded-xl border border-[#566987] bg-[#223453] text-[#eaf3ff] hover:bg-[#324c73] focus-visible:outline-2 disabled:opacity-50';

export function PilotKask({open,onClose,onCommand,gemini}:{open:boolean;onClose:()=>void;onCommand?:(command:RidCommand)=>RidCommandResult;gemini?:RidGemini}){
 const id=useId();
 const dialog=useRef<HTMLDialogElement>(null);
 const last=useRef<HTMLDivElement>(null);
 const ctl=useRef<AbortController|null>(null);
 const voice=useRef<Recognition|null>(null);
 const serial=useRef(1);
 const nativeMicRequest=useRef(0);
 const reading=useRef(false);
 const previousTurns=useRef<VinvinPrevious[]>([]);
 const [draft,setDraft]=useState('');
 const [geminiState,setGeminiState]=useState<'checking'|'ready'|'unavailable'>('checking');
 const [lines,setLines]=useState<Line[]>([]);
 const [busy,setBusy]=useState(false);
 const [listening,setListening]=useState(false);
 const [notice,setNotice]=useState('');
 const nativeAndroid=isRidersAndroid();
 const hasMic=nativeAndroid||(typeof window!=='undefined'&&!!recognitionCtor());
 const hasSpeech=nativeAndroid||(typeof window!=='undefined'&&'speechSynthesis' in window&&'SpeechSynthesisUtterance' in window);

 useEffect(()=>{
  const el=dialog.current;
  if(open&&el&&!el.open)el.showModal();
  if(open)return;
  if(el?.open)el.close();
  ctl.current?.abort();ctl.current=null;setBusy(false);
  const active=voice.current;voice.current=null;active?.abort();nativeMicRequest.current++;setListening(false);
  if(nativeAndroid&&reading.current)void ridersAndroid.stopVinvinSpeech().catch(()=>{});
  if(reading.current&&'speechSynthesis' in window)window.speechSynthesis.cancel();
  reading.current=false;previousTurns.current=[];setLines([]);setDraft('');setNotice('');
 },[open,nativeAndroid]);
 const geminiStatus=useRef(gemini?.status);
 geminiStatus.current=gemini?.status;
 useEffect(()=>{
  if(!open)return;
  const status=geminiStatus.current;
  if(!status){setGeminiState('unavailable');return;}
  setGeminiState('checking');
  const abort=new AbortController();
  const timer=setTimeout(()=>{abort.abort();setGeminiState('unavailable');},10000);
  void status(abort.signal).then(state=>{
   if(!abort.signal.aborted)setGeminiState(state.enabled===true?'ready':'unavailable');
  }).catch(()=>{if(!abort.signal.aborted)setGeminiState('unavailable');})
    .finally(()=>clearTimeout(timer));
  return()=>{clearTimeout(timer);abort.abort();};
 },[open]);
 useEffect(()=>()=>{ctl.current?.abort();ctl.current=null;voice.current?.abort();voice.current=null;nativeMicRequest.current++;if(nativeAndroid&&reading.current)void ridersAndroid.stopVinvinSpeech().catch(()=>{});if(reading.current&&'speechSynthesis' in window)window.speechSynthesis.cancel();},[nativeAndroid]);
 useEffect(()=>{if(open)last.current?.scrollIntoView({block:'nearest'});},[open,lines.length,busy]);

 function useTranscript(text:string,alternatives:readonly string[]=[]){
  if(!text){setNotice('Ses anlaşılmadı. “Vınvın” diye tekrar deneyebilir veya sorunu yazabilirsin.');return;}
  const {addressed,prompt}=splitSpokenVinvin(text,alternatives);
  if(addressed){
   if(!prompt){respondToCall(true);return;}
   const spokenPrompt=prompt.slice(0,250);
   setDraft(spokenPrompt);
   void askPrompt(spokenPrompt,true,spokenPrompt);
   return;
  }
  if(applyCommand(prompt))return;
  setDraft(text.slice(0,250));setNotice('Ses metne dönüştü. Göndermeden önce kontrol edebilirsin.');
 }
 function listen(){
  setNotice('');
  if(nativeAndroid){
   if(listening)return;
   const request=++nativeMicRequest.current;
   setListening(true);
   if(reading.current){reading.current=false;void ridersAndroid.stopVinvinSpeech().catch(()=>{});}
   void ridersAndroid.listenVinvin().then(({transcript,alternatives})=>{
    if(nativeMicRequest.current!==request)return;
    setListening(false);
    useTranscript(transcript.trim(),Array.isArray(alternatives)?alternatives:[]);
   }).catch(()=>{
    if(nativeMicRequest.current!==request)return;
    setListening(false);setNotice('Bu telefonda ses tanıma açılamadı. Sorunu yazabilirsin.');
   });
   return;
  }
  if(voice.current){const active=voice.current;voice.current=null;active.abort();setListening(false);return;}
  const Ctor=recognitionCtor();
  if(!Ctor){setNotice('Bu tarayıcıda ses tanıma yok. Sorunu yazabilirsin.');return;}
  if(reading.current&&hasSpeech)window.speechSynthesis.cancel();
  try{
   const active=new Ctor();
   active.lang='tr-TR';active.continuous=false;active.interimResults=false;active.maxAlternatives=4;
   active.onresult=e=>{
    if(voice.current!==active)return;
    const rows=Array.from(e.results);
    const text=rows.map(row=>row[0]?.transcript??'').join(' ').trim();
    const choices=rows.length===1?Array.from(rows[0]).slice(1,4).map(choice=>choice.transcript):[];
    voice.current=null;setListening(false);try{active.abort();}catch{}
    useTranscript(text,choices);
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
  const speechText=text.replaceAll('→',' üzerinden ').replaceAll('km/sa','kilometre saat');
  if(nativeAndroid){
   reading.current=true;
   void ridersAndroid.speakVinvin({text:speechText}).catch(()=>{reading.current=false;setNotice('Türkçe sesli okuma bu telefonda açılamadı.');});
   return;
  }
  try{
   if(voice.current){const active=voice.current;voice.current=null;active.abort();setListening(false);}
   window.speechSynthesis.cancel();
   const spoken=new SpeechSynthesisUtterance(speechText);
   spoken.lang='tr-TR';spoken.rate=.95;
   const tr=window.speechSynthesis.getVoices().find(v=>v.lang.toLocaleLowerCase().startsWith('tr'));
   if(tr)spoken.voice=tr;
   spoken.onend=()=>{reading.current=false;};
   spoken.onerror=e=>{reading.current=false;if(!['canceled','interrupted'].includes(e.error))setNotice('Türkçe okuma bu cihazda başlatılamadı.');};
   reading.current=true;window.speechSynthesis.speak(spoken);
  }catch{reading.current=false;setNotice('Sesli okuma bu cihazda başlatılamadı.');}
 }
 function append(role:Line['role'],text:string){
  const line:Line={id:serial.current++,role,text};
  setLines(old=>[...old.slice(-79),line]);
 }
 function applyCommand(query:string){
  if(!onCommand)return false;
  const command=parseRidAppCommand(query);
  if(!command)return false;
  const result=onCommand(command);
  setDraft('');
  if(result.close)onClose();
  else setNotice(result.notice);
  return true;
 }
 function respondToCall(speak:boolean){
  const greeting='Buradayım. Ne sormak istersin?';
  setNotice('');
  append('gemini',greeting);
  if(speak)readAloud(greeting);
 }
 function ask(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!draft.trim()||ctl.current||listening)return;
  const {addressed,prompt}=splitVinvinAddress(draft);
  if(addressed&&!prompt){setDraft('');respondToCall(false);return;}
  void askPrompt(prompt,false,draft.trim());
 }
 async function askPrompt(prompt:string,speak:boolean,expectedDraft:string){
  if(!prompt||ctl.current)return;
  setNotice('');
  if(applyCommand(prompt))return;
  if(!gemini||geminiState!=='ready'){
   setNotice(geminiState==='checking'?'Gemini bağlantısı kontrol ediliyor.':'Gemini şu anda kullanılamıyor.');
   return;
  }
  const controller=new AbortController();
  ctl.current=controller;
  setBusy(true);
  const fail=(notice='Gemini yanıt veremedi. Sorun kutuda kaldı.')=>setNotice(notice);
  const timer=setTimeout(()=>{
   if(ctl.current!==controller)return;
   ctl.current=null;
   controller.abort();
   setBusy(false);
   fail('Gemini zamanında yanıt vermedi. Sorun kutuda kaldı.');
  },25500);
  try{
   const result=await gemini.ask(prompt,controller.signal,previousTurns.current.length?previousTurns.current:undefined);
   if(ctl.current!==controller)return;
   const answer=typeof result.answer==='string'?result.answer.trim().slice(0,3000):'';
   if(answer){
    previousTurns.current=addVinvinTurn(previousTurns.current,prompt,answer);
    append('user',prompt);
    append('gemini',answer);
    setDraft(current=>current.trim()===expectedDraft?'':current);
    if(speak)readAloud(answer);
   }else fail();
  }catch(error){
   if(ctl.current===controller)fail(
    error instanceof PilotError&&error.status===429?'Soru sınırına ulaşıldı. Biraz sonra yeniden dene.':
    error instanceof PilotError&&error.status===400?'Bu soru gönderilemedi. Kişisel bilgileri çıkarıp tekrar dene.':
    error instanceof PilotError&&error.status===401?'Riders oturumu doğrulanamadı.':
    undefined
   );
  }finally{
   clearTimeout(timer);
   if(ctl.current===controller){ctl.current=null;setBusy(false);}
  }
 }
 return <dialog ref={dialog} aria-labelledby={id} onCancel={event=>{event.preventDefault();onClose();}}
  className="fixed inset-0 m-auto max-h-[90dvh] w-[min(95vw,34rem)] overflow-hidden rounded-[1.35rem] border border-[#74628c] bg-[#121b2d] p-0 text-[#edf3ff] shadow-2xl backdrop:bg-black/75">
  <div className="flex max-h-[90dvh] min-h-0 flex-col">
   <header className="flex items-center gap-2.5 border-b border-[#36465e] bg-[#1b2944] p-3">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#a4d991] bg-[#224c35]"><VinvinSquirrel size={38}/></span>
    <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold" id={id}>Vınvın</h2><p className="text-xs text-[#c5d2e6]">Gemini asistanı</p></div>
    <button autoFocus type="button" className={control} aria-label="Vınvın’ı kapat" onClick={onClose}><X size={19} aria-hidden="true"/></button>
   </header>
   <div role="log" aria-label="Vınvın konuşması" aria-live="polite" className="min-h-32 flex-1 space-y-2 overflow-auto p-3">
    {lines.length===0&&<p className="px-1 py-3 text-sm text-[#c5d2e6]">Sorunu yaz veya mikrofonu açıp “Vın” diye seslen.</p>}
    {lines.map(line=><article key={line.id} className={`max-w-[94%] whitespace-pre-wrap break-words rounded-xl border px-3 py-2 text-sm leading-relaxed ${line.role==='user'?'ml-auto border-[#805171] bg-[#3a2342]':'border-[#405776] bg-[#1c2d4a]'}`}>
     <p className="mb-1 text-xs font-semibold text-[#c5d2e6]">{line.role==='user'?'Sen':'Vınvın'}</p>
     <p>{line.text}</p>
     {hasSpeech&&line.role==='gemini'&&<button type="button" aria-label="Vınvın yanıtını sesli oku" className="mt-1 flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-xs text-[#addbff] hover:bg-white/10" onClick={()=>readAloud(line.text)}>
      <Volume2 size={15} aria-hidden="true"/> Sesli oku
     </button>}
    </article>)}
    {busy&&<p role="status" className="text-sm text-[#c5d2e6]">Vınvın düşünüyor…</p>}
    <div ref={last}/>
   </div>
   <div className="shrink-0 p-3">
    <p className="mb-1.5 text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. {hasMic&&'Mikrofonu açarsan cihazın veya tarayıcın sesi tanıma servisine iletebilir. “Vın” diye başlayarak sorduğunda soru doğrudan gönderilir.'}</p>
    <form onSubmit={ask} className="flex items-end gap-1.5">
     {hasMic&&<button type="button" disabled={busy||(nativeAndroid&&listening)} className={control} aria-label={listening?(nativeAndroid?'Dinleniyor':'Dinlemeyi durdur'):'Türkçe konuş'} aria-pressed={listening} onClick={listen}>{listening?<Square size={17} aria-hidden="true"/>:<Mic size={18} aria-hidden="true"/>}</button>}
     <input aria-label="Vınvın’a sor" maxLength={250} className="biker-input min-h-11 min-w-0 flex-1 rounded-xl px-2.5 text-base" value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Vınvın’a sor…"/>
     <button type="submit" className={control+' !bg-[#82264e]'} aria-label="Sor" disabled={busy||listening||!draft.trim()}><Send size={18} aria-hidden="true"/></button>
    </form>
    {(notice||geminiState!=='ready')&&<p role="status" className="mt-1 text-xs text-[#addbff]">{notice||(geminiState==='checking'?'Gemini bağlantısı kontrol ediliyor…':'Gemini şu anda kullanılamıyor.')}</p>}
    <p className="mt-1.5 text-[11px] leading-relaxed text-[#c5d2e6]">Gönderdiğin soru Google Gemini’ye iletilir; bu pencere açıkken Vınvın konuşmasının son bölümü de bağlam olarak iletilir. Pencereyi kapatınca bağlam Riders’ta silinir. Diğer sohbetlerin ve GPS konumun iletilmez. Google ücretsiz kullanımdaki soruları hizmetlerini geliştirmek için kullanabilir. Kişisel bilgi yazma.</p>
   </div>
  </div>
 </dialog>;
}
