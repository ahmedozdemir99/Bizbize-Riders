import {ExternalLink,MapPin} from 'lucide-react';
import {mapForPilotLocation,type PilotLocation} from '../services/pilotLocation';

const degrees=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:5,maximumFractionDigits:5,useGrouping:false});

export function PilotStaticLocation({location}:{location:PilotLocation}) {
  const {latitude,longitude}=location;
  // This deliberately depicts a plain world-coordinate grid, not terrain or roads.
  const x=12+(longitude+180)/360*176;
  const y=10+(90-latitude)/180*65;
  return <div className="w-56 max-w-full overflow-hidden rounded-xl border border-[#645044] bg-[#211c18] text-[#f0e4da]" aria-label="Paylaşılan sabit konum">
    <div className="relative overflow-hidden bg-[#17282a]" aria-hidden="true">
      <svg viewBox="0 0 200 84" preserveAspectRatio="xMidYMid meet" className="block h-20 w-full" focusable="false">
        <path d="M12 10h176v65H12z M56 10v65m44-65v65m44-65v65M12 26h176M12 42.5h176M12 59h176"
          fill="none" stroke="#81aaa1" strokeOpacity=".28" strokeWidth=".8" />
        <path d={`M ${x} 10 V 75 M 12 ${y} H 188`} fill="none" stroke="#69c9af"
          strokeOpacity=".65" strokeWidth="1" strokeDasharray="3 3" />
        <circle cx={x} cy={y} r="9" fill="#69c9af" fillOpacity=".28" />
        <circle cx={x} cy={y} r="4" fill="#b8ffee" stroke="#0c3528" strokeWidth="1.5" />
      </svg>
    </div>
    <div className="space-y-2 p-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        <span className="inline-flex items-center gap-1"><MapPin size={15} className="text-[#a9ead8]" aria-hidden="true"/>Paylaşılan konum</span>
        <span className="text-[11px] font-normal text-[#d3c7bc]">Sabit</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-2 text-xs leading-5">
        <div><dt className="text-[#d3c7bc]">Enlem</dt><dd className="break-all font-semibold tabular-nums">{degrees.format(latitude)}°</dd></div>
        <div><dt className="text-[#d3c7bc]">Boylam</dt><dd className="break-all font-semibold tabular-nums">{degrees.format(longitude)}°</dd></div>
      </dl>
      <a className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-lg border border-[#645044] px-2 text-[13px] font-semibold"
        href={mapForPilotLocation(location)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
        <ExternalLink size={14} aria-hidden="true" className="shrink-0"/>Google Maps’te aç
      </a>
    </div>
  </div>;
}
