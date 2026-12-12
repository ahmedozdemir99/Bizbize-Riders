import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {MapPin,Mic,Paperclip,Plus,Radio,Send} from 'lucide-react';
import {PilotLiveLocation,type LiveGrant,type LivePoint,type PilotLiveLocationHandle} from './PilotLiveLocation';
import {PilotMediaComposer,pilotVoiceAvailable,type PilotMediaHandle} from './PilotMediaComposer';

type Props={
  draft:string;onDraft:(value:string)=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;
  busy:boolean;toolsDisabled:boolean;locating:boolean;onStaticLocation:()=>void;
  maxBytes:number;accept:string;onFile:(file:File,kind:'voice'|'file')=>Promise<void>;
  onLiveStart:(point:LivePoint)=>Promise<LiveGrant>;
  onLiveUpdate:(id:string,point:LivePoint)=>Promise<void>;
  onLiveStop:(id:string)=>Promise<void>;
};
const rowButton='flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffc186]';
const action='flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-[#332b26] focus-visible:bg-[#332b26] disabled:opacity-45';

export function PilotChatComposer({draft,onDraft,onSubmit,busy,toolsDisabled,locating,onStaticLocation,
  maxBytes,accept,onFile,onLiveStart,onLiveUpdate,onLiveStop}:Props) {
  const [open,setOpen]=useState(false);
  const [mediaActive,setMediaActive]=useState(false);
  const [liveActive,setLiveActive]=useState(false);
  const menuId=useId();
  const anchor=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const firstAction=useRef<HTMLButtonElement>(null);
  const media=useRef<PilotMediaHandle>(null);
  const live=useRef<PilotLiveLocationHandle>(null);
  const locked=busy||toolsDisabled;
  const text=!!draft.trim();

  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{
      if(event.target instanceof Node&&!anchor.current?.contains(event.target))setOpen(false);
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape')return;
      event.preventDefault();setOpen(false);trigger.current?.focus();
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('keydown',escape);
    };
  },[open]);

  useEffect(()=>{
    if(locked)setOpen(false);
  },[locked]);

  return <>
    <PilotLiveLocation ref={live} compact onActiveChange={setLiveActive} disabled={toolsDisabled}
      onStart={onLiveStart} onUpdate={onLiveUpdate} onStop={onLiveStop}/>
    <PilotMediaComposer ref={media} compact onActiveChange={setMediaActive} disabled={toolsDisabled}
      maxBytes={maxBytes} accept={accept} onSend={onFile}/>
    <form className="relative flex shrink-0 items-center gap-2 border-t border-[#332b26] p-2" aria-label="Sohbet yazma alanı"
      onSubmit={event=>{setOpen(false);onSubmit(event);}}>
      <div ref={anchor} className="relative isolate shrink-0">
        <button type="button" ref={trigger} aria-label="Paylaşım seçenekleri" aria-controls={menuId} aria-expanded={open}
          disabled={locked} className={rowButton+' border border-[#645044] bg-[#211c18] text-[#ffdebd]'}
          onClick={event=>{
            setOpen(!open);
            if(event.detail===0&&!open)requestAnimationFrame(()=>firstAction.current?.focus());
          }}><Plus size={22} aria-hidden="true"/></button>
        {open&&<div id={menuId} role="group" aria-label="Paylaşım seçenekleri"
          className="absolute bottom-full left-0 z-20 mb-2 w-48 max-w-[calc(100vw-3rem)] rounded-xl border border-[#645044] bg-[#211c18] p-1 text-[#ffe9d1] shadow-xl">
          <button type="button" ref={firstAction} disabled={mediaActive} className={action} onClick={()=>{setOpen(false);media.current?.chooseFile();}}>
            <Paperclip size={18} aria-hidden="true"/>Dosya seç
          </button>
          <button type="button" disabled={locating} aria-label="Konum paylaş" className={action} onClick={()=>{setOpen(false);onStaticLocation();}}>
            <MapPin size={18} aria-hidden="true"/>{locating?'Konum alınıyor…':'Şu anki konum'}
          </button>
          <button type="button" disabled={liveActive} className={action} onClick={()=>{setOpen(false);live.current?.openConsent();}}>
            <Radio size={18} aria-hidden="true"/>Canlı konum
          </button>
        </div>}
      </div>
      <input className="biker-input h-11 min-w-0 flex-1 rounded-3xl px-3 text-base" aria-label="Mesaj"
        placeholder="Mesaj yaz…" value={draft} onChange={event=>onDraft(event.target.value)} onFocus={()=>setOpen(false)} maxLength={4000}/>
      {text?<button type="submit" className={rowButton+' bg-[#a43812] text-white'} aria-label="Gönder" disabled={busy}>
        <Send size={19} aria-hidden="true"/>
      </button>:<button type="button" className={rowButton+' bg-[#a43812] text-white'} aria-label="Ses kaydet"
        disabled={locked||mediaActive||!pilotVoiceAvailable()}
        onClick={()=>{setOpen(false);media.current?.startVoice();}}><Mic size={19} aria-hidden="true"/></button>}
    </form>
  </>;
}
