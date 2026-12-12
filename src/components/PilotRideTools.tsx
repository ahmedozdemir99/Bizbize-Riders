import { lazy, Suspense, useState } from 'react';
import { CloudSun, Gauge } from 'lucide-react';
const Speedometer=lazy(()=>import('./SpeedometerWidget').then(mod=>({default:mod.SpeedometerWidget})));
const Weather=lazy(()=>import('./WeatherWidget').then(mod=>({default:mod.WeatherWidget})));
export function PilotRideTools({onDraft}:{onDraft?:(text:string)=>void}){
  const [weather,setWeather]=useState(false);
  const [speed,setSpeed]=useState(false);
  return <section className="mb-3 rounded-2xl border border-[#263954] bg-[#101a2d] p-3" aria-label="Sürüş araçları">
    <h2 className="mb-2 text-base">Sürüş araçları</h2>
    <div className="grid grid-cols-2 gap-2">
      <button type="button" aria-expanded={speed} onClick={()=>setSpeed(!speed)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#3b5573] px-2 text-sm"><Gauge size={18}/>Hız ve mesafe</button>
      <button type="button" aria-expanded={weather} onClick={()=>setWeather(!weather)} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#3b5573] px-2 text-sm"><CloudSun size={18}/>Hava durumu</button>
    </div>
    {(speed||weather)&&<div className="mt-3 space-y-2"><Suspense fallback={<p role="status">Yükleniyor…</p>}>
      {speed&&<Speedometer onSendRideSummary={onDraft}/>}
      {weather&&<Weather manualGps/>}
    </Suspense></div>}
  </section>;
}
