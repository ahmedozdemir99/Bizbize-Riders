import {PilotPhotoCamera} from './PilotPhotoCamera';
import {useEffect,useImperativeHandle,useRef,useState,type ChangeEvent,type Ref} from 'react';
import {FileUp,Mic,Send,Square,X} from 'lucide-react';

type Candidate={file:File;voice:boolean;preview?:string};
export type PilotMediaPicker='gallery'|'camera'|'document';
export type PilotMediaHandle={chooseFile:(picker?:PilotMediaPicker)=>void;startVoice:()=>void};
type Props={
  ref?:Ref<PilotMediaHandle>;compact?:boolean;onActiveChange?:(active:boolean)=>void;
  /** Resolve only after a successful upload; reject to keep the local draft. */
  onSend:(file:File,kind:'voice'|'file')=>Promise<void>;
  disabled?:boolean;accept?:string;maxBytes?:number;maxRecordingSeconds?:number;
};
type Capture={recorder:MediaRecorder;stream:MediaStream;chunks:Blob[];bytes:number;cancelled:boolean};
const formats=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'];
const supported='image/jpeg,image/png,image/webp,video/mp4,audio/mp4,audio/mpeg,audio/webm,audio/ogg,application/pdf';
export const pilotVoiceAvailable=()=>typeof window!=='undefined'&&window.isSecureContext&&
  typeof window.MediaRecorder==='function'&&!!navigator.mediaDevices?.getUserMedia;
const stopTracks=(stream:MediaStream)=>stream.getTracks().forEach(track=>track.stop());
const sizeLabel=(bytes:number)=>new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1}).format(bytes/(1024*1024))+' MB';

