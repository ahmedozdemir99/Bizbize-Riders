import {openNativePilotMap} from './PilotLocationMapPreview';
import {isRidersAndroid} from '../services/androidPush';
import {mapForPilotLocation} from '../services/pilotLocation';
import {useEffect,useId,useRef,useState} from 'react';
import {ChevronDown,ExternalLink,Map,MapPin,Route} from 'lucide-react';

type Coordinate={lat:number;lon:number};
type Stop={name:string;position:Coordinate|null;meeting:boolean;number:number};
type Props={loaded:boolean;meetingPoint?:string;route?:string;requestOpen?:number};

function coordinate(text:string):Coordinate|null {
  // No address lookup. Only use decimal coordinates already supplied by a member.
  const matches=[...text.matchAll(/(?:^|[\s(])([+-]?\d{1,2}\.\d{1,8}),\s*([+-]?\d{1,3}\.\d{1,8})(?=$|[\s)])/g)];
  if(matches.length!==1)return null;
  const lat=Number(matches[0][1]),lon=Number(matches[0][2]);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat,lon}:null;
}

export function rideMapStops(meetingPoint='',route=''):Stop[] {
  const strips=route.split(/\r?\n|[→➜⇒;]|->|\s+[>–—-]\s+/g).map(x=>x.trim()).filter(Boolean).slice(0,20);
  const point=meetingPoint.trim();
  return [
    ...(point?[{name:point,position:coordinate(point),meeting:true,number:0}]:[]),
    ...strips.map((name,index)=>({name,position:coordinate(name),meeting:false,number:index+1})),
  ];
}

function project(stops:Stop[]) {
  const known=stops.flatMap((stop,index)=>stop.position?[{...stop,index,...stop.position}]:[]);
  if(!known.length)return null;
  // Use local, relative geometry; unwrap longitude for routes crossing ±180°.
  const pivot=known[0].lon;
  const wrap=(lon:number)=>((lon-pivot+540)%360)-180;
  const representativeLat=known.reduce((total,p)=>total+p.lat,0)/known.length;
  const aspect=Math.max(0.08,Math.cos(representativeLat*Math.PI/180));
  const points=known.map(point=>({...point,lonUnits:wrap(point.lon)*aspect}));
  const west=Math.min(...points.map(p=>p.lonUnits)),east=Math.max(...points.map(p=>p.lonUnits));
  const south=Math.min(...points.map(p=>p.lat)),north=Math.max(...points.map(p=>p.lat));
  const width=Math.max(east-west,0.00001),height=Math.max(north-south,0.00001);
  const scale=Math.min(258/width,125/height);
  return points.map(point=>({
    ...point,x:160+(point.lonUnits-(west+east)/2)*scale,y:90- (point.lat-(north+south)/2)*scale,
  }));
}

