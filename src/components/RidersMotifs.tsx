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

/** Tonal, filled side silhouette used only as a decorative watermark. */
export function MotorcycleWatermark(){
 return <svg className="riders-garage-watermark" viewBox="0 0 360 146" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
  <g fill="currentColor" fillRule="evenodd">
   <path d="M69 67a36 36 0 1 0 0 72 36 36 0 0 0 0-72Zm0 11a25 25 0 1 1 0 50 25 25 0 0 1 0-50Z"/>
   <path d="M286 67a36 36 0 1 0 0 72 36 36 0 0 0 0-72Zm0 11a25 25 0 1 1 0 50 25 25 0 0 1 0-50Z"/>
   <path d="M68 99 132 86l-12-18-35-7-39-10c-4-1-1-7 3-7l49 4 39 9 15-8 13-16c6-7 15-10 24-9l30 6 18 14 12 2 16-17 17 2 10 9-15 8-15-2-8 8 35 45-6 7-38-45-17 2-10 10-18 3-8 22-26 16-30-2-13-15-63 11Z"/>
   <path d="M243 54 228 32l8-14 14-7 16 2-2 5-14-1-12 12 16 17ZM137 106l-29 15-37 2 3 6 38-1 37-14ZM258 80c8-11 21-17 35-16 9 0 18 3 25 9l-4 5c-13-9-34-10-49 6Z"/>
   <circle cx="69" cy="103" r="6"/><circle cx="286" cy="103" r="6"/>
  </g>
 </svg>;
}
