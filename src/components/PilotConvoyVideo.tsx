import {cameraFacing,cameraLabel,cameraSwitchNotice,convoyCameraConstraints,oppositeCamera,type CameraFacing} from '../services/pilotCamera';
import {useEffect,useState,useRef} from 'react';
import {RefreshCw,Mic,MicOff,PhoneOff,Video,VideoOff,Users} from 'lucide-react';
import {api,PilotError,type Session} from '../services/pilot';
import {createPilotTurnLookup} from '../services/pilotTurn';
import {createConvoyVideo,convoyVideoBase,convoyVideoLimit,type VideoMember} from '../services/convoyVideo';

type Props={groupId:string;groupName:string;session:Session;disabled:boolean};
const tile='relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl border border-[#435778] bg-[#1a2940]';
const control='inline-flex min-h-12 min-w-12 items-center justify-center gap-2 rounded-xl border border-[#586d91] px-3 py-2 font-semibold';

function Tile({name,media,own,camera=true}:{name?:string;media?:MediaStream;own?:boolean;camera?:boolean}){
 const ref=useRef<HTMLVideoElement>(null);
 useEffect(()=>{
   const video=ref.current;if(!video)return;
   video.srcObject=media??null;
   if(media)void video.play().catch(()=>{});
   return()=>{video.srcObject=null;};
 },[media]);
 return <div className={tile}>
   <video ref={ref} autoPlay playsInline muted={!!own} aria-label={name||undefined}
     className={media&&camera?'absolute inset-0 size-full object-cover':'absolute size-px opacity-0'}/>
   {!(media&&camera)&&<div className="flex flex-col items-center gap-2 p-2 text-center text-xs text-[#d7e4f6] sm:text-sm">
     {own&&!camera?<VideoOff size={25}/>:<Users size={25}/>}
     {own&&!camera?'Kamera kapalı':name?'Bağlanıyor…':'Katılımcı bekleniyor'}
   </div>}
   {name&&<span className="absolute inset-x-0 bottom-0 truncate bg-black/75 px-2 py-1 text-left text-xs sm:text-sm">{name}{own?' · Sen':''}</span>}
 </div>;
}

