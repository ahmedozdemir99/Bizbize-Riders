import {cameraLabel,type CameraFacing} from '../services/pilotCamera';
import {useEffect,useRef,useState} from 'react';
import {RefreshCw,Maximize2,Mic,MicOff,Minimize2,Phone,PhoneOff,Video,VideoOff,Volume2} from 'lucide-react';
import {BrandLogo} from './BrandLogo';

type Props={
 caller:string; status:string; video:boolean; muted:boolean; cameraOff:boolean;
 media:{local?:MediaStream;remote?:MediaStream};
 facing:CameraFacing;cameraBusy:boolean;cameraNote:string;onFlip:()=>void;
 onEnd:()=>void; onMute:()=>void; onCamera:()=>void;
};
const ctl='inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[#627699] bg-[#243653] px-3 py-2 font-medium text-white focus-visible:outline-2';

export function PilotCallStage({caller,status,video,muted,cameraOff,media,facing,cameraBusy,cameraNote,onFlip,onEnd,onMute,onCamera}:Props){
 const [small,setSmall]=useState(false);
 const [audioBlocked,setAudioBlocked]=useState(false);
 const ref=useRef<HTMLDialogElement>(null);
 const remote=useRef<HTMLVideoElement>(null);
 const local=useRef<HTMLVideoElement>(null);
 useEffect(()=>{
   const panel=ref.current;
   if(!panel)return;
   if(panel.open)panel.close();
   if(small)panel.show();else panel.showModal();
   return()=>{if(panel.open)panel.close();};
 },[small]);
 useEffect(()=>{
   const a=remote.current;
   if(a&&media.remote){
     a.srcObject=media.remote;
     let active=true;
     void a.play().then(()=>{if(active)setAudioBlocked(false);}).catch(()=>{if(active)setAudioBlocked(true);});
     return()=>{active=false;a.srcObject=null;};
   }
   if(a)a.srcObject=null;
 },[media.remote]);
 useEffect(()=>{
   const element=local.current;
   if(element)element.srcObject=media.local??null;
 },[media.local]);
 const trySound=()=>void remote.current?.play().then(()=>setAudioBlocked(false)).catch(()=>setAudioBlocked(true));
 return <dialog ref={ref} aria-label="Arama ekranı" aria-modal={small?undefined:true}
   onCancel={ev=>{ev.preventDefault();ev.stopPropagation();setSmall(true);}}
   className={small?'riders-call-minimized relative m-0 mb-2 w-full max-w-none rounded-xl border border-[#8e4165] bg-[#17253c] p-2 text-white shadow-lg':
     'riders-call-stage fixed inset-0 m-0 max-h-none w-full max-w-none border-0 bg-[#101827] px-4 text-white open:flex open:flex-col open:items-center open:justify-center open:gap-4 backdrop:bg-[#101827]'}
   data-minimized={small}>
   <div className={video&&!small?'grid w-full max-w-2xl grid-cols-2 overflow-hidden rounded-xl border border-[#586d91] bg-black':
     'pointer-events-none absolute size-px overflow-hidden opacity-0'}>
     <video ref={remote} autoPlay playsInline aria-label="Karşı taraf" className="aspect-3/4 h-full w-full object-cover"/>
     <video ref={local} autoPlay muted playsInline aria-label="Kameran" className="aspect-3/4 h-full w-full object-cover"/>
   </div>
   {small?<div className="flex items-center gap-2">
     {video?<Video className="shrink-0 text-[#afceef]" size={20} aria-hidden="true"/>:<Phone className="shrink-0 text-[#afceef]" size={20} aria-hidden="true"/>}
     <button type="button" onClick={()=>setSmall(false)} title="Aramayı büyüt" aria-label="Aramayı büyüt" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
       <span className="min-w-0 flex-1"><strong className="block truncate text-sm">{caller}</strong><span className="block truncate text-xs text-[#c5d2e6]">{status}</span></span>
       <Maximize2 size={18} className="shrink-0" aria-hidden="true"/>
     </button>
     <button type="button" className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg bg-[#ad2442]" aria-label="Aramayı kapat" onClick={onEnd}><PhoneOff size={19}/></button>
   </div>:<>
     <BrandLogo className="h-14 w-14 rounded-2xl" />
     <div className="text-center">
       <p className="text-xs font-semibold uppercase tracking-widest text-[#b4cef3]">{video?'Görüntülü görüşme':'Sesli arama'}</p>
       <h2 className="break-words text-3xl font-bold">{caller}</h2>
       <p role="status" aria-live="polite" className="mt-2 text-[#c5d2e6]">{status}</p>
     </div>
     <div className="flex max-w-md flex-wrap justify-center gap-2">
       {media.local&&<button type="button" aria-pressed={muted} aria-label={muted?'Mikrofonu aç':'Mikrofonu kapat'} className={ctl} onClick={onMute}>
         {muted?<MicOff size={19}/>:<Mic size={19}/>}
       </button>}
       {media.local&&video&&<button type="button" disabled={cameraBusy} aria-pressed={cameraOff} aria-label={cameraOff?'Kamerayı aç':'Kamerayı kapat'} className={ctl} onClick={onCamera}>
         {cameraOff?<VideoOff size={19}/>:<Video size={19}/>}
       </button>}
       {media.local&&video&&!cameraOff&&<button type="button" disabled={cameraBusy} aria-label={cameraLabel(facing)} title={cameraLabel(facing)}
         onClick={onFlip} className={ctl+' disabled:opacity-50'}><RefreshCw size={19} aria-hidden="true"/> Kamera değiştir</button>}
       {audioBlocked&&<button className={ctl} onClick={trySound}><Volume2 size={19}/> Sesi aç</button>}
       <button type="button" className={ctl} aria-label="Aramayı küçült" onClick={()=>setSmall(true)}><Minimize2 size={19}/> Küçült</button>
       <button type="button" className={ctl+' bg-[#ad2442]'} onClick={onEnd}><PhoneOff size={19}/> Aramayı kapat</button>
     </div>
     {(cameraBusy||cameraNote)&&<p role="status" className="text-sm text-[#ffc8d7]">{cameraBusy?'Kamera değişiyor…':cameraNote}</p>}
   </>}
 </dialog>;
}
