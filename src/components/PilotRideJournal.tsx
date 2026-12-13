import {useState,type FormEvent} from 'react';
import {Bike, ClipboardList, Download, Fuel as FuelIcon, Route, Wrench} from 'lucide-react';
import {currentJournalOdometer,journalToday,maintenanceState,type Ride,type RideJournal} from '../services/pilotRideJournal';

const panel='rounded-xl border border-[#455678] bg-[#162139] p-2.5';
const input='biker-input mt-1 w-full min-w-0 rounded-lg px-2 py-2 text-base';
const button='riders-bay-control';
const grid='grid grid-cols-2 gap-2';
const fmt=new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2});
const dateLabel=(str:string)=>str?str.split('-').reverse().join('.'):'';
const num=(data:FormData,key:string)=>Number(data.get(key)||0);
const str=(data:FormData,key:string)=>String(data.get(key)||'').trim();
const sortDate=<T extends {date:string}>(list:T[])=>[...list].sort((a,b)=>b.date.localeCompare(a.date));
function Field({label,name,type='text',initial,required=false,maxLength=120,step='0.01'}:{label:string;name:string;type?:string;initial?:string|number;required?:boolean;maxLength?:number;step?:string}){
 return <label className="min-w-0 text-xs text-[#c5d2e6]">{label}<input className={input} name={name} type={type} defaultValue={initial} required={required}
    maxLength={type==='text'?maxLength:undefined} min={type==='number'?0:undefined} max={type==='number'?1e8:type==='date'?'2100-12-31':undefined}
    step={type==='number'?step:undefined}/></label>;
}

