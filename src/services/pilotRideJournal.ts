export type GpsRide={distanceMeters:number;durationSeconds:number};
export type Ride={id:string;date:string;distanceKm:number;durationMinutes:number;route:string;note:string;source:'gps'|'manual'};
export type Fuel={id:string;date:string;liters:number;paid:number;odometer:number};
export type Maintenance={id:string;label:string;date:string;odometer:number;done:boolean};
export type Vehicle={name:string;plate:string;updatedAt:string;odometer:number};
export type RideJournal={vehicle:Vehicle;rides:Ride[];fuel:Fuel[];maintenance:Maintenance[]};
export const emptyJournal:RideJournal={vehicle:{name:'',plate:'',updatedAt:'',odometer:0},rides:[],fuel:[],maintenance:[]};
export const journalKey=(userId:string)=>'riders-ride-journal-v1:'+userId;
export const journalToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(new Date());
const number=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1e8;
const string=(v:unknown,len=180)=>typeof v==='string'&&v.length<=len;
const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function readRideJournal(userId:string):RideJournal{
 try{
  const raw:unknown=JSON.parse(localStorage.getItem(journalKey(userId))||'null');
  if(!object(raw))return emptyJournal;
  const v=raw.vehicle;
  return {
   vehicle:object(v)&&string(v.name,80)&&string(v.plate,16)&&number(v.odometer)&&(date(v.updatedAt)||v.updatedAt==='')?v as Vehicle:emptyJournal.vehicle,
   rides:(Array.isArray(raw.rides)?raw.rides.filter(r=>object(r)&&string(r.id,100)&&date(r.date)&&number(r.distanceKm)&&number(r.durationMinutes)&&string(r.route,120)&&string(r.note)&&(r.source==='gps'||r.source==='manual')).slice(0,2000):[]) as Ride[],
   fuel:(Array.isArray(raw.fuel)?raw.fuel.filter(r=>object(r)&&string(r.id,100)&&date(r.date)&&number(r.liters)&&number(r.paid)&&number(r.odometer)).slice(0,1000):[]) as Fuel[],
   maintenance:(Array.isArray(raw.maintenance)?raw.maintenance.filter(r=>object(r)&&string(r.id,100)&&string(r.label,80)&&(date(r.date)||r.date==='')&&number(r.odometer)&&typeof r.done==='boolean').slice(0,1000):[]) as Maintenance[],
  };
 }catch{return emptyJournal;}
}
export function currentJournalOdometer(journal:RideJournal){
 return Math.max(journal.vehicle.odometer,...journal.fuel.map(r=>r.odometer),0);
}
export function maintenanceState(item:Maintenance,odometer:number,today=journalToday()){
 if(item.done)return 'Tamamlandı';
 const days=item.date?Math.round((Date.parse(item.date)-Date.parse(today))/86400000):Infinity;
 const left=item.odometer?item.odometer-odometer:Infinity;
 if(days<=0||left<=0)return 'Bakım zamanı';
 if(days<=14||left<=500)return 'Yaklaşıyor';
 return 'Planlandı';
}
