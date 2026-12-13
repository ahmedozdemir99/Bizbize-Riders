import {useEffect,useRef,useState} from 'react';
import {Camera,X} from 'lucide-react';

type Props={onClose:()=>void;onPhoto:(file:File)=>void;maxBytes:number};
const stop=(stream:MediaStream|null)=>stream?.getTracks().forEach(track=>track.stop());

export function PilotPhotoCamera({onClose,onPhoto,maxBytes}:Props){
 const dialog=useRef<HTMLDialogElement>(null),video=useRef<HTMLVideoElement>(null);
 const callbacks=useRef({onClose,onPhoto});
 callbacks.current={onClose,onPhoto};
 const active=useRef(false),stream=useRef<MediaStream|null>(null),capturing=useRef(false);
 const [ready,setReady]=useState(false),[taking,setTaking]=useState(false),[slow,setSlow]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
   const modal=dialog.current;
   active.current=true;
   modal?.showModal();
   const startup=window.setTimeout(()=>setSlow(true),6000);
   const closeOnHide=()=>{if(document.hidden&&stream.current)callbacks.current.onClose();};
   document.addEventListener('visibilitychange',closeOnHide);
   async function open(){
     try{
       if(!navigator.mediaDevices?.getUserMedia)throw new DOMException('Camera unavailable','NotFoundError');
       const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{
         facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}
       }});
       if(!active.current||!video.current){stop(media);return;}
       if(document.hidden){stop(media);callbacks.current.onClose();return;}
       stream.current=media;
       media.getVideoTracks()[0]?.addEventListener('ended',()=>{
         if(active.current){setReady(false);setError('Kamera bağlantısı kesildi. Kapatıp yeniden aç.');}
       },{once:true});
       video.current.srcObject=media;
       await video.current.play();
       const preview=video.current;
       if(active.current&&preview?.videoWidth){
         if(typeof preview.requestVideoFrameCallback==='function')preview.requestVideoFrameCallback(()=>{if(active.current&&stream.current?.active)setReady(true);});
         else if(preview.readyState>=2)setReady(true);
         else preview.addEventListener('loadeddata',()=>{if(active.current&&stream.current?.active)setReady(true);},{once:true});
       }
     }catch(reason){
       if(!active.current)return;
       stop(stream.current);stream.current=null;setReady(false);
       const code=reason instanceof DOMException?reason.name:'';
       setError(code==='NotAllowedError'?'Kamera izni verilmedi. Cihaz veya tarayıcı ayarlarından Riders’a kamera izni ver.':
         code==='NotFoundError'?'Bu cihazda kullanılabilir kamera bulunamadı.':
         'Kamera açılamadı. Başka bir uygulama kamerayı kullanıyorsa kapatıp yeniden dene.');
     }
   }
   void open();
   return ()=>{active.current=false;window.clearTimeout(startup);modal?.close();stop(stream.current);stream.current=null;document.removeEventListener('visibilitychange',closeOnHide);};
 },[]);
 async function take(){
   const source=video.current;
   if(!ready||capturing.current||!source?.videoWidth||!source.videoHeight||source.readyState<2)return;
   capturing.current=true;setTaking(true);setError('');
   try{
     const canvas=document.createElement('canvas'),longEdge=Math.max(source.videoWidth,source.videoHeight);
     const scale=Math.min(1,1920/longEdge);
     canvas.width=Math.max(1,Math.round(source.videoWidth*scale));canvas.height=Math.max(1,Math.round(source.videoHeight*scale));
     const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No canvas');
     ctx.drawImage(source,0,0,canvas.width,canvas.height);
     for(const quality of [.9,.8,.65]){
       const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
       if(!active.current)return;
       if(blob&&blob.type==='image/jpeg'&&blob.size&&blob.size<=maxBytes){
         stop(stream.current);stream.current=null;
         callbacks.current.onPhoto(new File([blob],'Riders-Fotograf-'+Date.now()+'.jpg',{type:'image/jpeg'}));
         return;
       }
     }
     setError('Fotoğraf dosya sınırını aştı. Tekrar çekebilirsin.');
   }catch{if(active.current)setError('Fotoğraf çekilemedi. Tekrar dene.');}
   finally{capturing.current=false;if(active.current)setTaking(false);}
 }
 return <dialog ref={dialog} aria-label="Fotoğraf çek" onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}
   className={'fixed inset-0 m-auto max-h-[92dvh] w-[min(94vw,30rem)] overflow-auto rounded-2xl border border-[#566987] bg-[#101827] p-3 text-white '+(ready||error||slow?'backdrop:bg-black/75':'opacity-0 backdrop:bg-transparent')}
   aria-busy={!ready&&!error}>
   <header className="mb-2 flex items-center justify-between gap-2">
     <h2 className="font-semibold">Kamera</h2>
     <button type="button" aria-label="Kamerayı kapat" onClick={onClose} className="grid size-11 place-items-center rounded-lg border border-[#566987]"><X size={20}/></button>
   </header>
   <video ref={video} autoPlay playsInline muted aria-label="Kamera önizlemesi"
     aria-hidden={!ready} poster="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'%3E%3Cpath fill='%23000' d='M0 0h1v1H0z'/%3E%3C/svg%3E"
     className={ready?'block max-h-[60dvh] min-h-32 w-full rounded-xl bg-black object-contain':'absolute size-px opacity-0 pointer-events-none'}/>
   {(!ready||error)&&<p role="status" className="my-2 text-sm text-[#f4c9d8]">{error||'Kamera açılıyor…'}</p>}
   {ready&&<button type="button" disabled={taking} onClick={()=>void take()} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#a52e57] text-sm font-semibold disabled:opacity-50">
     <Camera size={19} aria-hidden="true"/>{taking?'Fotoğraf hazırlanıyor…':'Fotoğraf çek'}
   </button>}
 </dialog>;
}
