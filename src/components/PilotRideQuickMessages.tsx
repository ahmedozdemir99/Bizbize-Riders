import {Coffee,MapPin} from 'lucide-react';

const templates=[
 {label:'Mola',text:'Mola verdim.',Icon:Coffee},
 {label:'Buluşma noktasına vardım',text:'Buluşma noktasına vardım.',Icon:MapPin},
];

export function PilotRideQuickMessages({draft,disabled=false,onChoose}:{
  draft:string;disabled?:boolean;onChoose:(next:string)=>void;
}){
 return <section aria-label="Hazır sürüş mesajları" className="space-y-2 rounded-xl border border-[#36465e] bg-[#142039] p-2.5">
  <p className="text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. Seçenek metni hazırlar; kendiliğinden mesaj veya konum göndermez.</p>
  <div className="grid gap-1.5 sm:grid-cols-2">
   {templates.map(({label,text,Icon})=>{
    const next=draft.trim()?draft.trimEnd()+' '+text:text;
    return <button key={label} type="button" disabled={disabled||next.length>4000} onClick={()=>onChoose(next)}
      className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-[#566987] bg-[#233451] px-2.5 py-2 text-left text-sm font-semibold text-[#edf3ff] hover:bg-[#2d456a] focus-visible:outline-2 disabled:opacity-50">
      <Icon size={17} className="shrink-0 text-[#a5d4ff]" aria-hidden="true"/><span className="break-words">{label}</span>
    </button>;
   })}
  </div>
 </section>;
}
