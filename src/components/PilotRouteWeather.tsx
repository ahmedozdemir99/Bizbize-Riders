import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {ChevronDown,CloudRain,Thermometer,Wind} from 'lucide-react';
import {assessRideWeather,getRouteForecast,type RideWeatherLevel,type RouteForecast,weatherLabel} from '../services/routeWeather';

const format=new Intl.NumberFormat('tr-TR',{maximumFractionDigits:1});
const time=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'});
const value=(n:number|null,unit:string)=>n===null?'—':format.format(n)+unit;
const label=(minutes:number)=>{
 const hours=Math.floor(minutes/60),rest=minutes%60;
 return hours?hours+' sa'+(rest?' '+rest+' dk':''):minutes+' dk';
};
const levels:Record<RideWeatherLevel,{label:string;hint:string;skin:string}>={
 avoid:{label:'Uygun değil',hint:'Motosiklet sürüşünü ertele veya başka bir rota değerlendir.',skin:'border-[#da7968] bg-[#41211e] text-[#ffe5de]'},
 caution:{label:'Dikkat',hint:'Riskli kesimleri ve çıkış saatini tekrar değerlendir.',skin:'border-[#ea9e59] bg-[#3c2a16] text-[#ffedc9]'},
 favorable:{label:'Hava açısından uygun görünüyor',hint:'Örneklenen noktalarda belirgin hava riski görünmüyor.',skin:'border-[#72b496] bg-[#1c362b] text-[#def5e7]'},
 unknown:{label:'Veri yetersiz',hint:'Bu tahminle güzergâha uygunluk verilemiyor.',skin:'border-[#aa9489] bg-[#302922] text-[#f0e0d4]'},
};
const fieldClass='biker-input min-h-11 w-full min-w-0 rounded-lg px-2 py-2 text-base text-[#ffe9d1]';

