import {PilotRidButton} from './RidFrog';
import {PilotTravelScript} from './PilotTravelScript';
import {RidersEngraving} from './RidersMotifs';
import {PilotRideJournal} from './PilotRideJournal';
import {readRideJournal,emptyJournal,journalKey,journalToday,type GpsRide,type RideJournal} from '../services/pilotRideJournal';
import {lazy,Suspense,useState,useEffect,useRef} from 'react';
import { Gauge } from 'lucide-react';
const Speedometer=lazy(()=>import('./SpeedometerWidget').then(mod=>({default:mod.SpeedometerWidget})));
const Weather=lazy(()=>import('./WeatherWidget').then(mod=>({default:mod.WeatherWidget})));
export function PilotRideTools({onDraft,compact=false,userId,onRid,ridDisabled}:{compact?:boolean;userId?:string;onDraft?:(text:string)=>void;onRid?:(target:HTMLButtonElement)=>void;ridDisabled?:boolean}){
  const [record,setRecord]=useState(()=>({userId,data:userId?readRideJournal(userId):emptyJournal}));
  const data=record.userId===userId?record.data:emptyJournal;
  const snapshot=useRef({userId,data});snapshot.current={userId,data};
  const [notice,setNotice]=useState('');
  useEffect(()=>{setRecord({userId,data:userId?readRideJournal(userId):emptyJournal});setNotice('');},[userId]);
  function update(next:RideJournal,message='Sürüş defteri güncellendi.'){
    if(!userId)return false;
    try{
      localStorage.setItem(journalKey(userId),JSON.stringify(next));
      snapshot.current={userId,data:next};setRecord({userId,data:next});setNotice(message);return true;
    }catch{
      setNotice('Kayıt cihazda saklanamadı. Depolama alanını kontrol et.');return false;
    }
  }
  function gpsRide({distanceMeters,durationSeconds}:GpsRide){
    const current=snapshot.current;
    if(!userId||current.userId!==userId||!Number.isFinite(distanceMeters)||distanceMeters<5)return;
    if(current.data.rides.length>=2000){setNotice('Sürüş defteri dolu. Yeni GPS ölçümü kaydedilmedi.');return;}
    update({...current.data,rides:[{id:crypto.randomUUID(),date:journalToday(),distanceKm:distanceMeters/1000,
      durationMinutes:Math.max(0,durationSeconds/60),route:'',note:'',source:'gps'},...current.data.rides]},'GPS sürüşü deftere kaydedildi.');
  }
  return <section className={compact?"riders-home-dials":"riders-bay riders-engraved-shell"} aria-label="Sürüş araçları">
    {!compact&&<RidersEngraving kind="dragon"/>}
    {!compact&&<div className="mb-3 flex items-center gap-2.5">
      <span className="riders-instrument-icon"><Gauge size={19} aria-hidden="true"/></span>
      <div className="min-w-0 flex-1"><p className="riders-bay-caption">SÜRÜŞ KOKPİTİ</p><h2 className="text-lg leading-tight">Sürüş araçları</h2></div>
      {onRid&&<PilotRidButton onOpen={onRid} disabled={ridDisabled}/>}
    </div>}
    <div className="riders-dial-grid">
      <Suspense fallback={<p className="riders-dial-card">Göstergeler açılıyor…</p>}>
        <Speedometer key={userId} cockpit onSendRideSummary={onDraft} onGpsRide={gpsRide}/>
        <Weather cockpit manualGps compact={compact}/>
      </Suspense>
    </div>
    {!compact&&<PilotTravelScript/>}
    {!compact&&userId&&<PilotRideJournal key={userId} data={data} update={update} notice={notice}/>}
  </section>;
}
