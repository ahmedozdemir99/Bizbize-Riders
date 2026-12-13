/** Copper squirrel with a curled tail and a burgundy road helmet. */
export function VinvinSquirrel({size=32,className}:{size?:number;className?:string}){
 return <svg width={size} height={size} className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
  <path d="M25 41c-9 3-19-.4-21-8-2.3-8.8 4.4-11.7 4-17.8-3.8 1.7-7-1.7-4.4-5.3C8 4.7 20 4.9 22 15.3c1.9 9.9-6.7 11.5-5.9 17.8.5 3.8 5.6 4.6 9.7 2.4" fill="#b35d35" stroke="#592e28" strokeWidth="1.8" strokeLinejoin="round"/>
  <path d="M9 10c6.7-2.5 11 2.6 9.5 8.8-.8 3-4.3 5.5-5.7 10.3-1 3.3.9 7.6 4.5 9.2" stroke="#f3a569" strokeWidth="2.3" strokeLinecap="round"/>
  <path d="M18.8 43.4c-1.8-5 1.7-11.7 7.6-13.6 7.6-2.6 14 3.2 13 9.6l3.2 2.3c.8.6.5 2-.5 2.1H19.2Z" fill="#d47a45" stroke="#592e28" strokeWidth="1.6"/>
  <path d="M25.1 42.6c-.6-2 1.6-4.6 5.7-5.6 3.4-.8 6.4 0 8 1.5-.3 2.6-3.2 4.3-6 4.3Z" fill="#ffd099"/>
  <path d="M23 16c-1.9-3.9-1.5-7.8.7-10.9 1.2 1.1 4.2 4.2 4.5 7.8M30 12.8c0-3.4 1.2-6.8 3.7-9 1.5 2 3.4 5.4 2.1 8.9" fill="#d88450" stroke="#592e28" strokeWidth="1.6" strokeLinejoin="round"/>
  <path d="M22.1 27.3c.9-3.1 4.3-5.3 8.7-5.4 5.8-.3 10.1 2.2 12.5 5.3l2.1 1.2c.7 1.1-.2 3-1.7 3.4-1.2 2.9-4.9 4.8-9.1 4.8-5.8 0-10.8-3.2-12.5-9.3Z" fill="#e6a16b" stroke="#592e28" strokeWidth="1.65" strokeLinejoin="round"/>
  <path d="M33.4 30.8c3.1-1.6 7.1-1.4 10.2.4-1.8 3.4-6.5 4.8-10.1 3.5-1.6-.7-1.8-2.8-.1-3.9Z" fill="#ffe0b6"/>
  <circle cx="37.4" cy="27.2" r="1.7" fill="#251922"/><circle cx="37.9" cy="26.6" r=".5" fill="white"/>
  <path d="M43.6 27.5c1.4-.4 2.8.3 2.3 1.3-.3.8-1.4 1.5-2.2 1Z" fill="#39242b"/>
  <path d="M21.1 26.6c-3.6-5.8-1.5-12.9 4-16.4 6.5-4.2 15.5-1.8 18.6 5.2 1.2 2.6 1.2 5.2.3 7.5l-12.9.5-3.6 6.1c-2.7.2-5.2-1.1-6.4-2.9Z" fill="#7e224d" stroke="#392038" strokeWidth="1.8" strokeLinejoin="round"/>
  <path d="M21.7 19.3c1.2-5.8 6.3-8.6 11.4-8.1" stroke="#ee9ac1" strokeWidth="1.65" strokeLinecap="round"/>
  <path d="M31.3 20.1c3.9-2.6 9.1-3.3 13.3-2l-.1 4.4-13.5 1.2Z" fill="#77d6ff" stroke="#244261" strokeWidth="1.35" strokeLinejoin="round"/>
  <circle cx="28.8" cy="24.1" r="1.35" fill="#addfff"/>
 </svg>;
}

export function PilotRidButton({onOpen,disabled,label='Vınvın sürüş asistanı',wide=false}:{
 onOpen:(target:HTMLButtonElement)=>void;disabled?:boolean;label?:string;wide?:boolean;
}){
 return <button type="button" aria-label={label} title="Vınvın · Sesli komut" aria-haspopup="dialog" disabled={disabled}
  className={'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#9acd83] bg-[#244a34] px-1.5 text-[#e7ffcd] hover:bg-[#315b3f] focus-visible:outline-2 disabled:opacity-45 '+(wide?'px-2.5 text-xs font-semibold':'')}
  onClick={e=>onOpen(e.currentTarget)}><VinvinSquirrel size={24}/>{wide&&<span>Vınvın · Sesli komut</span>}</button>;
}
