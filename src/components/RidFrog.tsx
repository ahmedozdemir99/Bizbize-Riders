import {Mic} from 'lucide-react';
/** Approved Vınvın mascot, embedded with the web app and Android APK. */
export function VinvinSquirrel({size=32,className}:{size?:number;className?:string}){
 return <img src="/vinvin-moto-v1.webp" alt="" aria-hidden="true" draggable={false}
  data-vinvin-mascot="motor" width={size} height={size} className={className}/>;
}

export function PilotRidButton({onOpen,disabled,label='Vınvın sürüş asistanı'}:{
 onOpen:(target:HTMLButtonElement)=>void;disabled?:boolean;label?:string;
}){
 return <button type="button" aria-label={label} title="Vınvın" aria-haspopup="dialog" disabled={disabled}
  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-0.5 rounded-xl border border-[#9acd83] bg-[#244a34] px-1.5 text-[#e7ffcd] hover:bg-[#315b3f] focus-visible:outline-2 disabled:opacity-45"
  onClick={e=>onOpen(e.currentTarget)}><VinvinSquirrel size={27}/><Mic size={13} aria-hidden="true" data-vinvin-mic=""/></button>;
}
