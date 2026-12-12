import {AlertTriangle,Check,Clock3,Coffee,CloudRain,Flag,Fuel,MapPin,Route,Users} from 'lucide-react';

const templates=[
 {label:'Mola',text:'☕ Mola verdim.',Icon:Coffee},
 {label:'Buluşma noktasına vardım',text:'📍 Buluşma noktasına vardım.',Icon:MapPin},
 {label:'Yola çıktım',text:'🏍️ Yola çıktım.',Icon:Flag},
 {label:'Biraz gecikeceğim',text:'⏳ Biraz gecikeceğim.',Icon:Clock3},
 {label:'Güzergâhı paylaşır mısın?',text:'🗺️ Güzergâhı paylaşır mısın?',Icon:Route},
 {label:'Sizi bekliyorum',text:'📍 Buluşma noktasında sizi bekliyorum.',Icon:Users},
 {label:'Yakıt molası',text:'⛽ Yakıt için duracağım.',Icon:Fuel},
 {label:'Varış noktasına ulaştım',text:'🏁 Varış noktasına ulaştım.',Icon:Check},
 {label:'Rota değişti',text:'🔄 Rota değişti, yeni güzergâhı konuşalım.',Icon:Route},
 {label:'Toplanalım',text:'👥 Güvenli bir yerde durup tekrar toplanalım.',Icon:Users},
 {label:'Dikkat, yol kaygan',text:'⚠️ Dikkat, yol kaygan olabilir.',Icon:CloudRain},
 {label:'Yolda tehlike var',text:'⚠️ Yolda tehlike var. Lütfen dikkatli olun.',Icon:AlertTriangle},
];

export function PilotRideQuickMessages({draft,disabled=false,onChoose}:{
  draft:string;disabled?:boolean;onChoose:(next:string)=>void;
}){
 return <section aria-label="Hazır sürüş mesajları" className="space-y-2 rounded-xl border border-[#36465e] bg-[#142039] p-2.5">
  <p className="text-xs leading-relaxed text-[#c5d2e6]">Yalnızca güvenle durduğunda kullan. Seçenek metni hazırlar; kendiliğinden mesaj veya konum göndermez.</p>
  <div className="grid grid-cols-2 gap-1.5">
   {templates.map(({label,text,Icon})=>{
    const next=draft.trim()?draft.trimEnd()+' '+text:text;
    return <button key={label} type="button" disabled={disabled||next.length>4000} onClick={()=>onChoose(next)}
      className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-[#566987] bg-[#233451] px-2 py-2 text-left text-xs font-semibold text-[#edf3ff] hover:bg-[#2d456a] focus-visible:outline-2 disabled:opacity-50">
      <Icon size={17} className="shrink-0 text-[#a5d4ff]" aria-hidden="true"/><span className="break-words">{label}</span>
    </button>;
   })}
  </div>
 </section>;
}
