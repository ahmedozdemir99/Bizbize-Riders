import {useEffect,useRef,useState,type HTMLAttributes,type PointerEvent as ReactPointerEvent} from 'react';

const activation=10;
const confirmDistance=64;
const touchActions='pan-y pinch-zoom';
const noSwipe='button,a[href],input,textarea,select,label,summary,audio,video,[role="button"],[role="link"],[contenteditable]:not([contenteditable="false"]),[data-no-swipe]';

type Gesture={id:number;x:number;y:number;phase:'pending'|'right';start:number;maxOffset:number;captured:boolean};
type Props=HTMLAttributes<HTMLElement>&{onQuote:()=>void;disabled?:boolean};

function hasSelection(element:HTMLElement){
 const selection=element.ownerDocument.getSelection();
 return !!selection&&!selection.isCollapsed&&(element.contains(selection.anchorNode)||element.contains(selection.focusNode));
}

/**
 * Right swipe on the body of a message selects a reply. Interactive content
 * keeps its native tap/drag controls. Vertical scroll and pinch stay browser-owned.
 */
export function PilotSwipeQuote({onQuote,disabled=false,style,onPointerDown,onPointerMove,onPointerUp,onPointerCancel,
 onPointerLeave,onLostPointerCapture,onClickCapture,...props}:Props){
 const article=useRef<HTMLElement|null>(null);
 const gesture=useRef<Gesture|null>(null);
 const suppressUntil=useRef(0);
 const [offset,setOffset]=useState(0);
 function reset(release=true){
  const active=gesture.current;
  const target=article.current;
  gesture.current=null;setOffset(0);
  if(release&&active?.captured&&target?.hasPointerCapture?.(active.id)){
   try{target.releasePointerCapture(active.id);}catch{/* pointer was already lost */}
  }
 }
 useEffect(()=>{if(disabled)reset();},[disabled]);
 function start(event:ReactPointerEvent<HTMLElement>){
  onPointerDown?.(event);
  if(!event.isPrimary&&event.pointerType==='touch'){reset();return;}
  if(event.isPrimary)suppressUntil.current=0;
  if(event.defaultPrevented||disabled||event.pointerType!=='touch'||event.button!==0||
    !(event.target instanceof Element)||event.target.closest(noSwipe)||hasSelection(event.currentTarget))return;
  const scroller=event.currentTarget.closest<HTMLElement>('[role="log"]');
  const right=scroller?scroller.getBoundingClientRect().left+scroller.clientLeft+scroller.clientWidth:document.documentElement.clientWidth;
  const motion=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Do not let a right-aligned bubble create horizontal scroll while dragged.
  const maxOffset=motion?0:Math.min(25,Math.max(0,right-event.currentTarget.getBoundingClientRect().right-2));
  gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,phase:'pending',start:performance.now(),maxOffset,captured:false};
 }
 function move(event:ReactPointerEvent<HTMLElement>){
  onPointerMove?.(event);
  const active=gesture.current;
  if(!active||event.pointerId!==active.id)return;
  if(disabled||event.defaultPrevented||hasSelection(event.currentTarget)){reset();return;}
  const dx=event.clientX-active.x,dy=Math.abs(event.clientY-active.y);
  if(active.phase==='pending'){
   if(Math.max(Math.abs(dx),dy)<activation)return;
   if(dx<=0||dx<1.45*dy||performance.now()-active.start>520){reset();return;}
   active.phase='right';
   try{event.currentTarget.setPointerCapture(event.pointerId);active.captured=true;}catch{/* touch can have native capture */}
  }
  if(dy>56&&dy>=dx*.75){reset();return;}
  if(active.maxOffset)setOffset(Math.min(active.maxOffset,Math.max(0,dx*.32)));
 }
 function end(event:ReactPointerEvent<HTMLElement>){
  onPointerUp?.(event);
  const active=gesture.current;
  if(!active||event.pointerId!==active.id)return;
  const dx=event.clientX-active.x,dy=Math.abs(event.clientY-active.y);
  const accepted=!disabled&&!event.defaultPrevented&&active.phase==='right'&&dx>=confirmDistance&&dy<=48&&dx>=1.45*dy&&!hasSelection(event.currentTarget);
  if(active.phase==='right'&&dx>=activation)suppressUntil.current=performance.now()+320;
  reset();
  if(accepted)onQuote();
 }
 return <article {...props} ref={article}
  style={disabled?style:{...style,touchAction:touchActions,...(offset?{translate:offset+'px 0'}:{})}}
  onPointerDown={start} onPointerMove={move} onPointerUp={end}
  onPointerCancel={event=>{onPointerCancel?.(event);if(gesture.current?.id===event.pointerId)reset(false);}}
  onLostPointerCapture={event=>{onLostPointerCapture?.(event);if(event.target===event.currentTarget&&gesture.current?.id===event.pointerId)reset(false);}}
  onPointerLeave={event=>{onPointerLeave?.(event);if(gesture.current?.id===event.pointerId&&!gesture.current.captured)reset();}}
  onClickCapture={event=>{
   if(event.detail>0&&performance.now()<suppressUntil.current){event.preventDefault();event.stopPropagation();suppressUntil.current=0;return;}
   onClickCapture?.(event);
  }}
 />;
}
