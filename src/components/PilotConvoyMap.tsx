import {openNativePilotMap} from './PilotLocationMapPreview';
import {isRidersAndroid} from '../services/androidPush';
import {mapForPilotLocation} from '../services/pilotLocation';
import {useCallback,useEffect,useId,useMemo,useRef,useState,type FormEvent} from 'react';
import {Compass,Crosshair,MapPin,Minus,Plus,Radio,Telescope,X} from 'lucide-react';
import {api,PilotError,type Session} from '../services/pilot';
import {convoyViewport,districtOutline,loadConvoyDistricts,MAP_HEIGHT,MAP_WIDTH,metersBetween,visibleDistricts,type ConvoyPoint,type MapDistrict} from '../services/convoyMapGeometry';

type Point=ConvoyPoint&{userId:string;name:string;plate:string|null;accuracy:number|null;capturedAt:string;expiresAt:string};
type Share={id:string;plate:string|null;expiresAt:string};
type Snapshot={locations:Point[];share:Share|null};
type Proportions={id:string;x:number;y:number};
const STOP_TTL=120_000, POLL_MS=12_000, MIN_PATCH_MS=15_000, KEEPALIVE_MS=40_000;
const durations=[15,60,480] as const;
type Duration=(typeof durations)[number];
const accent=['#91d7ff','#f7a6c8','#b9eca5','#ffc78f','#dfc1ff'];
const clock=new Intl.DateTimeFormat('tr-TR',{hour:'2-digit',minute:'2-digit'});
const control='inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[#526b89] bg-[#253955] px-3 py-2 text-sm font-semibold text-white hover:bg-[#334d70] focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50';

export function normalizeConvoyPlate(value:string){
 const normalized=value.trim().toUpperCase().replace(/\s+/g,'');
 if(!normalized)return '';
 const match=normalized.match(/^(0[1-9]|[1-7]\d|8[01])([A-Z]{1,3})(\d{2,4})$/);
 return match?match.slice(1).join(' '):null;
}
const time=(s:string)=>Date.parse(s);
const fresh=(p:Point,now:number)=>{
 const at=time(p.capturedAt);
 return Number.isFinite(at)&&at<=now+10000&&now-at<STOP_TTL&&time(p.expiresAt)>now
  &&Number.isFinite(p.latitude)&&Math.abs(p.latitude)<=90&&Number.isFinite(p.longitude)&&Math.abs(p.longitude)<=180;
};
const age=(p:Point,now:number)=>{
 const seconds=Math.max(0,Math.floor((now-time(p.capturedAt))/1000));
 return seconds<12?'Şimdi':seconds<60?seconds+' sn önce':Math.floor(seconds/60)+' dk önce';
};
const locationError=(error:unknown)=>{
 if(error instanceof PilotError){
  if(error.status===401)return 'Oturum doğrulanamadı.';
  if(error.status===403||error.status===404)return 'Bu kortejin haritasına artık erişemiyorsun.';
  if(error.status===429)return 'Çok sık istek gönderildi. Biraz bekleyip tekrar dene.';
  if(error.code==='group_location_stale')return 'Paylaşım oturumu değişti. Haritayı yenileyip tekrar dene.';
  if(error.status===400)return 'Paylaşım bilgileri doğrulanamadı. Plakayı ve süreyi kontrol et.';
 }
 if(error&&typeof error==='object'&&'code' in error){
  if(error.code===1)return 'Konum izni verilmedi. Telefon ayarlarından izin verebilirsin.';
  if(error.code===2||error.code===3)return 'GPS konumu alınamadı. Güvenli bir yerde tekrar dene.';
 }
 return 'Harita sunucusuna ulaşılamadı. Bağlantıyı kontrol et.';
};
const patchFrom=(position:GeolocationPosition,shareId:string)=>{
 const {latitude,longitude,accuracy}=position.coords;
 const capturedAt=Math.floor(position.timestamp);
 if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180
   ||!Number.isFinite(capturedAt)||Date.now()-capturedAt>60000)return null;
 return {shareId,latitude,longitude,accuracy:Number.isFinite(accuracy)&&accuracy>=0&&accuracy<=5000?accuracy:null,capturedAt};
};
function mergeTrails(previous:Record<string,ConvoyPoint[]>,locations:Point[],now:number){
 const next:Record<string,ConvoyPoint[]>={};
 for(const p of locations.filter(v=>fresh(v,now)).slice(0,80)){
  const prior=previous[p.userId]??[];
  const last=prior.at(-1);
  const point={latitude:p.latitude,longitude:p.longitude};
  const delta=last?metersBetween(last,point):0;
  const tolerance=Math.max(22,(p.accuracy??0)*1.15);
  next[p.userId]=!last||delta>35000?[point]:delta>=tolerance?[...prior.slice(-7),point]:prior;
 }
 return next;
}

