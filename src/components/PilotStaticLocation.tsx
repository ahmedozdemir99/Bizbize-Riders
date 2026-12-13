import {MapPin} from 'lucide-react';
import type {PilotLocation} from '../services/pilotLocation';
import {PilotLocationMapPreview} from './PilotLocationMapPreview';

const degrees=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:5,maximumFractionDigits:5,useGrouping:false});

export function PilotStaticLocation({location}:{location:PilotLocation}) {
  const {latitude,longitude}=location;
  return <div className="w-64 max-w-full overflow-hidden rounded-xl border border-[#566987] bg-[#17243a] text-[#e7eefb]" aria-label="Paylaşılan sabit konum">
    <PilotLocationMapPreview location={location}/>
    <div className="space-y-2 p-2.5">
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        <span className="inline-flex items-center gap-1"><MapPin size={15} className="text-[#a9ead8]" aria-hidden="true"/>Paylaşılan konum</span>
        <span className="text-[11px] font-normal text-[#c5d2e6]">Sabit</span>
      </div>
      <dl className="grid grid-cols-2 gap-x-2 text-xs leading-5">
        <div><dt className="text-[#c5d2e6]">Enlem</dt><dd className="break-all font-semibold tabular-nums">{degrees.format(latitude)}°</dd></div>
        <div><dt className="text-[#c5d2e6]">Boylam</dt><dd className="break-all font-semibold tabular-nums">{degrees.format(longitude)}°</dd></div>
      </dl>
    </div>
  </div>;
}