export function PilotMediaComposer({ref,compact=false,onActiveChange,onSend,disabled=false,accept=supported,maxBytes=8*1024*1024,maxRecordingSeconds=30}:Props) {
  const limit=Math.min(120,Math.max(5,Math.trunc(maxRecordingSeconds)||30));
  const [draft,setDraft]=useState<Candidate|null>(null);
  const [state,setState]=useState<'ready'|'permission'|'recording'|'finishing'|'sending'>('ready');
  const [error,setError]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const current=useRef<Capture|null>(null);
  const epoch=useRef(0);
  const mounted=useRef(false);
  const requesting=useRef(false);
  const sending=useRef(false);
  const preview=useRef<string|null>(null);
  const timers=useRef<{clock?:number;end?:number}>({});
  const picker=useRef<HTMLInputElement>(null);
  const gallery=useRef<HTMLInputElement>(null);
  const [cameraOpen,setCameraOpen]=useState(false);
  const allowed=accept.split(',').map(type=>type.trim()).filter(Boolean);
  const galleryTypes=allowed.filter(type=>type.startsWith('image/')||type.startsWith('video/')).join(',');
  const canRecord=pilotVoiceAvailable();
  const active=state!=='ready'||!!draft||cameraOpen;
  useEffect(()=>{onActiveChange?.(active);},[active,onActiveChange]);
  useEffect(()=>{if(disabled)setCameraOpen(false);},[disabled]);
  useImperativeHandle(ref,()=>({
    chooseFile(mode='document'){
      if(disabled||active)return;
      if(mode==='camera'){setError('');setCameraOpen(true);return;}
      (mode==='gallery'?gallery:picker).current?.click();
    },
    startVoice(){void start();},
  }));

  function clearTimers(){
    window.clearInterval(timers.current.clock);window.clearTimeout(timers.current.end);timers.current={};
  }
  function clearPreview(){
    if(preview.current)URL.revokeObjectURL(preview.current);preview.current=null;
  }
  function cancelCapture(){
    epoch.current++;requesting.current=false;clearTimers();
    const cap=current.current;current.current=null;
    if(!cap)return;
    cap.cancelled=true;
    if(cap.recorder.state!=='inactive'){try{cap.recorder.stop();}catch{/* already closing */}}
    stopTracks(cap.stream);
  }
  function finish(){
    const cap=current.current;
    if(!cap||cap.recorder.state!=='recording')return;
    clearTimers();setState('finishing');
    try{cap.recorder.stop();stopTracks(cap.stream);}
    catch{cancelCapture();setState('ready');setError('Ses kaydı durdurulamadı.');}
  }
  useEffect(()=>{
    mounted.current=true;
    const onHide=()=>{if(document.visibilityState==='hidden'&&current.current)finish();};
    document.addEventListener('visibilitychange',onHide);
    return ()=>{
      mounted.current=false;cancelCapture();clearPreview();
      document.removeEventListener('visibilitychange',onHide);
    };
  },[]);
  async function start(){
    if(!canRecord||disabled||cameraOpen||state!=='ready'||draft||current.current||requesting.current||sending.current)return;
    const key=++epoch.current;requesting.current=true;setState('permission');setError('');setElapsed(0);
    let stream:MediaStream|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if(!mounted.current||key!==epoch.current){stopTracks(stream);return;}
      if(document.visibilityState==='hidden'){stopTracks(stream);setState('ready');return;}
      const mime=formats.find(value=>MediaRecorder.isTypeSupported(value));
      const recorder=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:48000}:undefined);
      const cap:Capture={recorder,stream,chunks:[],bytes:0,cancelled:false};
      current.current=cap;
      recorder.ondataavailable=event=>{
        if(cap.cancelled||!event.data.size)return;
        cap.bytes+=event.data.size;
        if(cap.bytes>maxBytes){
          cancelCapture();setState('ready');setError('Ses kaydı boyut sınırını aştı.');return;
        }
        cap.chunks.push(event.data);
      };
      recorder.onerror=()=>{
        if(current.current!==cap)return;
        cancelCapture();setState('ready');setError('Ses kaydı tamamlanamadı.');
      };
      recorder.onstop=()=>{
        stopTracks(cap.stream);
        if(cap.cancelled||current.current!==cap||!mounted.current)return;
        clearTimers();current.current=null;setState('ready');
        const type=(recorder.mimeType||cap.chunks[0]?.type||'').split(';')[0].toLowerCase();
        const ext=type==='audio/mp4'?'m4a':type==='audio/webm'?'webm':type==='audio/ogg'?'ogg':'';
        if(!cap.bytes||!ext){setError('Kullanılabilir ses kaydı oluşmadı.');return;}
        const file=new File(cap.chunks,'Riders-Ses-'+Date.now()+'.'+ext,{type});
        clearPreview();const url=URL.createObjectURL(file);
        preview.current=url;setDraft({file,voice:true,preview:url});
      };
      recorder.start(250);setState('recording');
      const started=performance.now();
      timers.current.clock=window.setInterval(()=>setElapsed(Math.min(limit,Math.floor((performance.now()-started)/1000))),250);
      timers.current.end=window.setTimeout(finish,limit*1000);
    }catch(error){
      if(stream)stopTracks(stream);
      if(mounted.current&&key===epoch.current){
        cancelCapture();setState('ready');
        setError(error instanceof DOMException&&error.name==='NotAllowedError'?
          'Mikrofon izni verilmedi. Dosya seçmeye devam edebilirsin.':'Bu cihazda ses kaydı başlatılamadı.');
      }
    }finally{if(key===epoch.current)requesting.current=false;}
  }
  function choose(event:ChangeEvent<HTMLInputElement>){
    const file=event.currentTarget.files?.[0];event.currentTarget.value='';
    if(!file||disabled||sending.current||requesting.current||current.current)return;
    if(!file.size||file.size>maxBytes){setError('Dosya boş veya çok büyük. En fazla '+sizeLabel(maxBytes)+' seçebilirsin.');return;}
    clearPreview();setDraft({file,voice:false});setError('');
  }
  async function confirmSend(){
    if(!draft||disabled||state!=='ready'||sending.current)return;
    const item=draft;sending.current=true;setState('sending');setError('');
    try{
      await onSend(item.file,item.voice?'voice':'file');
      if(mounted.current){clearPreview();setDraft(null);}
    }catch{if(mounted.current)setError('Gönderilemedi. Dosyan burada; yeniden deneyebilirsin.');}
    finally{sending.current=false;if(mounted.current)setState('ready');}
  }
  const cancel=()=>{cancelCapture();setState('ready');setElapsed(0);setError('');};
  const button='inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-700 px-3 py-2 text-sm disabled:opacity-50';
  const accent='inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#a52e57] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
  return <>
    {compact&&<>
      <input ref={gallery} type="file" hidden aria-label="Galeriden seç" disabled={disabled} accept={galleryTypes||'image/*,video/*'} onChange={choose}/>
      <input ref={picker} type="file" hidden aria-label="Belge seç" disabled={disabled} accept={accept} onChange={choose}/>
    </>}
    {cameraOpen&&!disabled&&<PilotPhotoCamera maxBytes={maxBytes} onClose={()=>setCameraOpen(false)} onPhoto={file=>{
      clearPreview();const url=URL.createObjectURL(file);preview.current=url;
      setDraft({file,voice:false,preview:url});setCameraOpen(false);setError('');
    }}/>}
    {(!compact||(active&&!cameraOpen)||error)&&<div className="shrink-0 space-y-2 border-t border-zinc-800 px-2 py-2">
    {!compact&&state==='ready'&&!draft&&<div className="flex flex-wrap gap-2">
      <label className={button+' cursor-pointer focus-within:outline-2 focus-within:outline-offset-2'}>
        <FileUp size={17} aria-hidden="true"/>Dosya seç
        <input type="file" className="sr-only" aria-label="Dosya seç" disabled={disabled} accept={accept} onChange={choose}/>
      </label>
      {canRecord&&<button type="button" disabled={disabled} onClick={()=>void start()} className={button}><Mic size={17} aria-hidden="true"/>Ses kaydet</button>}
    </div>}
    {state==='permission'&&<div className="flex flex-wrap items-center gap-2">
      <span role="status" className="text-sm">Mikrofon izni bekleniyor…</span>
      <button type="button" onClick={cancel} className={button}>İptal</button>
    </div>}
    {(state==='recording'||state==='finishing')&&<div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-[#c5d2e6]">{state==='finishing'?'Kayıt hazırlanıyor…':elapsed+' / '+limit+' sn'}</span>
      {state==='recording'&&<button type="button" onClick={finish} className={accent}><Square size={16} aria-hidden="true"/>Kaydı bitir</button>}
      <button type="button" onClick={cancel} className={button}>Kaydı iptal et</button>
    </div>}
    {draft&&<section aria-label="Gönderim önizlemesi" className="space-y-2 rounded-xl border border-zinc-700 p-3">
      <p className="break-words text-sm">{draft.voice?'Ses kaydı':draft.file.name}</p>
      {draft.preview&&(draft.voice?<audio controls className="block w-full" src={draft.preview} aria-label="Ses kaydını dinle"/>:
        <img src={draft.preview} className="max-h-[28dvh] w-full rounded-lg object-contain" alt="Çekilen fotoğraf önizlemesi"/>)}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled||state==='sending'} onClick={()=>void confirmSend()} className={accent}>
          <Send size={16} aria-hidden="true"/>{state==='sending'?'Gönderiliyor…':draft.voice?'Ses kaydını gönder':draft.preview?'Fotoğrafı gönder':'Dosyayı gönder'}
        </button>
        <button type="button" disabled={state==='sending'} onClick={()=>{clearPreview();setDraft(null);setError('');}} className={button}>
          <X size={16} aria-hidden="true"/>Vazgeç
        </button>
      </div>
    </section>}
    {error&&<div className="flex items-center gap-2"><p role="status" className="flex-1 text-sm text-rose-200">{error}</p>
      {compact&&!draft&&<button type="button" aria-label="Dosya ve ses uyarısını kapat" onClick={()=>setError('')} className={button}><X size={16}/></button>}</div>}
  </div>}
  </>;
}
