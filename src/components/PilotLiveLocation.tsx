import {DEFAULT_LIVE_LOCATION_MINUTES,LIVE_LOCATION_OPTIONS,type LiveLocationMinutes} from '../../shared/liveLocationDurations';
import {useEffect,useImperativeHandle,useRef,useState,type Ref} from 'react';
import {ExternalLink,MapPin,Radio,Square} from 'lucide-react';
import {PilotLocationMapPreview} from './PilotLocationMapPreview';

export const LIVE_LOCATION_SECONDS = DEFAULT_LIVE_LOCATION_MINUTES * 60;
const updateEveryMs=12000;
export type LivePoint={latitude:number;longitude:number;accuracy:number|null};
export type LiveGrant={id:string;expiresAt:string};
export type PilotLiveLocationHandle={openConsent:()=>void};
type Props={
  ref?:Ref<PilotLiveLocationHandle>;compact?:boolean;onActiveChange?:(active:boolean)=>void;
  /** Server time and participant access are authoritative. */
  onStart:(point:LivePoint,minutes:LiveLocationMinutes)=>Promise<LiveGrant>;
  onUpdate:(id:string,point:LivePoint)=>Promise<void>;
  onStop:(id:string)=>Promise<void>;
  disabled?:boolean;
};
type Run={
  id:string|null;watch:number|null;latest:LivePoint|null;inFlight:boolean;
  lastAttempt:number;expiresAt:number;localLimit:number;minutes:LiveLocationMinutes;updateTimer:number|undefined;
};
type State='idle'|'consent'|'locating'|'sharing'|'paused'|'stopping';

export function googleMapsLocation(latitude:number,longitude:number) {
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
  const url=new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api','1');url.searchParams.set('query',latitude+','+longitude);
  return url.href;
}
export function PilotGoogleMapsLink({latitude,longitude}:{latitude:number;longitude:number}) {
  const url=googleMapsLocation(latitude,longitude);
  return url?<a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#566987] px-3 py-2 text-sm font-semibold text-[#ffd5e3]">
    <ExternalLink size={15} aria-hidden="true"/>Google Maps’te aç
  </a>:null;
}

function sample(position:GeolocationPosition):LivePoint|null {
  const {latitude,longitude,accuracy}=position.coords;
  if(!googleMapsLocation(latitude,longitude))return null;
  return {latitude:Number(latitude.toFixed(6)),longitude:Number(longitude.toFixed(6)),
    accuracy:Number.isFinite(accuracy)&&accuracy>=0?Math.min(100000,Math.round(accuracy)):null};
}