export function PilotRideMap({loaded,meetingPoint,route,requestOpen=0}:Props) {
  const panel=useId();
  const heading=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(requestOpen>0) {
      setOpen(true);
      heading.current?.scrollIntoView({block:'nearest'});
    }
  },[requestOpen]);
  const stops=open?rideMapStops(meetingPoint,route):[];
  const plotted=project(stops);
  // Very close points are grouped on the canvas; the full order stays below.
  const marks=(plotted||[]).reduce<NonNullable<typeof plotted>>((all,point)=>{
    if(!all.some(x=>Math.hypot(x.x-point.x,x.y-point.y)<15))all.push(point);
    return all;
  },[]);
  const externalStop=stops.find(stop=>stop.meeting)??stops[0];
  const point=externalStop?.position;
  const maps=externalStop?new URL(point?mapForPilotLocation({latitude:point.lat,longitude:point.lon}):'https://www.google.com/maps/search/'):null;
  if(maps&&externalStop&&!point){
    maps.searchParams.set('api','1');
    maps.searchParams.set('query',externalStop.name);
  }
  const target=(stop:Stop)=>stop.position?`${stop.position.lat},${stop.position.lon}`:stop.name;
  const stopsForDirections=stops.map(target).filter((value,index,values)=>!index||value!==values[index-1]);
  let directions:URL|null=null;
  // Only explicit separate stops, not an unparsed narrative. Mobile Maps can
  // retain three waypoints; do not silently drop extra stops or let a pipe in a
  // place name create an unexpected waypoint.
  if(stopsForDirections.length>=2&&stopsForDirections.length<=5&&!stopsForDirections.some(name=>name.includes('|'))&&
    (stops.filter(stop=>!stop.meeting).length>=2||stops.every(stop=>stop.position))) {
    const link=new URL('https://www.google.com/maps/dir/');
    link.searchParams.set('api','1');
    link.searchParams.set('origin',stopsForDirections[0]);
    link.searchParams.set('destination',stopsForDirections[stopsForDirections.length-1]);
    if(stopsForDirections.length>2)link.searchParams.set('waypoints',stopsForDirections.slice(1,-1).join('|'));
    if(link.href.length<=2048)directions=link;
  }
  return <section className="rounded-xl border border-[#394b64] bg-[#101b2b]" aria-label="Kortej haritası bölümü">
    <button ref={heading} type="button" onClick={()=>setOpen(value=>!value)} aria-expanded={open} aria-controls={panel}
      className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-[#daecff] hover:bg-[#1b2d44] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a5d4ff]">
      <Map size={18} aria-hidden="true" className="shrink-0 text-[#a5d4ff]"/>Kortej haritası
      <ChevronDown size={17} aria-hidden="true" className={'ml-auto shrink-0 '+(open?'rotate-180':'')}/>
    </button>
    <div id={panel} hidden={!open} className="space-y-3 border-t border-[#394b64] p-3">
      {!loaded?<p className="text-sm text-slate-300">Buluşma bilgisi henüz alınamadı.</p>:!stops.length?
        <p className="text-sm text-slate-300">Henüz haritada gösterilecek buluşma veya rota yok.</p>:<>
        {plotted?<figure className="space-y-1">
          <svg viewBox="0 0 320 180" role="img" aria-label="Kaydedilmiş koordinatlı buluşma ve rota noktaları" className="block w-full rounded-xl border border-[#344a65] bg-[#0c1523]">
            {[28,61,94,127,160,193,226,259,292].map(x=><line key={'x'+x} x1={x} x2={x} y1={12} y2={168} stroke="#21364d"/>)}
            {[18,54,90,126,162].map(y=><line key={'y'+y} x1={15} x2={305} y1={y} y2={y} stroke="#21364d"/>)}
            <g fill="none" stroke="#a5d4ff" strokeWidth={2.5} strokeDasharray="5 4">
              {plotted.map((current,index)=>{
                const previous=plotted[index-1];
                return previous&&current.index===previous.index+1?<line key={current.index} x1={previous.x} y1={previous.y} x2={current.x} y2={current.y}/>:null;
              })}
            </g>
            <g aria-hidden="true">
              {marks.map(point=><g key={point.index}>
                <circle cx={point.x} cy={point.y} r={12} fill={point.meeting?'#f9b5c9':'#a5d4ff'} stroke="#0c1523" strokeWidth={2}/>
                <text x={point.x} y={point.y+4} textAnchor="middle" fill="#0c1523" fontSize={10} fontWeight={700}>{point.meeting?'B':point.number}</text>
              </g>)}
              <path d="M295 149V132m-4 5 4-5 4 5" fill="none" stroke="#c5d2e6" strokeWidth="1.4"/>
              <text x={295} y={161} textAnchor="middle" fontSize={10} fill="#c5d2e6">K</text>
            </g>
          </svg>
          <figcaption className="text-xs leading-relaxed text-slate-300">Yalnız kaydedilmiş koordinatlar gösterilir. Kesik çizgi noktaları birleştirir; yol güzergâhı değildir.</figcaption>
        </figure>:<p className="text-xs leading-relaxed text-slate-300"><strong>Rota şeması.</strong> Koordinat girilmediği için duraklar yalnız sıra ile gösterilir; haritada konum tahmini yapılmaz.</p>}
        <ol aria-label="Buluşma ve rota durakları" className="space-y-2">
          {stops.map((stop,index)=><li key={index} className="flex items-start gap-2 rounded-lg border border-[#36465e] px-2 py-1.5">
            <span className={'grid size-7 shrink-0 place-items-center rounded-full '+(stop.meeting?'bg-[#532844] text-[#ffc9d8]':'bg-[#213750] text-[#a5d4ff]')} aria-hidden="true">
              {stop.meeting?<MapPin size={15}/>:<span className="text-xs font-semibold">{stop.number}</span>}
            </span>
            <div className="min-w-0 flex-1"><p className="text-xs font-semibold text-[#c5d2e6]">{stop.meeting?'Buluşma noktası':stop.number+'. durak'}</p><p className="break-words text-sm text-slate-100">{stop.name}</p></div>
            {!stop.meeting&&<Route size={14} className="mt-1 shrink-0 text-[#90a7bf]" aria-hidden="true"/>}
          </li>)}
        </ol>
        {maps&&<div className="space-y-1">
          <a href={maps.href} onClick={event=>{if(point)openNativePilotMap(event,{latitude:point.lat,longitude:point.lon});}} target={isRidersAndroid()?undefined:"_blank"} rel="noopener noreferrer nofollow"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#566987] px-2.5 text-sm text-[#cde8ff] hover:bg-[#213750]">
            {externalStop.meeting?'Google Maps’te buluşmayı aç':'Google Maps’te ilk durağı aç'}<ExternalLink size={15} aria-hidden="true"/>
          </a>
          {directions&&<div><a href={directions.href} target={isRidersAndroid()?undefined:"_blank"} rel="noopener noreferrer nofollow"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#566987] px-2.5 text-sm text-[#cde8ff] hover:bg-[#213750]">
            Google Maps’te yol tarifi<ExternalLink size={15} aria-hidden="true"/>
          </a></div>}
          <p className="text-xs text-slate-300">Harici bağlantı; nokta ve seçilen rota durakları yalnızca ilgili bağlantıya dokunursan Google Maps’e gönderilir.</p>
        </div>}
      </>}
      <p className="text-xs leading-relaxed text-slate-400">Canlı sürücü konumu gösterilmez. Harita önizlemesi GPS veya harita servisi kullanmaz.</p>
    </div>
  </section>;
}