export function PilotRouteWeather(){
 const sectionId=useId();
 const req=useRef<AbortController|null>(null);
 const [open,setOpen]=useState(false);
 const [from,setFrom]=useState('');
 const [via,setVia]=useState('');
 const [to,setTo]=useState('');
 const [offset,setOffset]=useState(0);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [forecast,setForecast]=useState<RouteForecast|null>(null);
 useEffect(()=>()=>{req.current?.abort();req.current=null;},[]);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(req.current)return;
  if(from.trim().length<2||to.trim().length<2){setError('Başlangıç ve varış için il veya ilçe gir.');setForecast(null);return;}
  const controller=new AbortController();
  req.current=controller;
  setError('');setForecast(null);setLoading(true);
  const timer=setTimeout(()=>controller.abort(),22000);
  try{
   const result=await getRouteForecast([from.trim(),via.trim(),to.trim()].filter(Boolean),Date.now()+offset*3600000,controller.signal);
   if(req.current===controller)setForecast(result);
  }catch(e){
   if(req.current===controller){
    setError(controller.signal.aborted?'Servis zamanında yanıt vermedi. Tekrar dene.':
      e instanceof TypeError?'Bağlantı kurulamadı. Biraz sonra tekrar dene.':
      e instanceof Error?e.message:'Tahmin alınamadı.');
   }
  }finally{
   clearTimeout(timer);
   if(req.current===controller){req.current=null;setLoading(false);}
  }
 }
 const readings=forecast?.readings??[];
 const assessed=readings.map(point=>({point,risk:assessRideWeather(point)}));
 const missing=assessed.filter(({risk})=>risk.incomplete).length;
 const unnamed=readings.filter(p=>p.districtKnown===false).length;
 const verdict:RideWeatherLevel=assessed.some(x=>x.risk.level==='avoid')?'avoid':
   assessed.some(x=>x.risk.level==='caution')?'caution':missing||unnamed||!forecast?.byDistrict?'unknown':'favorable';
 const identified=readings.filter(p=>p.districtKnown).length;
 const resetResult=()=>{setForecast(null);setError('');};
 return <article className="riders-dial-card !min-h-0 gap-2 !border-[#4a625e]" aria-label="Güzergâh hava tahmini">
  <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff914f]"
    aria-expanded={open} aria-controls={sectionId} onClick={()=>setOpen(v=>!v)}>
   <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#658780] bg-[#263c36] text-[#a8e2d1]"><Wind size={19} aria-hidden="true"/></span>
   <span className="min-w-0 flex-1"><span className="block text-[10px] font-bold tracking-wider text-[#a8e2d1]">SÜRÜŞ TAHMİNİ</span><strong className="block text-[#ffe9d1]">Güzergâh hava tahmini</strong><span className="block text-xs text-[#d3c7bc]">Rüzgâr, sıcaklık ve yağış yol boyunca</span></span>
   <ChevronDown size={17} aria-hidden="true" className={open?'rotate-180 text-[#a8e2d1]':'text-[#a8e2d1]'}/>
  </button>
  <div id={sectionId} hidden={!open}>
   <form className="mt-1 grid gap-2 sm:grid-cols-2" onSubmit={submit}>
    <label className="block min-w-0 text-xs text-[#d3c7bc]">Başlangıç<input className={fieldClass+' mt-1'} placeholder="Ör. Yomra, Trabzon" required minLength={2} maxLength={70} value={from} disabled={loading} onChange={e=>{resetResult();setFrom(e.target.value);}}/></label>
    <label className="block min-w-0 text-xs text-[#d3c7bc]">Varış<input className={fieldClass+' mt-1'} placeholder="Ör. Rize" required minLength={2} maxLength={70} value={to} disabled={loading} onChange={e=>{resetResult();setTo(e.target.value);}}/></label>
    <label className="block min-w-0 text-xs text-[#d3c7bc]">Ara durak (isteğe bağlı)<input className={fieldClass+' mt-1'} placeholder="Ör. Of, Trabzon" maxLength={70} value={via} disabled={loading} onChange={e=>{resetResult();setVia(e.target.value);}}/></label>
    <label className="block min-w-0 text-xs text-[#d3c7bc]">Çıkış saati<select className={fieldClass+' mt-1'} value={offset} disabled={loading} onChange={e=>{resetResult();setOffset(Number(e.target.value));}}><option value={0}>Şimdi</option><option value={1}>1 saat sonra</option><option value={3}>3 saat sonra</option><option value={6}>6 saat sonra</option></select></label>
    <p className="text-xs leading-relaxed text-[#d3c7bc] sm:col-span-2">Tahmini istediğinde girdiğin yerler Open-Meteo ve FOSSGIS rota servisine iletilir. Telefonunun konumu kullanılmaz.</p>
    <button type="submit" className="riders-bay-control min-h-11 justify-center sm:col-span-2" disabled={loading}>{loading?'Rota ve hava hesaplanıyor…':'Güzergâhı kontrol et'}</button>
   </form>
   {error&&<p role="alert" className="mt-2 text-sm text-[#ffc294]">{error}</p>}
   {forecast&&<div className="mt-3 space-y-2" aria-live="polite">
    <p className="text-sm text-[#ffe9d1]"><strong>{format.format(Math.round(forecast.distanceKm))} km</strong> · yaklaşık {label(forecast.durationMinutes)} · TSİ</p>
    <div className={'rounded-lg border px-3 py-2 '+levels[verdict].skin} aria-label="Motosiklet için hava değerlendirmesi" role="group">
     <p className="text-xs font-semibold">Motosiklet · Hava değerlendirmesi</p>
     <p className="text-base font-bold">{levels[verdict].label}</p>
     <p className="text-xs">{levels[verdict].hint}</p>
     {!!missing&&<p className="mt-1 text-xs">{missing} noktada hava verisi eksik.</p>}
     {!!unnamed&&<p className="mt-1 text-xs">{unnamed} geçişte ilçe sınırı kesinleşmedi.</p>}
    </div>
    <div className="mt-3">
     <h3 className="text-sm font-bold text-[#ffe9d1]">{forecast.byDistrict?'İlçe ilçe güzergâh':'Rota üzerindeki tahmin noktaları'}</h3>
     <p className="text-xs text-[#d3c7bc]">{forecast.byDistrict?identified+' belirlenen ilçe geçişi. Hava, her geçişin yaklaşık orta noktasında tahmin edilir.':'İlçe sınırları belirlenemedi. Aşağıda yalnızca örnek rota noktaları var.'}</p>
    </div>
    <ol className="space-y-1.5" aria-label="Rota üzerindeki tahmin noktaları">
    {assessed.map(({point:r,risk},i)=><li key={i} className="rounded-lg border border-[#533a2b] bg-[#201913] px-2.5 py-2 text-xs">
      <div className="flex items-baseline justify-between gap-2"><strong className="min-w-0 break-words text-[#ffe9d1]">{r.name}</strong><time className="shrink-0 text-[#ffad72]" dateTime={new Date(r.at).toISOString()}>{time.format(r.at)}</time></div>
      {r.enterAt!==undefined&&r.exitAt!==undefined&&<p className="mt-1 text-[#d3c7bc]">Geçiş {time.format(r.enterAt)}–{time.format(r.exitAt)} · {format.format(r.fromKm??0)}–{format.format(r.toKm??0)} km</p>}
      <p className="mt-1 text-[#d3c7bc]">{weatherLabel(r.code)}</p>
      {(risk.level==='avoid'||risk.level==='caution')&&<p className={'mt-1 break-words rounded-md border px-1.5 py-1 '+levels[risk.level].skin}><strong>{levels[risk.level].label}:</strong> {risk.reasons.join(' · ')}</p>}
      {risk.level==='favorable'&&<p className="mt-1 text-[#b2e1cd]">{levels.favorable.label}</p>}
      {risk.level==='unknown'&&<p className="mt-1 text-[#e9cab9]">Değerlendirme için veri eksik.</p>}
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[#e7d8cd]">
       <span className="inline-flex items-center gap-1"><Thermometer size={14} aria-hidden="true"/><span className="sr-only">Sıcaklık: </span>{value(r.temperature,' °C')}</span>
       <span className="inline-flex items-center gap-1"><Wind size={14} aria-hidden="true"/><span>Rüzgâr {value(r.wind,' km/sa')}{r.gust!==null?' · hamle '+value(r.gust,' km/sa'):''}</span></span>
       <span className="inline-flex items-center gap-1"><CloudRain size={14} aria-hidden="true"/><span>Yağış {r.rainChance===null?'—':'%'+format.format(r.rainChance)}{r.precipitation!==null?' · '+value(r.precipitation,' mm'):''}</span></span>
      </div>
    </li>)}
    </ol>
    <p className="text-xs leading-relaxed text-[#d3c7bc]">Saatler trafik hesaba katılmadan yaklaşık verilir. Bu bir hava tahminidir, güvenlik garantisi değildir. Yol zemini, yerel rüzgâr, trafik veya kapanmalar ölçülmez. Yola çıkmadan önce resmî uyarıları ve güncel yol durumunu kontrol et.</p>
    <p className="flex flex-wrap gap-x-2 text-xs text-[#ffad72]">
     <a className="underline" href="https://www.mgm.gov.tr/" target="_blank" rel="noreferrer">MGM uyarıları</a>
     <a className="underline" href="https://yol.kgm.gov.tr/" target="_blank" rel="noreferrer">KGM yol durumu</a>
     <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Hava: Open-Meteo</a>
     <a className="underline" href="/maps/ODbL-NOTICE.md" target="_blank" rel="noreferrer">İlçe sınırları · ODbL</a>
     <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap katkıda bulunanlar</a>
     <a className="underline" href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">Rota: FOSSGIS</a>
     <a className="underline" href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Haritayı düzelt</a>
    </p>
   </div>}
  </div>
 </article>;
}