export function PilotConvoyVideo({groupId,groupName,session,disabled}:Props){
 const [turn]=useState(()=>createPilotTurnLookup(target=>api('/turn',target,'POST')));
 const [count,setCount]=useState(0);
 const [stage,setStage]=useState(false);
 const [pending,setPending]=useState(false);
 const [note,setNote]=useState('');
 const [status,setStatus]=useState('Bağlanıyor…');
 const [muted,setMuted]=useState(false);
 const [camera,setCamera]=useState(true);
 const [facing,setFacing]=useState<CameraFacing>('user');
 const [cameraBusy,setCameraBusy]=useState(false);
 const [cameraNote,setCameraNote]=useState('');
 const flipPending=useRef(false);
 const [roster,setRoster]=useState<VideoMember[]>([]);
 const [streams,setStreams]=useState<Record<string,MediaStream>>({});
 const [local,setLocal]=useState<MediaStream>();
 const own=useRef('');
 const requested=useRef<symbol|null>(null);
 const client=useRef<ReturnType<typeof createConvoyVideo>|null>(null);
 const stageRef=useRef(stage);stageRef.current=stage;
 const callDialog=useRef<HTMLDialogElement>(null);
 const base=convoyVideoBase(groupId);
 const close=()=>{
   requested.current=null;
   client.current?.stop();client.current=null;
   own.current='';flipPending.current=false;setCameraBusy(false);setCameraNote('');setStage(false);setPending(false);setLocal(undefined);setRoster([]);setStreams({});setMuted(false);setCamera(true);
 };
 useEffect(()=>{
   let mounted=true;
   async function sample(){
     if(document.hidden||requested.current||stageRef.current)return;
     try{const result=await api<{count:number}>(base,session);if(mounted)setCount(result.count);}
     catch{/* The start/join button reports actionable errors. */}
   }
   void sample();
   const timer=setInterval(sample,9000);
   return()=>{mounted=false;clearInterval(timer);requested.current=null;client.current?.stop();client.current=null;turn.clear(session);};
 },[base,session,turn]);
 useEffect(()=>{
   const dialog=callDialog.current;
   if(stage&&dialog&&!dialog.open)dialog.showModal();
   return()=>{if(dialog?.open)dialog.close();};
 },[stage]);
 async function join(){
   if(disabled||requested.current||stageRef.current)return;
   if(!navigator.mediaDevices?.getUserMedia){setNote('Bu cihazda kamera ve mikrofon kullanılamıyor.');return;}
   const stamp=requested.current=Symbol(),ticket=crypto.randomUUID();
   let gained:MediaStream|undefined,reserved=false;
   setNote('');setPending(true);setStatus('Bağlanıyor…');
   try{
     const config=turn.config(session);
     gained=await navigator.mediaDevices.getUserMedia({
       audio:{echoCancellation:{ideal:true},noiseSuppression:{ideal:true},autoGainControl:{ideal:true}},
       video:{...convoyCameraConstraints,facingMode:{ideal:'user'}}
     });
     if(requested.current!==stamp)return;
     await api(base+'/join',session,'POST',{seat:ticket});
     reserved=true;
     const rtcConfig=await config;
     if(requested.current!==stamp)return;
     own.current=ticket;setFacing(cameraFacing(gained.getVideoTracks()[0]));setLocal(gained);setStage(true);
     setRoster([{id:ticket,name:session.user.name,slot:new Date().toISOString()}]);
     client.current=createConvoyVideo(groupId,session,gained,rtcConfig,{
       roster:setRoster,status:setStatus,stream:(id,media)=>setStreams(previous=>{
         if(media)return previous[id]===media?previous:{...previous,[id]:media};
         const next={...previous};delete next[id];return next;
       }),
       ended:()=>{close();setCount(0);setNote('Görüşme sona erdi veya bağlantı kesildi.');},
     },ticket);
     gained=undefined;reserved=false;
   }catch(error){
     if(requested.current===stamp){
       const code=error instanceof PilotError?error.code:'';
       setNote(code==='video_full'?'Görüşme dolu. En fazla 4 sürücü katılabilir.':
         code==='video_already_joined'?'Bu hesap başka bir cihazda veya kortejde görüşmede.':
         error instanceof DOMException?'Kamera ve mikrofon iznini kontrol et.':'Görüşme açılamadı. Bağlantını kontrol edip tekrar dene.');
       if(code==='video_full')setCount(4);
     }
   }finally{
     gained?.getTracks().forEach(track=>track.stop());
     if(reserved)void api(base+'/leave',session,'POST',{seat:ticket}).catch(()=>{});
     if(requested.current===stamp){requested.current=null;setPending(false);}
   }
 }
 function toggleMic(){local?.getAudioTracks().forEach(track=>{track.enabled=muted;});setMuted(!muted);}
 function toggleCamera(){if(flipPending.current)return;local?.getVideoTracks().forEach(track=>{track.enabled=!camera;});setCamera(!camera);}
 async function flipCamera(){
   const ownClient=client.current;
   if(!ownClient||!camera||flipPending.current)return;
   const next=oppositeCamera(facing);
   flipPending.current=true;setCameraBusy(true);setCameraNote('');
   try{
     const result=await ownClient.flip(next);
     if(client.current!==ownClient)return;
     if(result==='switched')setFacing(next);
     setLocal(ownClient.preview());setCameraNote(cameraSwitchNotice(result));
   }finally{
     if(client.current===ownClient){flipPending.current=false;setCameraBusy(false);}
   }
 }
 return <section aria-label="Kortej görüntülü araması" className="space-y-2">
   <button type="button" disabled={disabled||pending||count>=convoyVideoLimit} onClick={()=>void join()}
     className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[#729ac8] bg-[#203d62] px-3 text-sm font-semibold text-[#eef7ff] disabled:opacity-60">
     <span className="flex items-center gap-2"><Video size={18}/>{pending?'Kamera açılıyor…':count?'Görüntülü görüşmeye katıl':'Görüntülü görüşme başlat'}</span><span>{count}/4</span>
   </button>
   {count>=4&&<p className="text-sm text-[#d7e4f6]">Görüşme dolu.</p>}
   {note&&<p role="status" className="text-sm text-[#ffc8d7]">{note}</p>}
   {stage&&<dialog ref={callDialog} onCancel={e=>{e.preventDefault();e.stopPropagation();close();}} aria-label="Kortej görüntülü görüşme" className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0 bg-[#101827] p-3 text-white open:grid open:grid-rows-[auto_1fr_auto] open:gap-3 backdrop:bg-[#101827]"
       style={{paddingTop:'max(12px,env(safe-area-inset-top))',paddingBottom:'max(12px,env(safe-area-inset-bottom))'}}>
     <header><h2 className="truncate text-lg font-bold sm:text-xl">{groupName} · Görüntülü görüşme</h2>
       {(cameraBusy||cameraNote)&&<p role="status" className="text-xs text-[#ffc8d7]">{cameraBusy?'Kamera değişiyor…':cameraNote}</p>}
       <p className="text-xs text-[#bcd1ed]" role="status">{roster.length}/4 · {status} · Yalnızca durduğunda kullan</p></header>
     <div aria-label="Dört görüntü kutusu" className="grid min-h-0 grid-cols-2 grid-rows-2 gap-2">
       {Array.from({length:4},(_,i)=>{
         const member=roster[i],self=member?.id===own.current;
         return <Tile key={member?.id??'waiting-'+i} name={member?.name} own={self} camera={!self||camera} media={self?local:member?streams[member.id]:undefined}/>;
       })}
     </div>
     <footer className="flex flex-wrap justify-center gap-2">
       <button type="button" className={control} aria-pressed={muted} aria-label={muted?'Mikrofonu aç':'Mikrofonu kapat'} onClick={toggleMic}>{muted?<MicOff size={20}/>:<Mic size={20}/>}</button>
       <button type="button" className={control} disabled={cameraBusy} aria-pressed={!camera} aria-label={camera?'Kamerayı kapat':'Kamerayı aç'} onClick={toggleCamera}>{camera?<Video size={20}/>:<VideoOff size={20}/>}</button>
       {camera&&<button type="button" className={control+' disabled:opacity-50'} disabled={cameraBusy} title={cameraLabel(facing)}
         aria-label={cameraLabel(facing)} onClick={()=>void flipCamera()}><RefreshCw size={20} aria-hidden="true"/> Kamera değiştir</button>}
       <button type="button" className={control+' bg-[#ad2442]'} onClick={close}><PhoneOff size={20}/> Ayrıl</button>
     </footer>
   </dialog>}
 </section>;
}
