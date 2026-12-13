import {useLayoutEffect,useRef} from 'react';

/** Keeps the chat inside the visible viewport, including native keyboard resize/pan. */
export function usePilotChatViewport(active:boolean) {
 const root=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
   const node=root.current;
   if(!active||!node)return;
   const viewport=window.visualViewport;
   let frame=0;
   const measure=()=>{
     if(viewport&&Math.abs(viewport.scale-1)>.04)return; // keep native pinch zoom
     const height=viewport?.height||window.innerHeight;
     if(!Number.isFinite(height)||height<1)return;
     node.style.setProperty('--riders-chat-height',Math.round(height)+'px');
     node.style.setProperty('--riders-chat-top',Math.max(0,Math.round(viewport?.offsetTop||0))+'px');
   };
   const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure);};
   measure();
   viewport?.addEventListener('resize',schedule);
   viewport?.addEventListener('scroll',schedule);
   window.addEventListener('resize',schedule);
   return()=>{
     cancelAnimationFrame(frame);
     viewport?.removeEventListener('resize',schedule);
     viewport?.removeEventListener('scroll',schedule);
     window.removeEventListener('resize',schedule);
     node.style.removeProperty('--riders-chat-height');node.style.removeProperty('--riders-chat-top');
   };
 },[active]);
 return root;
}
