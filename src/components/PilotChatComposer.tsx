import {PilotMotoPicker,PilotMotoGif} from './PilotMotoPicker';
import type {MotoGifId} from '../services/pilotMotoGif';
import type {LiveLocationMinutes} from '../../shared/liveLocationDurations';
import {useEffect,useId,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {ArrowLeft,Camera,FileText,Image,MapPin,Mic,Plus,Radio,Route,Send,Smile,X} from 'lucide-react';
import {PilotLiveLocation,type LiveGrant,type LivePoint,type PilotLiveLocationHandle} from './PilotLiveLocation';
import {PilotMediaComposer,pilotVoiceAvailable,type PilotMediaHandle,type PilotMediaPicker} from './PilotMediaComposer';

import {PilotRideQuickMessages} from './PilotRideQuickMessages';

type Props={
  draft:string;onDraft:(value:string)=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;
  busy:boolean;toolsDisabled:boolean;locating:boolean;onStaticLocation:()=>void;
  onMotoGif:(id:MotoGifId)=>Promise<boolean>;
  maxBytes:number;accept:string;onFile:(file:File,kind:'voice'|'file')=>Promise<void>;
  onLiveStart:(point:LivePoint,minutes:LiveLocationMinutes)=>Promise<LiveGrant>;
  onLiveUpdate:(id:string,point:LivePoint)=>Promise<void>;
  onLiveStop:(id:string)=>Promise<void>;
};
const rowButton='flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffaaca]';
const tileOutline='focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffaaca]';
function Tile({name,icon,colors,disabled=false,onClick}:{name:string;icon:ReactNode;colors:string;disabled?:boolean;onClick:()=>void}) {
  return <button type="button" disabled={disabled} onClick={onClick}
    className={'flex min-h-[5rem] min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-0.5 py-1.5 text-center text-xs font-semibold leading-tight text-[#e7eefb] hover:bg-white/5 disabled:opacity-45 '+tileOutline}>
    <span aria-hidden="true" className={'grid h-11 w-11 shrink-0 place-items-center rounded-full '+colors}>{icon}</span>
    <span className="break-words">{name}</span>
  </button>;
}

export function PilotChatComposer({draft,onDraft,onSubmit,busy,toolsDisabled,locating,onStaticLocation,
  maxBytes,accept,onFile,onMotoGif,onLiveStart,onLiveUpdate,onLiveStop}:Props) {
  const [sheet,setSheet]=useState<'attachments'|'emoji'|'quick'|null>(null);
  const [pendingGif,setPendingGif]=useState<MotoGifId|null>(null);
  const [mediaActive,setMediaActive]=useState(false);
  const [liveActive,setLiveActive]=useState(false);
  const sheetId=useId(),titleId=useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const textField=useRef<HTMLInputElement>(null);
  const selection=useRef<{start:number;end:number}|null>(null);
  const media=useRef<PilotMediaHandle>(null);
  const live=useRef<PilotLiveLocationHandle>(null);
  const locked=busy||toolsDisabled;
  const text=!!draft.trim();

  function closeSheet(){
    if(dialog.current?.open)dialog.current.close();
    setSheet(null);
  }
  function openSheet(mode:'attachments'|'emoji'){
    const field=textField.current;
    selection.current=field&&field.selectionStart!==null&&field.selectionEnd!==null?
      {start:field.selectionStart,end:field.selectionEnd}:null;
    setSheet(mode);
  }
  useEffect(()=>{
    const element=dialog.current;
    if(sheet&&element&&!element.open)element.showModal();
    if(!sheet&&element?.open)element.close();
  },[sheet]);
  useEffect(()=>{
    if(locked&&dialog.current?.open)closeSheet();
  },[locked]);

  function pick(target:PilotMediaPicker) {
    // Release the modal's inert background synchronously and preserve this click's
    // activation for the file picker. The camera opens as its own dialog.
    closeSheet();media.current?.chooseFile(target);
  }
  function insertEmoji(value:string) {
    const from=Math.min(draft.length,selection.current?.start??draft.length);
    const to=Math.max(from,Math.min(draft.length,selection.current?.end??draft.length));
    const next=draft.slice(0,from)+value+draft.slice(to);
    if(next.length>4000)return;
    onDraft(next);closeSheet();
    const field=textField.current;
    field?.focus();
    requestAnimationFrame(()=>field?.setSelectionRange(from+value.length,from+value.length));
  }

  return <>
    <PilotLiveLocation ref={live} compact onActiveChange={setLiveActive} disabled={locked}
      onStart={onLiveStart} onUpdate={onLiveUpdate} onStop={onLiveStop}/>
    <PilotMediaComposer ref={media} compact onActiveChange={setMediaActive} disabled={locked}
      maxBytes={maxBytes} accept={accept} onSend={onFile}/>
    {pendingGif&&<div className="flex flex-wrap items-center gap-2 border-t border-[#303c53] px-3 py-2" aria-label="GIF önizlemesi">
      <div className="mr-auto w-24"><PilotMotoGif id={pendingGif}/></div>
      <button type="button" disabled={locked} onClick={()=>setPendingGif(null)} className="min-h-11 rounded-lg border border-[#566987] px-3 text-sm">Vazgeç</button>
      <button type="button" disabled={locked} onClick={()=>void onMotoGif(pendingGif).then(sent=>{if(sent)setPendingGif(null);})} className="min-h-11 rounded-lg bg-[#a52e57] px-3 text-sm">GIF gönder</button>
    </div>}
    <form className="relative flex shrink-0 items-center gap-2 border-t border-[#303c53] p-2" aria-label="Sohbet yazma alanı"
      onSubmit={event=>{closeSheet();onSubmit(event);}}>
      <button type="button" aria-label="Paylaşım seçenekleri" aria-controls={sheetId} aria-haspopup="dialog" aria-expanded={sheet==='attachments'||sheet==='quick'}
        disabled={locked} className={rowButton+' border border-[#566987] bg-[#17243a] text-[#ffd5e3]'}
        onClick={()=>openSheet('attachments')}><Plus size={22} aria-hidden="true"/></button>
      <div className="biker-input flex h-11 min-w-0 flex-1 items-center rounded-3xl">
        <button type="button" aria-label="Emoji ve GIF" title="Emoji ve GIF" aria-controls={sheetId} aria-haspopup="dialog" aria-expanded={sheet==='emoji'}
          disabled={locked} className="grid h-11 min-w-11 shrink-0 place-items-center rounded-full text-[#b5d8fc] hover:bg-[#4661824a] focus-visible:outline-2 disabled:opacity-50"
          onClick={()=>openSheet('emoji')}><Smile size={20} aria-hidden="true"/></button>
        <input ref={textField} className="h-full min-w-0 flex-1 rounded-r-3xl bg-transparent pr-3 text-base outline-none" aria-label="Mesaj"
          placeholder="Mesaj yaz…" value={draft} onChange={event=>onDraft(event.target.value)} maxLength={4000}/>
      </div>
      {text?<button type="submit" className={rowButton+' bg-[#a52e57] text-white'} aria-label="Gönder" disabled={busy}>
        <Send size={19} aria-hidden="true"/>
      </button>:<button type="button" className={rowButton+' bg-[#a52e57] text-white'} aria-label="Ses kaydet"
        disabled={locked||mediaActive||!pilotVoiceAvailable()}
        onClick={()=>{closeSheet();media.current?.startVoice();}}><Mic size={19} aria-hidden="true"/></button>}
    </form>
    <dialog ref={dialog} id={sheetId} aria-labelledby={titleId}
      onCancel={event=>{event.preventDefault();sheet==='quick'?setSheet('attachments'):closeSheet();}}
      onClick={event=>{if(event.target===event.currentTarget)closeSheet();}}
      className="fixed inset-x-0 top-auto bottom-0 m-auto mb-0 max-h-[74dvh] w-full max-w-[30rem] overflow-auto rounded-t-[1.5rem] border border-[#36465e] bg-[#17243a] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/65">
      <div className="px-3 pt-2 sm:px-5" style={{paddingBottom:'max(16px, env(safe-area-inset-bottom, 0px))'}}>
        <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-[#657894]" aria-hidden="true"/>
        <header className="mb-1.5 flex items-center gap-2 px-1">
          {sheet==='quick'&&<button type="button" aria-label="Paylaşım seçeneklerine dön" className={rowButton}
            onClick={()=>setSheet('attachments')}><ArrowLeft size={19} aria-hidden="true"/></button>}
          <h2 id={titleId} className="min-w-0 flex-1 text-base font-semibold">{sheet==='emoji'?'Emoji ve GIF':sheet==='quick'?'Hazır mesajlar':'Paylaşım seçenekleri'}</h2>
          <button type="button" aria-label="Paylaşım seçeneklerini kapat" autoFocus className={rowButton+' text-[#e1ebf8]'}
            onClick={closeSheet}><X size={20} aria-hidden="true"/></button>
        </header>
        {sheet==='emoji'?<PilotMotoPicker onEmoji={insertEmoji} onGif={id=>{setPendingGif(id);closeSheet();}}/>:sheet==='quick'?<PilotRideQuickMessages draft={draft} disabled={locked} onChoose={next=>{onDraft(next);closeSheet();textField.current?.focus();}}/>:<div className="grid grid-cols-3 gap-x-2 gap-y-2 sm:grid-cols-4 sm:gap-x-1">
          <Tile name="Galeri" icon={<Image size={20}/>} colors="bg-violet-900/70 text-violet-100" disabled={mediaActive||locked} onClick={()=>pick('gallery')}/>
          <Tile name="Kamera" icon={<Camera size={20}/>} colors="bg-fuchsia-900/70 text-fuchsia-100" disabled={mediaActive||locked} onClick={()=>pick('camera')}/>
          <Tile name="Belge" icon={<FileText size={20}/>} colors="bg-blue-900/70 text-blue-100" disabled={mediaActive||locked} onClick={()=>pick('document')}/>
          <Tile name={locating?'Konum alınıyor…':'Konum'} icon={<MapPin size={20}/>} colors="bg-emerald-900/75 text-emerald-100" disabled={locating||locked}
            onClick={()=>{closeSheet();onStaticLocation();}}/>
          <Tile name="Canlı konum" icon={<Radio size={20}/>} colors="bg-teal-900/75 text-teal-100" disabled={liveActive||locked}
            onClick={()=>{closeSheet();live.current?.openConsent();}}/>
          <Tile name="Hazır mesaj" icon={<Route size={20}/>} colors="bg-[#324668] text-[#e6f0ff]" onClick={()=>setSheet('quick')}/>
        </div>}
      </div>
    </dialog>
  </>;
}
