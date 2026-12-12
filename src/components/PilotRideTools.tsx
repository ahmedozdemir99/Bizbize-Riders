import { lazy,Suspense } from 'react';
import { Gauge } from 'lucide-react';
import {PilotRouteWeather} from './PilotRouteWeather';
const Speedometer=lazy(()=>import('./SpeedometerWidget').then(mod=>({default:mod.SpeedometerWidget})));
const Weather=lazy(()=>import('./WeatherWidget').then(mod=>({default:mod.WeatherWidget})));
export function PilotRideTools({onDraft}:{onDraft?:(text:string)=>void}){
  return <section className="riders-bay" aria-label="Sürüş araçları">
    <div className="mb-3 flex items-center gap-2.5">
      <span className="riders-instrument-icon"><Gauge size={19} aria-hidden="true"/></span>
      <div><p className="riders-bay-caption">SÜRÜŞ KOKPİTİ</p><h2 className="text-lg leading-tight">Sürüş araçları</h2></div>
    </div>
    <div className="riders-dial-grid">
      <Suspense fallback={<p className="riders-dial-card">Göstergeler açılıyor…</p>}>
        <Speedometer cockpit onSendRideSummary={onDraft}/>
        <Weather cockpit manualGps/>
      </Suspense>
    </div>
    <div className="mt-2"><PilotRouteWeather/></div>
  </section>;
}