const control='inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#566987] px-3 py-2 text-sm disabled:opacity-50';
const confirmControl='inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#a52e57] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function PilotLiveLocation({ref,compact=false,onActiveChange,onStart,onUpdate,onStop,disabled=false}:Props) {
  const [state,setState]=useState<State>('idle');
  const [point,setPoint]=useState<LivePoint|null>(null);
  const [notice,setNotice]=useState('');
  const [remaining,setRemaining]=useState(LIVE_LOCATION_SECONDS);
  const [minutes,setMinutes]=useState<LiveLocationMinutes>(DEFAULT_LIVE_LOCATION_MINUTES);
  const durationLabel=LIVE_LOCATION_OPTIONS.find(option=>option.minutes===minutes)?.label;
  const [available,setAvailable]=useState(false);
  const mounted=useRef(false);
  const current=useRef<Run|null>(null);
  const callbacks=useRef({onStart,onUpdate,onStop});
  useEffect(()=>{callbacks.current={onStart,onUpdate,onStop};},[onStart,onUpdate,onStop]);

  function clearWatch(run:Run) {
    if(run.watch!==null){navigator.geolocation.clearWatch(run.watch);run.watch=null;}
    window.clearTimeout(run.updateTimer);run.updateTimer=undefined;
    run.latest=null;
  }

  async function end(run:Run,message:string,report=true) {
    if(current.current!==run)return;
    current.current=null;clearWatch(run);
    if(report&&mounted.current){setPoint(null);setNotice(message);setState(run.id?'stopping':'idle');}
    if(!run.id)return;
    try{await callbacks.current.onStop(run.id);}
    catch{
      if(report&&mounted.current)setNotice('Telefondaki konum takibi durdu. Sunucuya ulaşılamadı; son paylaşımın süresi dolacak.');
    }
    finally{if(report&&mounted.current)setState('idle');}
  }

  function queueSend(run:Run) {
    if(current.current!==run||document.visibilityState==='hidden'||!run.latest||run.inFlight)return;
    if(Date.now()>=run.expiresAt){void end(run,'Canlı konum süresi doldu.');return;}
    const due=run.lastAttempt+updateEveryMs-Date.now();
    if(due>0){
      if(run.updateTimer===undefined)run.updateTimer=window.setTimeout(()=>{
        run.updateTimer=undefined;queueSend(run);
      },due);
      return;
    }
    const newest=run.latest;run.latest=null;run.inFlight=true;run.lastAttempt=Date.now();
    const stopStale=callbacks.current.onStop;
    void (async()=>{
      try{
        if(!run.id){
          const grant=await callbacks.current.onStart(newest,run.minutes);
          if(current.current!==run){if(grant.id)await stopStale(grant.id).catch(()=>{});return;}
          if(!grant?.id)throw Error('missing live grant');
          run.id=grant.id;
          const expiry=Date.parse(grant.expiresAt);
          if(!Number.isFinite(expiry)||expiry<=Date.now()) {
            await end(run,'Canlı konum başlatılamadı.');return;
          }
          run.expiresAt=Math.min(run.localLimit,expiry);
        }else{
          await callbacks.current.onUpdate(run.id,newest);
        }
        if(current.current!==run||!mounted.current)return;
        if(document.visibilityState!=='hidden'){setPoint(newest);setNotice('');setState('sharing');}
      }catch{
        if(current.current!==run||!mounted.current)return;
        if(!run.id){await end(run,'Konum paylaşılamadı. Bağlantını kontrol edip tekrar dene.');return;}
        if(!run.latest && document.visibilityState!=='hidden')run.latest=newest;
        setNotice('Konum güncellenemedi. Bağlantı gelince yeniden denenir.');
      }finally{
        run.inFlight=false;
        if(current.current===run)queueSend(run);
      }
    })();
  }

  function watch(run:Run) {
    if(current.current!==run||run.watch!==null||document.visibilityState==='hidden')return;
    run.watch=navigator.geolocation.watchPosition(position=>{
      if(current.current!==run||document.visibilityState==='hidden')return;
      const newest=sample(position);
      if(!newest)return;
      run.latest=newest;queueSend(run);
    },error=>{
      if(current.current!==run)return;
      if(error.code===1){void end(run,'Konum izni verilmedi ya da kapatıldı.');return;}
      if(!run.id){
        void end(run,'Konum bulunamadı. GPS’i kontrol edip tekrar dene.');
      }else if(mounted.current){
        setNotice('Telefon şu an konum bulamıyor. Son konum gösterilmeye devam eder.');
      }
    },{enableHighAccuracy:true,maximumAge:5000,timeout:15000});
  }

  useEffect(()=>{
    mounted.current=true;
    setAvailable(window.isSecureContext&&!!navigator.geolocation);
    const changeVisibility=()=>{
      const run=current.current;
      if(!run)return;
      if(Date.now()>=run.expiresAt){void end(run,'Canlı konum süresi doldu.');return;}
      if(document.visibilityState==='hidden'){clearWatch(run);setState('paused');}
      else {setState(run.id?'sharing':'locating');watch(run);}
    };
    const timer=window.setInterval(()=>{
      const run=current.current;
      if(!run)return;
      const left=Math.max(0,Math.ceil((run.expiresAt-Date.now())/1000));
      if(!left){void end(run,'Canlı konum süresi doldu.');return;}
      setRemaining(left);
    },1000);
    document.addEventListener('visibilitychange',changeVisibility);
    return ()=>{
      mounted.current=false;
      window.clearInterval(timer);document.removeEventListener('visibilitychange',changeVisibility);
      if(current.current)void end(current.current,'',false);
    };
  },[]);
  const controlsActive=state!=='idle';
  useEffect(()=>{onActiveChange?.(controlsActive);},[controlsActive,onActiveChange]);
  useEffect(()=>{
    if(!compact||state!=='idle'||!notice)return;
    const timer=window.setTimeout(()=>setNotice(''),7000);
    return ()=>window.clearTimeout(timer);
  },[compact,state,notice]);
  useImperativeHandle(ref,()=>({
    openConsent(){
      if(disabled||state!=='idle')return;
      if(!available){setNotice('Canlı konum bu tarayıcıda kullanılamıyor.');return;}
      setNotice('');setState('consent');
    },
  }));

  function start() {
    if(!available||disabled||state!=='consent'||current.current)return;
    setNotice('');setPoint(null);setRemaining(minutes*60);setState('locating');
    const limit=Date.now()+minutes*60_000;
    const run:Run={id:null,watch:null,latest:null,inFlight:false,lastAttempt:0,expiresAt:limit,localLimit:limit,minutes,updateTimer:undefined};
    current.current=run;
    try{watch(run);}catch{void end(run,'Bu cihazda konum izni alınamadı.');}
  }

  if(compact&&state==='idle'&&!notice)return null;
  return <section aria-label="Canlı konum" className="shrink-0 space-y-2 rounded-xl border border-[#303c53] bg-[#101827] p-3 text-zinc-100">
    {!compact&&state==='idle'&&<button type="button" disabled={disabled||!available} className={control}
      onClick={()=>{setNotice('');setState('consent');}}><MapPin size={17} aria-hidden="true"/>Canlı konum paylaş</button>}
    {!compact&&state==='idle'&&!available&&<p className="text-xs text-[#c5d2e6]">Canlı konum bu tarayıcıda kullanılamıyor.</p>}
    {state==='consent'&&<>
      <p className="text-sm">Konumun yalnızca bu sohbette ve uygulama açıkken güncellenir. İstediğin an durdurabilirsin.</p>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-xs font-semibold text-[#c5d2e6]">Paylaşım süresi</legend>
        {LIVE_LOCATION_OPTIONS.map(option=><label key={option.minutes} className={control+' cursor-pointer has-[:checked]:border-[#de729d] has-[:checked]:bg-[#332441]'}>
          <input type="radio" className="accent-[#ee77a5]" name="riders-live-duration" checked={minutes===option.minutes} onChange={()=>setMinutes(option.minutes)}/>{option.label}
        </label>)}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} onClick={start} className={confirmControl}>{durationLabel} paylaş</button>
        <button type="button" onClick={()=>setState('idle')} className={control}>Vazgeç</button>
      </div>
    </>}
    {['locating','sharing','paused'].includes(state)&&<>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold">
          <Radio size={17} aria-hidden="true"/>{state==='locating'?'Konum bulunuyor…':state==='paused'?'Takip duraklatıldı':'Canlı konum paylaşılıyor'}
        </span>
        <button type="button" onClick={()=>{if(current.current)void end(current.current,'Canlı konum paylaşımı durdu.');}}
          className={control}><Square size={15} aria-hidden="true"/>Paylaşımı durdur</button>
      </div>
      {state!=='locating'&&<p className="text-xs text-[#c5d2e6]">Kalan süre: {Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')}</p>}
      {point&&<PilotLocationMapPreview location={point} mode="live" compact/>}
    </>}
    {state==='stopping'&&<p role="status" className="text-sm">Paylaşım durduruluyor…</p>}
    {notice&&<p role="status" className="text-xs text-[#c5d2e6]">{notice}</p>}
  </section>;
}
