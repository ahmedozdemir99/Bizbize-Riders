import {useEffect,useRef,type RefObject} from 'react';
import {api,type Message,type Session} from '../services/pilot';

export function usePilotReadReceipts(session:Session|null,peer:string,list:RefObject<HTMLDivElement|null>,messages:Message[],enabled:boolean){
 const sent=useRef<{key:string;ids:Set<string>}>({key:'',ids:new Set()});
 useEffect(()=>{
   const root=list.current;
   if(!session||!peer||!root||!enabled||!('IntersectionObserver' in window))return;
   const key=session.user.id+':'+peer;
   if(sent.current.key!==key)sent.current={key,ids:new Set()};
   const tracked=sent.current.ids;
   const ids=new Set(messages.filter(m=>m.senderId===peer&&m.recipientId===session.user.id&&!m.read&&!tracked.has(m.id)).map(m=>m.id));
   if(!ids.size)return;
   const visible=()=>document.visibilityState==='visible'&&!document.querySelector('dialog[open]');
   let active=true;
   let timer=0;
   const queued=new Map<string,Element>();
   let frame=0;
   const onScreen=(element:Element)=>{
     const box=element.getBoundingClientRect(),clip=root.getBoundingClientRect(),viewport=window.visualViewport;
     const y=viewport?.offsetTop||0,x=viewport?.offsetLeft||0;
     const top=Math.max(box.top,clip.top,y),bottom=Math.min(box.bottom,clip.bottom,y+(viewport?.height||window.innerHeight));
     const left=Math.max(box.left,clip.left,x),right=Math.min(box.right,clip.right,x+(viewport?.width||window.innerWidth));
     return right>left&&box.height>0&&bottom-top>=Math.min(36,box.height*0.5);
   };
   const flush=()=>{
     timer=0;
     if(!active||!visible())return;
     const batch=[...queued].filter(([,element])=>onScreen(element)).slice(0,100).map(([id])=>id);queued.clear();
     if(!batch.length)return;
     for(const id of batch)tracked.add(id);
     // No timestamp, sender/device identifier or conversation other than the selected peer is sent.
     void api('/messages/read',session,'POST',{peerId:peer,ids:batch}).catch(()=>{for(const id of batch)tracked.delete(id);});
   };
   const observer=new IntersectionObserver(entries=>{
     for(const entry of entries){
       const id=(entry.target as HTMLElement).dataset.readMessageId;
       if(!active||!id||!ids.has(id)||tracked.has(id))continue;
       const minHeight=Math.min(36,entry.boundingClientRect.height*0.5);
       if(visible()&&entry.isIntersecting&&entry.intersectionRect.height>=minHeight&&minHeight>0)queued.set(id,entry.target);
       else queued.delete(id);
     }
     if(queued.size&&!timer)timer=window.setTimeout(flush,550);
   },{root,threshold:[0,0.125,0.25,0.5,0.75,1]});
   const observe=()=>{
     observer.disconnect();queued.clear();
     if(timer){clearTimeout(timer);timer=0;}
     if(visible())for(const item of root.querySelectorAll<HTMLElement>('[data-read-message-id]')){
       if(ids.has(item.dataset.readMessageId||''))observer.observe(item);
     }
   };
   // The chat's scrollbox may itself be off-screen. Re-check the phone viewport after scroll/zoom.
   const reposition=()=>{
     if(frame)return;
     frame=requestAnimationFrame(()=>{frame=0;observe();});
   };
   observe();
   document.addEventListener('visibilitychange',observe);
   window.addEventListener('scroll',reposition,{capture:true,passive:true});
   window.visualViewport?.addEventListener('resize',reposition);
   return ()=>{active=false;observer.disconnect();clearTimeout(timer);cancelAnimationFrame(frame);
     document.removeEventListener('visibilitychange',observe);window.removeEventListener('scroll',reposition,true);
     window.visualViewport?.removeEventListener('resize',reposition);};
 },[session,peer,list,messages,enabled]);
}
