import { lazy,Suspense } from 'react';
import { Gauge } from 'lucide-react';
const Speedometer=lazy(()=>import('./SpeedometerWidget').then(mod=>({default:mod.SpeedometerWidget})));
const Weather=lazy(()=>import('./WeatherWidget').then(mod=>({default:mod.WeatherWidget})));
export function PilotRideTools({onDraft,compact=false}:{compact?:boolean;onDraft?:(text:string)=>void}){
  return <section className={compact?"riders-home-dials":"riders-bay"} aria-label="Sürüş araçları">
    {!compact&&<div className="mb-3 flex items-center gap-2.5">
      <span className="riders-instrument-icon"><Gauge size={19} aria-hidden="true"/></span>
      <div><p className="riders-bay-caption">SÜRÜŞ KOKPİTİ</p><h2 className="text-lg leading-tight">Sürüş araçları</h2></div>
    </div>}
    <div className="riders-dial-grid">
      <Suspense fallback={<p className="riders-dial-card">Göstergeler açılıyor…</p>}>
        <Speedometer cockpit onSendRideSummary={onDraft}/>
        <Weather cockpit manualGps compact={compact}/>
      </Suspense>
    </div>
  </section>;
}
