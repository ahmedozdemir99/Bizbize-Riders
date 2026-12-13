import {useEffect,useRef,useState} from 'react';
import {Mic,Send,Square,Trash2} from 'lucide-react';
import {api,PilotError,type Session} from '../services/pilot';
import {convoyVoiceBytes,convoyVoiceMaxMs,convoyVoiceMime,type ConvoyVoiceMime} from '../../shared/convoyVoice';
export {convoyVoiceLabel,convoyVoiceMarker} from '../../shared/convoyVoice';

type Quote={id:string;senderId:string|null;senderName:string|null;text:string};
type Message=Quote&{createdAt:string;replyTo?:Quote|null};
type Clip={id:string;blob:Blob;mime:ConvoyVoiceMime;durationMs:number;url:string};
type Recording={stream:MediaStream;recorder:MediaRecorder;startedAt:number;chunks:Blob[];bytes:number;limitReached:boolean;elapsed?:number;timer?:number;clock?:number};
const endpoint=(groupId:string)=>'/ride-groups/'+encodeURIComponent(groupId)+'/voice-messages';
const maxBase64=Math.ceil(convoyVoiceBytes/3)*4;
const formats=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus','audio/ogg'];
const formatTime=(ms:number)=>'0:'+String(Math.min(30,Math.floor(ms/1000))).padStart(2,'0');
const control='flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-50';
const stopTracks=(stream:MediaStream)=>stream.getTracks().forEach(track=>track.stop());
function readBase64(blob:Blob){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',',2)[1]||'');
    reader.onerror=()=>reject(new Error('Kayıt okunamadı.'));
    reader.readAsDataURL(blob);
  });
}

