const tick=(index:number,radius:number)=>{
  const angle=(180-index*11.25)*Math.PI/180;
  return {x:76+radius*Math.cos(angle),y:67-radius*Math.sin(angle)};
};
export function ChainEdge(){
 return <svg className="riders-chain-edge" viewBox="0 0 190 40" fill="none" aria-hidden="true" focusable="false">
   {[0,1,2,3,4,5].map(i=><g key={i} transform={`translate(${i*29},0)`}>
     <path d="M11 12h20c4.5 0 7.5 3.5 7.5 8s-3 8-7.5 8H11c-4.5 0-7.5-3.5-7.5-8s3-8 7.5-8Z" className="riders-chain-plate"/>
     <path d="M9 16.5h24m-24 7h24" className="riders-chain-cut"/>
     <circle cx="10.5" cy="20" r="3.4"/><circle cx="31" cy="20" r="3.4"/>
   </g>)}
 </svg>;
}
export function HandlebarMark(){
 return <svg className="riders-handlebar-mark" viewBox="0 0 168 52" fill="none" aria-hidden="true" focusable="false">
   <path d="M12 16h26l30 17h32l30-17h26M48 21l-11 1-23 9m106-10 11 1 23 9" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M10 12h25v8H10zm123 0h25v8h-25z" className="riders-handlebar-grips" strokeWidth="2"/>
   <path d="M66 33v9m36-9v9M67 42h34" strokeWidth="2.3" strokeLinecap="round"/>
   <circle cx="84" cy="30" r="9" className="riders-handlebar-hub" strokeWidth="2.5"/><path d="m82 32 5-6" strokeWidth="2" strokeLinecap="round"/>
 </svg>;
}
export function SpeedDial({speed}:{speed:number|null}){
 const raw=speed!==null&&Number.isFinite(speed)?Math.max(0,Math.min(160,speed)):null;
 const angle=raw===null?0:raw/160*180;
 return <svg className="riders-speed-art" viewBox="0 0 152 78" aria-hidden="true" focusable="false" fill="none">
   <path d="M24 67a52 52 0 1 1 104 0" className="riders-speed-baseline" strokeWidth="3"/>
   {Array.from({length:17},(_,i)=>{
     const p=tick(i,51),q=tick(i,i%4===0?42:46);
     return <line key={i} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={i>=13?'riders-speed-limit':i%4===0?'riders-speed-major':'riders-speed-minor'} strokeWidth={i%4===0?2.2:1.15} strokeLinecap="round"/>;
   })}
   {raw!==null&&<g transform={`rotate(${angle} 76 67)`}><path d="M76 67H31" className="riders-speed-needle" strokeWidth="2.4" strokeLinecap="round"/><circle cx="76" cy="67" r="3.1" className="riders-speed-pivot"/></g>}
 </svg>;
}

/** Decorative side profile for the garage, not an interactive control. */
export function GarageMotorcycle(){
 return <svg className="riders-garage-bike" viewBox="0 0 392 185" aria-hidden="true" focusable="false" fill="none">
  <g strokeLinecap="round" strokeLinejoin="round">
   <path d="M29 167h330m-295 6h253" className="riders-bike-ground"/>
   <path d="M45 87h50m-67 10h42m-59 13h42" className="riders-bike-speed"/>
   {[89,308].map(cx=><g key={cx} transform={`translate(${cx} 126)`}>
    <circle r="40" className="riders-bike-rubber"/>
    <circle r="29" className="riders-bike-rim"/>
    <path d="M-20-20 0 0l24-14M-24 14 0 0l20 20M0-28v28l-1 28" className="riders-bike-spokes"/>
    <circle r="10" className="riders-bike-disc"/>
    <circle r="3.1" className="riders-bike-hub"/>
   </g>)}
   <path d="M89 126l78-11 44-46 52-12M98 76l66 32 46-38M168 116l35 27 40-29m15-56 50 68m-41-71 46 65" className="riders-bike-frame"/>
   <path d="m175 91 37-4 25 15-10 28-30 11-29-12-7-21Z" className="riders-bike-engine"/>
   <path d="m177 101 26-5m-24 12 30-6m-29 13 33-6m-29 12 28-6m-11 21 15-11" className="riders-bike-fins"/>
   <path d="m206 142-56 6-23-9m110-13-23 20h-39m-9-27L89 126" className="riders-bike-exhaust"/>
   <path d="M56 65c23 4 43-4 62-2l32 11 20-6 14-20c7-9 17-12 30-10l34 9 15 11 7 18-35 7-16-12-30 18-29 2-20-10-52-6-32-9Z" className="riders-bike-body"/>
   <path d="M57 64h36l26-3 30 11 19-5-8 14-35-4-31-3-35-5Z" className="riders-bike-seat"/>
   <path d="M177 62c15-18 26-19 50-14l19 6m-81 22 24 3 22-8m-132-2-16-2" className="riders-bike-shine"/>
   <path d="m257 56-9-16 15-14 17 1m-35 15-13-5m43-10 10 4m-24-4-8-13-14-4m44 44 15-1 8 11-18 4-13-4Z" className="riders-bike-cockpit"/>
   <path d="m294 56 9 5-15 4m-229 2 11 2m216 32q23-14 47 3" className="riders-bike-lights"/>
  </g>
 </svg>;
}