export function PilotConvoyMap({session,groupId,groupName,onClose}:{session:Session;groupId:string;groupName:string;onClose:()=>void}){
 const id=useId(),dialog=useRef<HTMLDialogElement>(null);
 const path='/ride-groups/'+encodeURIComponent(groupId)+'/live-map';
 const [snapshot,setSnapshot]=useState<Snapshot>({locations:[],share:null});
 const [districts,setDistricts]=useState<MapDistrict[]>([]);
 const [districtError,setDistrictError]=useState(false);
 const [readError,setReadError]=useState('');
 const [actionError,setActionError]=useState('');
 const [loaded,setLoaded]=useState(false);
 const [busy,setBusy]=useState<'start'|'stop'|null>(null);
 const [following,setFollowing]=useState(false);
 const [duration,setDuration]=useState<Duration>(15);
 const [plate,setPlate]=useState('');
 const [zoom,setZoom]=useState(1),[selected,setSelected]=useState<string|null>(null);
 const [now,setNow]=useState(Date.now);
 const [trails,setTrails]=useState<Record<string,ConvoyPoint[]>>({});
 const mounted=useRef(false),watch=useRef<number|null>(null),shareRef=useRef<Share|null>(null);
 const tracking=useRef<string|null>(null),mutation=useRef(0),pullVersion=useRef(0),pending=useRef(false);
 const pushed=useRef<{id:string;point:ConvoyPoint;at:number;captured:number}|null>(null);
 const clearTracking=useCallback(()=>{
  if(watch.current!==null)navigator.geolocation?.clearWatch(watch.current);
  watch.current=null;tracking.current=null;
  if(mounted.current)setFollowing(false);
 },[]);
 const apply=useCallback((next:Snapshot)=>{
  if(!mounted.current)return;
  const current=next.share&&time(next.share.expiresAt)>Date.now()?next.share:null;
  shareRef.current=current;
  if(tracking.current&&tracking.current!==current?.id)clearTracking();
  setSnapshot({locations:next.locations,share:current});
  setTrails(old=>mergeTrails(old,next.locations,Date.now()));
  setReadError('');setLoaded(true);
 },[clearTracking]);
 const pull=useCallback(async(signal?:AbortSignal)=>{
  const generation=mutation.current,seq=++pullVersion.current;
  try{
   const next=await api<Snapshot>(path,session,'GET',undefined,signal);
   if(signal?.aborted||generation!==mutation.current||seq!==pullVersion.current)return;
   if(!Array.isArray(next.locations))throw new Error('location_list_invalid');
   apply(next);
  }catch(error){
   if(!mounted.current||signal?.aborted||generation!==mutation.current||seq!==pullVersion.current)return;
   setLoaded(true);setReadError(locationError(error));
   if(error instanceof PilotError&&[401,403,404].includes(error.status)){
    apply({locations:[],share:null});setReadError(locationError(error));
   }
  }
 },[apply,path,session]);
 useEffect(()=>{
  mounted.current=true;dialog.current?.showModal();
  const timer=window.setInterval(()=>setNow(Date.now()),1000);
  let request:AbortController|undefined,reading=false;
  const refresh=()=>{
   if(reading||document.hidden)return;
   request=new AbortController();reading=true;
   void pull(request.signal).finally(()=>{reading=false;});
  };
  const poll=window.setInterval(refresh,POLL_MS);
  document.addEventListener('visibilitychange',refresh);
  refresh();
  void loadConvoyDistricts().then(data=>{if(mounted.current)setDistricts(data);}).catch(()=>{if(mounted.current)setDistrictError(true);});
  return()=>{
   mounted.current=false;mutation.current++;request?.abort();clearTracking();
   window.clearInterval(timer);window.clearInterval(poll);document.removeEventListener('visibilitychange',refresh);
  };
 },[clearTracking,pull]);
 useEffect(()=>{if(shareRef.current&&time(shareRef.current.expiresAt)<=now){
  shareRef.current=null;clearTracking();setSnapshot(p=>({...p,share:null}));
 }},[now,clearTracking]);
 async function publish(position:GeolocationPosition,current:Share,first=false){
  if(!mounted.current||document.hidden||tracking.current!==current.id||time(current.expiresAt)<=Date.now()||pending.current)return;
  const next=patchFrom(position,current.id);
  if(!next)return;
  const prior=pushed.current?.id===current.id?pushed.current:null, at=Date.now();
  if(!first&&prior&&(next.capturedAt<=prior.captured||at-prior.at<MIN_PATCH_MS||
   (at-prior.at<KEEPALIVE_MS&&metersBetween(prior.point,next)<Math.max(20,(next.accuracy??0)*.7))))return;
  pending.current=true;
  const generation=mutation.current;
  try{
   await api<{ok:true}>(path,session,'PATCH',next);
   if(!mounted.current||generation!==mutation.current||tracking.current!==current.id)return;
   pushed.current={id:current.id,point:next,at,captured:next.capturedAt};setActionError('');
   if(first)void pull();
  }catch(error){
   if(!mounted.current||generation!==mutation.current||tracking.current!==current.id)return;
   if(first||(error instanceof PilotError&&[401,403,404,409].includes(error.status))){
    clearTracking();void pull();
   }
   setActionError(locationError(error));
  }finally{pending.current=false;}
 }
 function watchPositions(current:Share,first:GeolocationPosition){
  clearTracking();tracking.current=current.id;setFollowing(true);
  void publish(first,current,true);
  try{
   watch.current=navigator.geolocation.watchPosition(position=>{void publish(position,current);},error=>{
    if(!mounted.current||tracking.current!==current.id)return;
    if(error.code===1)clearTracking();
    setActionError(locationError(error));
   },{enableHighAccuracy:true,timeout:18000,maximumAge:5000});
  }catch(error){clearTracking();setActionError(locationError(error));}
 }
 async function start(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(busy)return;
  if(!navigator.geolocation){setActionError('Bu cihaz konum paylaşımını desteklemiyor.');return;}
  const normalized=normalizeConvoyPlate(plate);
  if(normalized===null&&!shareRef.current){setActionError('Plaka isteğe bağlı. 61 ABC 123 biçimini kullan ya da boş bırak.');return;}
  const generation=++mutation.current;
  setBusy('start');setActionError('');
  try{
   const position=await new Promise<GeolocationPosition>((ok,fail)=>navigator.geolocation.getCurrentPosition(ok,fail,
    {enableHighAccuracy:true,timeout:14000,maximumAge:3000}));
   if(!mounted.current||generation!==mutation.current)return;
   let current=shareRef.current;
   if(!current||time(current.expiresAt)<=Date.now()){
    const result=await api<{share:Share}>(path,session,'POST',{durationMinutes:duration,...normalized?{plate:normalized}:{}});
    if(!mounted.current||generation!==mutation.current)return;
    current=result.share;shareRef.current=current;
    setSnapshot(old=>({...old,share:current}));
   }
   watchPositions(current,position);
  }catch(error){if(mounted.current&&generation===mutation.current)setActionError(locationError(error));}
  finally{if(mounted.current&&generation===mutation.current)setBusy(null);}
 }
 async function stop(){
  if(busy)return;
  const generation=++mutation.current;clearTracking();setActionError('');setBusy('stop');
  try{
   await api<{ok:true}>(path,session,'DELETE');
   if(!mounted.current||generation!==mutation.current)return;
   shareRef.current=null;
   setSnapshot(p=>({share:null,locations:p.locations.filter(x=>x.userId!==session.user.id)}));
   setTrails(old=>{const next={...old};delete next[session.user.id];return next;});
  }catch(error){
   if(mounted.current&&generation===mutation.current)setActionError('GPS güncellemesi durdu ancak sunucudaki paylaşım kapatılamadı. Tekrar dene.');
  }finally{if(mounted.current&&generation===mutation.current)setBusy(null);}
 }
 const visible=snapshot.locations.filter(p=>fresh(p,now)).sort((a,b)=>a.name.localeCompare(b.name,'tr-TR'));
 const selectedPoint=visible.find(p=>p.userId===selected);
 const view=useMemo(()=>convoyViewport(visible,zoom,selectedPoint),
  // Preserve geometry until the active coordinate set or zoom changes, not each recency tick.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [zoom,selectedPoint?.userId,visible.map(p=>p.userId+':'+p.latitude+':'+p.longitude).join('|')]);
 const backdrop=useMemo(()=>visibleDistricts(districts,view).map(d=>{
  const [x,y]=view.project(...d.center);
  return {...d,path:districtOutline(d,view),x,y};
 }),[districts,view]);
 const km=[1000,500,200,100,50,20,10,5,2,1,.5,.2,.1].find(n=>n<view.scaleKm*.26)??.05;
 const activeShare=snapshot.share&&time(snapshot.share.expiresAt)>now?snapshot.share:null;
 const markers:Proportions[]=visible.map(p=>{const [x,y]=view.project(p.longitude,p.latitude);return{id:p.userId,x,y};});
 const focus=(p:Point)=>{setSelected(p.userId);setZoom(1);};
 return <dialog ref={dialog} aria-labelledby={id} className="fixed inset-0 m-auto max-h-[92dvh] w-[min(96vw,42rem)] max-w-none overflow-auto rounded-2xl border border-[#6e6b9c] bg-[#121b2e] p-0 text-[#edf4ff] shadow-2xl backdrop:bg-black/65"
  onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}}>
   <div className="sticky top-0 z-20 flex items-start justify-between gap-3 border-b border-[#40516e] bg-[#1a2841] p-3">
    <div className="min-w-0"><h2 id={id} className="text-lg font-bold sm:text-xl">Canlı Kortej Haritası</h2><p className="truncate text-xs text-[#c7d8ee]">{groupName}</p></div>
    <button type="button" className={control} onClick={onClose} aria-label="Kortej haritasını kapat"><X size={20} aria-hidden="true"/></button>
   </div>
   <div className="space-y-3 p-3">
    <p className="rounded-xl border border-[#526688] bg-[#20324f] px-3 py-2 text-sm"><span className="font-semibold text-[#d4e5ff]">Güvenle durduğunda kullan.</span> Harita yalnızca bu korteje konumunu açan sürücüleri gösterir. Ekran kilitliyken canlı güncellemeler duraklayabilir.</p>
    <div className="relative overflow-hidden rounded-xl border border-[#526688] bg-[#10263c]">
     <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="block h-auto w-full" role="img" aria-label="Kortej sürücülerinin harita konumları">
      <defs><pattern id={id+'grid'} width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#2e5370" strokeWidth=".6"/></pattern></defs>
      <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill={`url(#${id}grid)`}/>
      {backdrop.map(d=><path key={d.id} d={d.path} fill="#223c47" fillRule="evenodd" stroke="#597880" strokeWidth={.65}/>)}
      {view.scaleKm<150&&backdrop.filter(d=>d.x>12&&d.x<MAP_WIDTH-12&&d.y>12&&d.y<MAP_HEIGHT-12).slice(0,25).map(d=><text key={d.id} x={d.x} y={d.y} textAnchor="middle" fill="#a9c2c8" fontSize="8">{d.name}</text>)}
      {visible.map((p,i)=>{
       const path=trails[p.userId]?.map(q=>view.project(q.longitude,q.latitude).map(v=>v.toFixed(1)).join(',')).join(' ');
       return path?<polyline key={p.userId} points={path} fill="none" stroke={accent[i%accent.length]} strokeWidth="1.7" strokeDasharray="3 3" opacity=".85"/>:null;
      })}
      {[...markers].sort((a,b)=>Number(a.id===selected)-Number(b.id===selected)).map(m=>{
       const i=visible.findIndex(p=>p.userId===m.id),p=visible[i];
       const inside=m.x>=0&&m.x<=MAP_WIDTH&&m.y>=0&&m.y<=MAP_HEIGHT;
       if(!inside)return null;
       const color=accent[i%accent.length],recent=now-time(p.capturedAt)<45000;
       return <g key={p.userId} transform={`translate(${m.x} ${m.y})`} aria-label={p.name}>
        <title>{p.name}{p.plate?' · '+p.plate:''}</title>
        <circle r={p.userId===selected?10:7} fill={recent?color:'#445365'} stroke={color} strokeWidth={p.userId===selected?3:1.7}/>
        <circle r="2.1" fill="#18213a"/>
        <text x="0" y="-13" textAnchor="middle" fill="#f1f7ff" stroke="#15263b" strokeWidth="3" paintOrder="stroke" fontSize="10" fontWeight="700">{p.name.slice(0,28)}</text>
        {p.plate&&<text x="0" y="17" textAnchor="middle" fill="#f1f7ff" stroke="#15263b" strokeWidth="3" paintOrder="stroke" fontSize="8">{p.plate}</text>}
       </g>;
      })}
      <g aria-hidden="true" transform="translate(12 266)"><rect x="-4" y="-15" rx="5" width={km/view.scaleKm*MAP_WIDTH+8} height="24" fill="#0e1d30" opacity=".9"/><line x1="0" x2={km/view.scaleKm*MAP_WIDTH} y1="5" y2="5" stroke="#d3eaff" strokeWidth="1.4"/><text x="0" y="0" fill="#d3eaff" fontSize="9">{km<1?km*1000+' m':km+' km'}</text></g>
     </svg>
     {!visible.length&&<div className="pointer-events-none absolute inset-0 grid place-items-center p-12"><p className="rounded-xl bg-[#112036]/95 px-4 py-3 text-center text-sm font-medium">{loaded?'Şu an canlı konum paylaşan sürücü yok.':'Konumlar yükleniyor…'}</p></div>}
     <div className="absolute right-2 top-2 flex flex-col gap-1">
      <button type="button" className={control} aria-label="Haritayı yakınlaştır" disabled={zoom>=8} onClick={()=>setZoom(z=>Math.min(8,z*1.5))}><Plus size={19} aria-hidden="true"/></button>
      <button type="button" className={control} aria-label="Haritayı uzaklaştır" disabled={zoom<=.67} onClick={()=>setZoom(z=>Math.max(.67,z/1.5))}><Minus size={19} aria-hidden="true"/></button>
      <button type="button" className={control} aria-label="Tüm sürücüleri göster" onClick={()=>{setSelected(null);setZoom(1);}}><Crosshair size={18} aria-hidden="true"/></button>
     </div>
     <span className="pointer-events-none absolute left-2 top-2 grid h-9 w-9 place-items-center rounded-lg bg-[#13243b] text-[#c4dff7]" aria-label="Kuzey yukarıda"><Compass size={19} aria-hidden="true"/></span>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#b6c9e1]"><span>{districtError?'İlçe altlığı yüklenemedi; GPS işaretleri kullanılabilir.':'İlçe sınırları yaklaşık · Navigasyon amaçlı değildir'}</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">© OpenStreetMap katkıda bulunanlar</a></div>
    {readError&&<p role="status" className="rounded-lg bg-[#482537] p-2 text-sm text-[#ffe0e7]">{readError}</p>}
    {!!visible.length&&<div className="space-y-1.5">
      <h3 className="text-sm font-semibold">{visible.length} sürücü · Konum işaretleri</h3>
      <ul className="grid gap-1.5 sm:grid-cols-2">
       {visible.map(p=><li key={p.userId}><button type="button" className="flex min-h-12 w-full items-start gap-2 rounded-xl border border-[#425571] bg-[#1a2a45] px-2.5 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-white" aria-pressed={selected===p.userId} onClick={()=>focus(p)}>
        <MapPin className="mt-0.5 shrink-0 text-[#a2d8ff]" size={16} aria-hidden="true"/>
        <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{p.name}{p.userId===session.user.id?' (sen)':''}</span><span className="text-xs text-[#bcd0e9]">{p.plate&&<span className="mr-1 rounded bg-[#304968] px-1.5 py-0.5 font-mono">{p.plate}</span>}{age(p,now)}{p.accuracy!==null&&p.accuracy>0&&' · ±'+Math.round(p.accuracy)+' m'}</span></span>
        {now-time(p.capturedAt)>=45000&&<span className="shrink-0 rounded bg-[#574029] px-1.5 py-0.5 text-[11px] text-[#ffe4b9]">Son konum</span>}
       </button></li>)}
      </ul>
      {selectedPoint&&<a className={control} onClick={event=>openNativePilotMap(event,selectedPoint)} href={mapForPilotLocation(selectedPoint)} target={isRidersAndroid()?undefined:'_blank'}
        rel="noopener noreferrer" referrerPolicy="no-referrer">Seçili konumu Google Maps’te aç</a>}
      <p className="text-xs text-[#b6c9e1]">Kesik çizgi, bu ekran açıkken alınan son işaretleri bağlar; planlanan rota veya yol tarifi değildir.</p>
    </div>}
    <form className="space-y-2 rounded-xl border border-[#526688] bg-[#1b2b44] p-3" onSubmit={start}>
     <h3 className="flex items-center gap-2 text-sm font-bold"><Radio size={17} aria-hidden="true"/> Konumumu bu kortejle paylaş</h3>
     {activeShare?<p className="text-sm text-[#d2e3f9]">Paylaşım {clock.format(time(activeShare.expiresAt))}’e kadar açık{activeShare.plate?' · '+activeShare.plate:''}. {following?'Bu cihaz konum güncelliyor.':'Bu cihaz güncelleme yapmıyor.'}</p>
     :<>
      <div className="grid gap-2 sm:grid-cols-2">
       <label className="grid gap-1 text-sm">Paylaşım süresi<select value={duration} onChange={e=>setDuration(Number(e.target.value) as Duration)} className="biker-input min-h-11 rounded-xl px-2">{durations.map(d=><option key={d} value={d}>{d===480?'8 saat':d===60?'1 saat':d+' dakika'}</option>)}</select></label>
       <label className="grid gap-1 text-sm">Kendi plakan (isteğe bağlı)<input value={plate} onChange={e=>setPlate(e.target.value)} maxLength={15} autoComplete="off" spellCheck={false} placeholder="61 ABC 123" className="biker-input min-h-11 rounded-xl px-2"/></label>
      </div>
      <p className="text-xs text-[#bcd0e9]">Adın ve yazarsan plakan yalnızca bu kortejin üyelerine görünür. En son GPS konumun paylaşılır; konum geçmişi gönderilmez.</p>
     </>}
     <div className="flex flex-wrap gap-2">
      {!following&&<button type="submit" disabled={!!busy} className={control+' !bg-[#215b55]'}><Telescope size={17} aria-hidden="true"/>{busy==='start'?'Konum alınıyor…':activeShare?'Güncellemeye devam et':'Paylaşımı başlat'}</button>}
      {!!activeShare&&<button type="button" disabled={!!busy} className={control+' !bg-[#813c57]'} onClick={()=>void stop()}>{busy==='stop'?'Kapatılıyor…':'Paylaşımı durdur'}</button>}
     </div>
     <p className="text-xs text-[#bcd0e9]">Haritayı kapatınca bu cihaz yeni konum göndermez. Son işareti hemen kaldırmak için önce paylaşımı durdur.</p>
     {actionError&&<p role="alert" className="text-sm text-[#ffd1dc]">{actionError}</p>}
    </form>
   </div>
 </dialog>;
}