export function PilotConvoyVoice({groupId,session,disabled=false,replyTo,onSent}:{
  groupId:string; session:Session; disabled?:boolean; replyTo?:string|null;
  onSent:(message:Message,replyId:string|null)=>void;
}) {
  const [phase,setPhase]=useState<'idle'|'permission'|'recording'|'stopping'|'sending'>('idle');
  const [elapsed,setElapsed]=useState(0);
  const [notice,setNotice]=useState('');
  const [quotaBlocked,setQuotaBlocked]=useState(false);
  const [clip,setClip]=useState<Clip|null>(null);
  const live=useRef<Recording|null>(null);
  const draft=useRef<Clip|null>(null);
  const active=useRef(false);
  const seq=useRef(0);
  const sending=useRef(false);
  const permission=useRef(false);
  const request=useRef<AbortController|null>(null);

  function resetDraft(){
    if(draft.current)URL.revokeObjectURL(draft.current.url);
    draft.current=null;
    setClip(null);setQuotaBlocked(false);setNotice('');
  }
  function stop(rec:Recording){
    if(live.current!==rec||rec.elapsed!==undefined)return;
    rec.elapsed=performance.now()-rec.startedAt;
    window.clearTimeout(rec.timer);window.clearInterval(rec.clock);
    setPhase('stopping');
    try{if(rec.recorder.state!=='inactive')rec.recorder.stop();}
    catch{live.current=null;setNotice('Ses kaydı durdurulamadı.');setPhase('idle');}
    finally{stopTracks(rec.stream);}
  }
  useEffect(()=>{
    active.current=true;
    const leave=()=>{
      if(!document.hidden)return;
      if(live.current)stop(live.current);
      else if(permission.current){
        seq.current++;
        permission.current=false;
        setPhase('idle');
      }
    };
    document.addEventListener('visibilitychange',leave);
    return()=>{
      active.current=false;seq.current++;
      document.removeEventListener('visibilitychange',leave);
      if(draft.current)URL.revokeObjectURL(draft.current.url);
      draft.current=null;
      request.current?.abort();request.current=null;
      const rec=live.current;
      live.current=null;
      if(!rec)return;
      window.clearTimeout(rec.timer);window.clearInterval(rec.clock);
      if(rec.recorder.state!=='inactive'){try{rec.recorder.stop();}catch{/* Device already lost. */}}
      stopTracks(rec.stream);
    };
  },[]);

  async function start(){
    if(disabled||live.current||draft.current||permission.current||sending.current)return;
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
      setNotice('Bu cihaz sesli mesaj kaydını desteklemiyor.');return;
    }
    const attempt=++seq.current;
    permission.current=true;setNotice('');setPhase('permission');
    let stream:MediaStream|undefined, capture:Recording|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:{ideal:1},echoCancellation:{ideal:true},noiseSuppression:{ideal:true}},video:false,
      });
      if(!active.current||seq.current!==attempt||document.hidden){stopTracks(stream);return;}
      const type=formats.find(mime=>MediaRecorder.isTypeSupported(mime));
      const recorder=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),audioBitsPerSecond:32000});
      const rec:Recording={stream,recorder,startedAt:performance.now(),chunks:[],bytes:0,limitReached:false};
      capture=rec;live.current=rec;
      recorder.ondataavailable=e=>{
        if(live.current!==rec||!e.data.size)return;
        if(rec.bytes+e.data.size>convoyVoiceBytes){rec.limitReached=true;stop(rec);return;}
        rec.bytes+=e.data.size;rec.chunks.push(e.data);
      };
      recorder.onerror=()=>{
        if(live.current!==rec)return;
        live.current=null;
        window.clearTimeout(rec.timer);window.clearInterval(rec.clock);
        stopTracks(rec.stream);
        setNotice('Ses kaydı tamamlanamadı. Tekrar dene.');setPhase('idle');
      };
      recorder.onstop=()=>{
        stopTracks(rec.stream);
        window.clearTimeout(rec.timer);window.clearInterval(rec.clock);
        if(!active.current||live.current!==rec)return;
        live.current=null;setPhase('idle');
        const mime=convoyVoiceMime(recorder.mimeType)||convoyVoiceMime(rec.chunks[0]?.type);
        const actual=rec.elapsed??performance.now()-rec.startedAt;
        if(!mime||!rec.bytes||actual<200){setNotice('Ses kaydı çok kısa veya okunamıyor.');return;}
        if(rec.limitReached||actual>convoyVoiceMaxMs+1000){setNotice('Kayıt sınırı aşıldı. Daha kısa bir kayıt yap.');return;}
        const blob=new Blob(rec.chunks,{type:mime});
        const next={id:crypto.randomUUID(),blob,mime,durationMs:Math.min(Math.round(actual),convoyVoiceMaxMs),url:URL.createObjectURL(blob)};
        draft.current=next;setClip(next);
      };
      recorder.start(250);
      rec.clock=window.setInterval(()=>setElapsed(performance.now()-rec.startedAt),250);
      rec.timer=window.setTimeout(()=>stop(rec),convoyVoiceMaxMs);
      setElapsed(0);setPhase('recording');
    }catch(error){
      if(capture&&live.current===capture){live.current=null;window.clearTimeout(capture.timer);window.clearInterval(capture.clock);}
      if(stream)stopTracks(stream);
      if(active.current&&seq.current===attempt){
        setPhase('idle');
        setNotice(error instanceof DOMException&&error.name==='NotAllowedError'?'Mikrofon iznini kontrol et.':'Mikrofon açılamadı. Tekrar dene.');
      }
    } finally{
      if(seq.current===attempt){
        permission.current=false;
        if(active.current&&document.hidden&&!live.current)setPhase('idle');
      }
    }
  }

  async function send(){
    const file=draft.current;
    if(!file||sending.current||disabled||quotaBlocked)return;
    sending.current=true;setPhase('sending');setNotice('');
    const controller=new AbortController();
    request.current=controller;
    const selectedReply=replyTo??null;
    try{
      const body={id:file.id,mime:file.mime,durationMs:file.durationMs,base64:await readBase64(file.blob),replyTo:selectedReply};
      if(controller.signal.aborted)return;
      const response=await api<{message:Message}>(endpoint(groupId),session,'POST',body,controller.signal);
      if(!active.current||controller.signal.aborted)return;
      resetDraft();onSent(response.message,selectedReply);
    }catch(error){
      if(!active.current||controller.signal.aborted)return;
      const quota=error instanceof PilotError&&error.code==='group_voice_quota';
      setQuotaBlocked(quota);
      setNotice(quota?'Bu kayıt kalan ücretsiz depolama alanına sığmıyor. Daha kısa bir kayıt deneyebilirsin.':
        error instanceof PilotError&&error.code==='rate_limited'?'Peş peşe çok deneme yapıldı. Bir dakika sonra tekrar dene.':
        'Kayıt gönderilemedi. Taslağın duruyor.');
    }
    finally{
      if(request.current===controller){request.current=null;sending.current=false;if(active.current)setPhase('idle');}
    }
  }

  return <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#425777] bg-[#131e33] p-2" aria-label="Kortej sesli mesajı">
    {clip ? <>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#c6e5ff]">Ses taslağı · Gönderilmedi</p>
        <audio className="mt-1 block w-full min-w-0 max-w-full" src={clip.url} controls preload="metadata" aria-label="Sesli mesajı önizle"/>
      </div>
      <button type="button" className={control+' border-[#7e3b54] text-[#ffbfd0]'} disabled={phase==='sending'} onClick={resetDraft}
        aria-label="Ses taslağını sil"><Trash2 size={17} aria-hidden="true"/></button>
      <button type="button" className={control+' border-[#b0466c] bg-[#842847] text-white'} disabled={disabled||quotaBlocked||phase==='sending'} onClick={()=>void send()}>
        <Send size={17} aria-hidden="true"/>{phase==='sending'?'Gönderiliyor…':'Sesi gönder'}
      </button>
    </> : phase==='recording'||phase==='stopping'?<>
      <span className="flex-1 tabular-nums text-sm font-semibold text-[#ffc5d4]">Kayıt: {formatTime(elapsed)} / 0:30</span>
      <button type="button" className={control+' border-[#ab5571] bg-[#682d41] text-white'} disabled={phase==='stopping'} onClick={()=>{if(live.current)stop(live.current);}}>
        <Square size={16} aria-hidden="true"/>Kaydı durdur
      </button>
    </>:<button type="button" className={control+' max-w-full border-[#58789b] bg-[#1a3653] text-[#d5ebff]'} disabled={disabled||phase==='permission'} onClick={()=>void start()}>
      <Mic size={17} aria-hidden="true"/>{phase==='permission'?'Mikrofon bekleniyor…':'Sesli mesaj kaydet'}
    </button>}
    {notice&&<p role="status" className="basis-full text-xs text-[#ffc5d4]">{notice}</p>}
  </div>;
}

