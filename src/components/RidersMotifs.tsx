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

/** The supplied sport-bike graphic, rendered as a faint single-tone watermark. */
export function MotorcycleWatermark(){
 return <svg className="riders-garage-watermark" viewBox="88 194 453 242" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
  <defs><filter id="riders-watermark-ink" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
   <feColorMatrix type="matrix" values="0 0 0 0 .65  0 0 0 0 .78  0 0 0 0 .94  -.2126 -.7152 -.0722 0 1"/>
  </filter></defs>
  <image href="/riders-sport-motor.jpg" x="0" y="0" width="626" height="626" filter="url(#riders-watermark-ink)"/>
 </svg>;
}