export function PilotRideJournal({data,update,notice}:{data:RideJournal;update:(next:RideJournal)=>boolean;notice:string}){
 const [editing,setEditing]=useState<Ride>();
 const [error,setError]=useState('');
 const rides=sortDate(data.rides);
 const last=rides[0],km=rides.reduce((sum,r)=>sum+r.distanceKm,0),fuel=sortDate(data.fuel);
 const liters=fuel.reduce((sum,r)=>sum+r.liters,0),paid=fuel.reduce((sum,r)=>sum+r.paid,0);
 const odometer=currentJournalOdometer(data),today=journalToday();
 const upcoming=[...data.maintenance].sort((a,b)=>Number(a.done)-Number(b.done)||(a.date||'9999').localeCompare(b.date||'9999'));
 const countDue=upcoming.filter(i=>maintenanceState(i,odometer,today)==='Bakım zamanı').length;
 const submit=(e:FormEvent<HTMLFormElement>,save:(form:FormData)=>boolean,reset=true)=>{
   e.preventDefault();setError('');const form=e.currentTarget;
   if(save(new FormData(form))&&reset)form.reset();
 };
 const saveRide=(f:FormData)=>{
    if(!editing&&data.rides.length>=2000){setError('Bu cihazdaki sürüş defteri dolu. Önce yedeğini indir.');return false;}
    const distanceKm=editing?.source==='gps'?editing.distanceKm:num(f,'distance'), durationMinutes=editing?.source==='gps'?editing.durationMinutes:num(f,'minutes');
    if(!distanceKm||distanceKm<0.005){setError('Mesafe 0 km’den büyük olmalı.');return false;}
    const row:Ride={id:editing?.id??crypto.randomUUID(),date:editing?.source==='gps'?editing.date:str(f,'date'),distanceKm,durationMinutes,
      route:str(f,'route'),note:str(f,'note'),source:editing?.source??'manual'};
    const ok=update({...data,rides:editing?data.rides.map(r=>r.id===row.id?row:r):[row,...data.rides]});
    if(ok)setEditing(undefined);return ok;
 };
 function download(){
  const href=URL.createObjectURL(new Blob([JSON.stringify({format:'riders-ride-journal-v1',...data},null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=href;link.download='Riders-Surus-Defteri-'+today+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
 }
 return <section aria-label="Sürüş defteri" className="mt-4 space-y-2">
  <header className="flex items-center gap-2"><ClipboardList size={19} aria-hidden="true"/><h3 className="text-base font-bold">Sürüş defteri</h3></header>
  <p className="text-xs text-[#c5d2e6]">Kayıtlar bu cihazda kalır. GPS ölçümü bittiğinde mesafe kaydedilir; güzergâhı sen yazarsın.</p>
  <div className={grid}>
   <div className={panel}><p className="text-xs text-[#c5d2e6]">Kayıtlı toplam</p><strong>{fmt.format(km)} km</strong><p className="text-xs">{rides.length} sürüş</p></div>
   <div className={panel}><p className="text-xs text-[#c5d2e6]">Son sürüş</p>{last?<><strong>{fmt.format(last.distanceKm)} km</strong><p className="break-words text-xs">{last.route||dateLabel(last.date)}</p></>:<p className="text-xs">Henüz kayıt yok</p>}</div>
  </div>
  {notice&&<p role="status" className="text-xs text-[#cce9ff]">{notice}</p>}
  {error&&<p role="alert" className="text-xs text-rose-200">{error}</p>}
  <details className={panel}>
   <summary className="cursor-pointer font-semibold"><Bike size={16} className="mr-2 inline" aria-hidden="true"/>Araç bilgileri {data.vehicle.name&&<span className="font-normal text-[#bcd5f4]">· {data.vehicle.name}</span>}</summary>
   <form className="mt-2 space-y-2" onSubmit={e=>submit(e,f=>{
      const name=str(f,'name');if(!name){setError('Araç adını yaz.');return false;}
      return update({...data,vehicle:{name,plate:str(f,'plate').toLocaleUpperCase('tr-TR'),odometer:num(f,'odometer'),updatedAt:today}});
   },false)}>
    <div className={grid}><Field label="Marka ve model" name="name" required maxLength={80} initial={data.vehicle.name}/><Field label="Plaka (isteğe bağlı)" name="plate" maxLength={16} initial={data.vehicle.plate}/></div>
    <Field label="Kilometre sayacı (km)" name="odometer" type="number" initial={data.vehicle.odometer||''}/>
    {!!odometer&&<p className="text-xs text-[#c5d2e6]">Son kayıtlı sayaç: {fmt.format(odometer)} km</p>}
    <button className={button}>Aracı kaydet</button>
   </form>
  </details>
  <details className={panel} onToggle={e=>{if(!e.currentTarget.open)setEditing(undefined);}}>
   <summary className="cursor-pointer font-semibold"><Route size={16} className="mr-2 inline" aria-hidden="true"/>Sürüşler ve güzergâh</summary>
   <form key={editing?.id??'new'} className="mt-2 space-y-2" onSubmit={e=>submit(e,saveRide)}>
    <div className={grid}>
     {editing?.source!=='gps'&&<><Field label="Sürüş tarihi" name="date" type="date" required initial={editing?.date??today}/><Field label="Mesafe (km)" name="distance" type="number" required initial={editing?.distanceKm}/><Field label="Süre (dk)" name="minutes" type="number" initial={editing?.durationMinutes}/></>}
     <Field label="Güzergâh (isteğe bağlı)" name="route" initial={editing?.route}/>
    </div>
    <Field label="Sürüş notu (isteğe bağlı)" name="note" maxLength={180} initial={editing?.note}/>
    <div className="flex flex-wrap gap-2"><button className={button}>{editing?'Sürüşü güncelle':'Sürüş ekle'}</button>
     {!!editing&&<button type="button" className={button} onClick={()=>setEditing(undefined)}>Vazgeç</button>}</div>
   </form>
   {rides.length>0&&<ul aria-label="Sürüş geçmişi" className="mt-2 max-h-72 space-y-1 overflow-auto">{rides.map(r=><li key={r.id} className="flex flex-wrap items-center justify-between gap-1 border-t border-[#455678] py-1 text-xs">
    <div className="min-w-0 break-words"><b>{fmt.format(r.distanceKm)} km</b> · {dateLabel(r.date)} · {r.source==='gps'?'GPS':'Elle eklendi'}{r.route&&<p>{r.route}</p>}{r.note&&<p>{r.note}</p>}</div>
    <button type="button" className={button} aria-label={(r.route||dateLabel(r.date))+' sürüşünü düzenle'} onClick={()=>setEditing(r)}>Düzenle</button>
   </li>)}</ul>}
  </details>
  <details className={panel}>
   <summary className="cursor-pointer font-semibold"><FuelIcon size={16} className="mr-2 inline" aria-hidden="true"/>Yakıt {fuel.length>0&&<span className="font-normal text-[#bcd5f4]">· {fmt.format(liters)} L · {fmt.format(paid)} TL</span>}</summary>
   <form className="mt-2 space-y-2" onSubmit={e=>submit(e,f=>{
    if(data.fuel.length>=1000){setError('Yakıt kayıt sınırı doldu.');return false;}
    const liters=num(f,'liters');if(!liters){setError('Yakıt miktarı 0 litreden büyük olmalı.');return false;}
    return update({...data,fuel:[{id:crypto.randomUUID(),date:str(f,'date'),liters,paid:num(f,'paid'),odometer:num(f,'odo')},...data.fuel]});
   })}>
    <div className={grid}><Field label="Yakıt tarihi" name="date" type="date" required initial={today}/><Field label="Alınan yakıt (L)" name="liters" type="number" required/>
     <Field label="Ödenen tutar (TL)" name="paid" type="number"/><Field label="Sayaç (km, isteğe bağlı)" name="odo" type="number"/></div>
    <button className={button}>Yakıt ekle</button>
   </form>
   {!!fuel.length&&<ul className="mt-2 max-h-60 space-y-1 overflow-auto" aria-label="Yakıt geçmişi">{fuel.map(r=><li className="border-t border-[#455678] py-1.5 text-xs" key={r.id}>{dateLabel(r.date)} · {fmt.format(r.liters)} L{r.paid>0&&' · '+fmt.format(r.paid)+' TL'}{r.odometer>0&&' · '+fmt.format(r.odometer)+' km'}</li>)}</ul>}
  </details>
  <details className={panel}>
   <summary className="cursor-pointer font-semibold"><Wrench size={16} className="mr-2 inline" aria-hidden="true"/>Bakım planı {countDue>0&&<span className="text-amber-200">· {countDue} bakım zamanı</span>}</summary>
   <form className="mt-2 space-y-2" onSubmit={e=>submit(e,f=>{
    if(data.maintenance.length>=1000){setError('Bakım kayıt sınırı doldu.');return false;}
    const label=str(f,'label'),date=str(f,'date'),odo=num(f,'odo');
    if(!label||(!date&&!odo)){setError('Bakım adını ve tarih ya da kilometre hedefini yaz.');return false;}
    return update({...data,maintenance:[{id:crypto.randomUUID(),label,date,odometer:odo,done:false},...data.maintenance]});
   })}>
    <Field label="Bakım adı" name="label" required maxLength={80}/>
    <div className={grid}><Field label="Bakım tarihi" name="date" type="date"/><Field label="Hedef sayaç (km)" name="odo" type="number"/></div>
    <button className={button}>Bakım ekle</button>
   </form>
   {!!upcoming.length&&<ul className="mt-2 max-h-72 space-y-1 overflow-auto" aria-label="Bakım kayıtları">{upcoming.map(item=><li key={item.id} className="flex flex-wrap justify-between gap-1 border-t border-[#455678] py-1.5 text-xs">
    <div className="min-w-0 break-words"><b>{item.label}</b><p>{[dateLabel(item.date),item.odometer?fmt.format(item.odometer)+' km':'',maintenanceState(item,odometer,today)].filter(Boolean).join(' · ')}</p></div>
    <button type="button" className={button} onClick={()=>update({...data,maintenance:data.maintenance.map(r=>r.id===item.id?{...r,done:!r.done}:r)})}>{item.done?'Geri al':'Tamamla'}</button>
   </li>)}</ul>}
  </details>
  <button type="button" className={button} onClick={download}><Download size={15} aria-hidden="true"/> Defteri indir</button>
 </section>;
}