export function PilotConvoyVoicePlayback({groupId,messageId,session}:{
  groupId:string;messageId:string;session:Session;
}) {
  const [url,setUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const ref=useRef<{url:string;controller:AbortController|null}>({url:'',controller:null});
  useEffect(()=>{
    const state={url:'',controller:null as AbortController|null};
    ref.current=state;
    setUrl('');setError('');setBusy(false);
    return()=>{state.controller?.abort();if(state.url)URL.revokeObjectURL(state.url);};
  },[messageId,groupId,session]);

  async function load(){
    const state=ref.current;
    if(state.controller||state.url)return;
    const controller=new AbortController();
    state.controller=controller;setBusy(true);setError('');
    try{
      const file=await api<{mime:string;base64:string;durationMs:number}>(endpoint(groupId)+'/'+encodeURIComponent(messageId),session,'GET',undefined,controller.signal);
      if(controller.signal.aborted||state!==ref.current)return;
      const mime=convoyVoiceMime(file.mime);
      if(!mime||typeof file.base64!=='string'||file.base64.length>maxBase64)throw new Error('invalid_clip');
      const bytes=Uint8Array.from(atob(file.base64),value=>value.charCodeAt(0));
      if(bytes.length<1||bytes.length>convoyVoiceBytes)throw new Error('invalid_clip');
      state.url=URL.createObjectURL(new Blob([bytes],{type:mime}));
      setUrl(state.url);
    }catch{if(!controller.signal.aborted&&state===ref.current)setError('Sesli mesaj açılamadı.');}
    finally{if(!controller.signal.aborted&&state===ref.current){state.controller=null;setBusy(false);}}
  }
  return <div className="my-1 min-w-0">
    {url?<audio src={url} controls className="block w-full max-w-full" preload="metadata" aria-label="Kortej sesli mesajını dinle"
      onError={()=>setError('Bu cihaz kayıt biçimini oynatamadı.')}/>:
      <button type="button" className={control+' border-[#5684a8] text-[#d7efff]'} disabled={busy} onClick={()=>void load()}>
        <Mic size={16} aria-hidden="true"/>{busy?'Açılıyor…':'Sesli mesajı aç'}
      </button>}
    {error&&<p className="mt-1 text-xs text-[#ffc5d4]" role="status">{error}</p>}
  </div>;
}
