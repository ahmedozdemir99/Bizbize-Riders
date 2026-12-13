export type CameraFacing='user'|'environment';
export const cameraFacing=(track?:MediaStreamTrack,fallback:CameraFacing='user'):CameraFacing=>{
 const facing=track?.getSettings().facingMode;
 return facing==='environment'||facing==='user'?facing:fallback;
};
export const oppositeCamera=(facing:CameraFacing):CameraFacing=>facing==='user'?'environment':'user';
export const cameraLabel=(facing:CameraFacing)=>facing==='user'?'Arka kameraya geç':'Ön kameraya geç';
export const convoyCameraConstraints:MediaTrackConstraints={width:{ideal:480,max:640},height:{ideal:360,max:480},frameRate:{ideal:18,max:24}};

export async function switchPilotCamera(
 stream:MediaStream,target:CameraFacing,connections:()=>RTCPeerConnection[],isCurrent:()=>boolean,
 limits:MediaTrackConstraints={},enable=true,
){
 const old=stream.getVideoTracks()[0];
 if(!old||!isCurrent())return 'unavailable';
 const settings=old.getSettings();
 const previous=cameraFacing(old,oppositeCamera(target));
 let replacement:MediaStreamTrack|undefined;
 let recovery:MediaStreamTrack|undefined;
 const capture=async(video:MediaTrackConstraints)=>{
   const media=await navigator.mediaDevices.getUserMedia({audio:false,video});
   const track=media.getVideoTracks()[0];
   for(const extra of media.getTracks())if(extra!==track)extra.stop();
   if(!track)throw new Error('No video track');
   return track;
 };
 const install=async(track:MediaStreamTrack)=>{
   if(!isCurrent())throw new Error('Call closed');
   track.enabled=enable;
   // New convoy peers use the current stream while existing senders swap in place.
   for(const previousTrack of stream.getVideoTracks())stream.removeTrack(previousTrack);
   stream.addTrack(track);
   await Promise.all(connections().map(async pc=>{
     const sender=pc.getSenders().find(item=>item.track?.kind==='video');
     if(!sender||sender.track===track)return;
     try{await sender.replaceTrack(track);}
     catch(error){if(pc.signalingState!=='closed')throw error;}
   }).map(task=>task.then(()=>true,()=>false))).then(results=>{
     if(results.includes(false))throw new Error('Could not replace camera');
   });
 };
 try{
   const constraints={...limits,facingMode:{exact:target}};
   try{replacement=await capture(constraints);}
   catch(error){
     // Some phones can only initialize one camera at a time.
     if(!isCurrent()||!(error instanceof DOMException)||!['NotReadableError','AbortError'].includes(error.name))throw error;
     old.stop();replacement=await capture(constraints);
   }
   const next=replacement.getSettings();
   if((next.facingMode&&next.facingMode!==target)||(settings.deviceId&&settings.deviceId===next.deviceId)){
     throw new Error('Requested camera unavailable');
   }
   await install(replacement);
   if(!isCurrent())throw new Error('Call closed');
   old.stop();
   return 'switched';
 }catch{
   if(isCurrent()){
     try{
       if(old.readyState==='live'){
         if(stream.getVideoTracks()[0]!==old)await install(old);
       }else{
         replacement?.stop();
         recovery=await capture({...limits,...(settings.deviceId?{deviceId:{exact:settings.deviceId}}:{facingMode:{exact:previous}})});
         await install(recovery);
       }
     }catch{
       old.stop();recovery?.stop();
       return 'lost';
     }finally{
       if(!isCurrent()){old.stop();recovery?.stop();}
       replacement?.stop();
     }
   }else{old.stop();replacement?.stop();}
   return 'unavailable';
 }
}

export const cameraSwitchNotice=(result:'switched'|'unavailable'|'lost')=>
 result==='lost'?'Kamera yeniden açılamadı. Sesli bağlantı sürüyor.':
 result==='unavailable'?'Diğer kameraya geçilemedi. Görüşme devam ediyor.':'';
