export function RidFrog({size=32,className}:{size?:number;className?:string}){
  return <svg width={size} height={size} className={className} viewBox="0 0 40 36" fill="none" aria-hidden="true">
    <path d="M11 22c-2-2-6-1-7 2-1 2 1 4 4 4l-4 3c-.7.6-.3 1.6.6 1.6h9l3-4h7l3 4h9c.9 0 1.3-1 .6-1.6l-4-3c3 0 5-2 4-4-1-3-5-4-7-2" fill="#78ba56" stroke="#233b27" strokeWidth="1.5" strokeLinejoin="round"/>
    <path d="M9 14a6 6 0 1 1 11-3 6 6 0 1 1 11 3c3 2 4 5 3 8-1 5-7 7.5-14 7.5S7 27 6 22c-1-3 0-6 3-8Z" fill="#b4ee80" stroke="#233b27" strokeWidth="1.6" strokeLinejoin="round"/>
    <path d="M10 23c4 3.5 16 4.5 22-1-1 4-6 6-12 6-4.5 0-8-1.5-10-5Z" fill="#dcffad"/>
    <ellipse cx="14.1" cy="12.7" rx="2.5" ry="3" fill="#1c3222"/>
    <ellipse cx="25.9" cy="12.7" rx="2.5" ry="3" fill="#1c3222"/>
    <circle cx="14.8" cy="11.6" r=".8" fill="#fff"/>
    <circle cx="26.6" cy="11.6" r=".8" fill="#fff"/>
    <path d="M14.5 21c3.6 3 7.4 3 11 0" stroke="#345e38" strokeWidth="1.5" strokeLinecap="round"/>
    <path d="M10.2 20h1.5m16.6 0h1.5" stroke="#7fb756" strokeWidth="1.7" strokeLinecap="round"/>
  </svg>;
}

export function PilotRidButton({onOpen,disabled,label='Rid sürüş asistanı',wide=false}:{
  onOpen:(target:HTMLButtonElement)=>void;disabled?:boolean;label?:string;wide?:boolean;
}){
 return <button type="button" aria-label={label} title="Rid · Sesli komut" aria-haspopup="dialog" disabled={disabled}
  className={'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#9acd83] bg-[#244a34] px-1.5 text-[#e7ffcd] hover:bg-[#315b3f] focus-visible:outline-2 disabled:opacity-45 '+(wide?'px-2.5 text-xs font-semibold':'')}
  onClick={e=>onOpen(e.currentTarget)}><RidFrog size={24}/>{wide&&<span>Rid · Sesli komut</span>}</button>;
}
