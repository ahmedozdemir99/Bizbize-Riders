import type {PilotLocation} from '../services/pilotLocation';
import {PilotGoogleMapLink} from './PilotLocationMapPreview';

export function PilotStaticLocation({location}:{location:PilotLocation}) {
  return <div className="w-56 max-w-full space-y-2 rounded-xl border border-[#566987] bg-[#17243a] p-2.5 text-[#e7eefb]" aria-label="Paylaşılan sabit konum">
    <p className="text-sm font-semibold">Paylaşılan konum</p>
    <PilotGoogleMapLink location={location}/>
  </div>;
}
