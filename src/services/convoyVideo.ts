import {convoyCameraConstraints,switchPilotCamera,type CameraFacing} from './pilotCamera';
import {api, PilotError, type Session} from './pilot';

export type VideoMember={id:string;name:string;slot:string};
type Wire={description:RTCSessionDescriptionInit}|{candidate:RTCIceCandidateInit};
type Signal={seq:number;fromId:string;data:Wire};
type Poll={members:VideoMember[];signals:Signal[]};
type Other={pc:RTCPeerConnection;pending:RTCIceCandidateInit[];remote:MediaStream;send:Promise<void>;disconnectedAt?:number;openedAt:number};
type Events={roster:(members:VideoMember[])=>void;stream:(id:string,stream:MediaStream|null)=>void;status:(text:string)=>void;ended:()=>void};

export const convoyVideoLimit=4;
export const convoyVideoBase=(group:string)=>'/ride-groups/'+encodeURIComponent(group)+'/video';
export const convoyVideoSeat=(members:VideoMember[],self:string)=>[...members].sort((a,b)=>Number(b.id===self)-Number(a.id===self)||a.slot.localeCompare(b.slot)||a.id.localeCompare(b.id)).slice(0,convoyVideoLimit);
export function createConvoyVideo(group:string,session:Session,local:MediaStream,config:RTCConfiguration,events:Events,seat:string) {
 const base=convoyVideoBase(group);
 const others=new Map<string,Other>(), inflight=new AbortController();
 let running=true,cursor=0,timer:ReturnType<typeof setTimeout>|undefined, failed=0;
 const remove=(id:string)=>{
   const other=others.get(id);if(!other)return;
   others.delete(id); other.pc.close(); events.stream(id,null);
 };
 function stop(){
   if(!running)return;
   running=false;clearTimeout(timer);inflight.abort();
   for(const id of others.keys())remove(id);
   for(const track of local.getTracks())track.stop();
   void api(base+'/leave',session,'POST',{seat}).catch(()=>{});
 }
 function transmit(id:string,other:Other,kind:'offer'|'answer'|'ice',data:Wire){
   const body={to:id,seat,kind,nonce:crypto.randomUUID(),...data};
   other.send=other.send.then(async()=>{
     if(!running||others.get(id)!==other)return;
     try{await api(base+'/signal',session,'POST',body,inflight.signal);}
     catch(error){
       if(!running||others.get(id)!==other||error instanceof PilotError)return;
       await api(base+'/signal',session,'POST',body,inflight.signal).catch(()=>{});
     }
   }).catch(()=>{});
 }
 function add(id:string){
   const pc=new RTCPeerConnection(config);
   const other:Other={pc,pending:[],remote:new MediaStream(),send:Promise.resolve(),openedAt:Date.now()};
   others.set(id,other);
   for(const track of local.getTracks())pc.addTrack(track,local);
   pc.onicecandidate=event=>{if(event.candidate)transmit(id,other,'ice',{candidate:event.candidate.toJSON()});};
   pc.ontrack=event=>{
     if(!running||others.get(id)!==other)return;
     if(!other.remote.getTracks().some(t=>t.id===event.track.id))other.remote.addTrack(event.track);
     events.stream(id,other.remote);
   };
   pc.onconnectionstatechange=()=>{
     if(!running||others.get(id)!==other)return;
     if(pc.connectionState==='failed'||pc.connectionState==='disconnected')other.disconnectedAt??=Date.now();
     if(pc.connectionState==='connected')other.disconnectedAt=undefined;
   };
   if(seat<id)void (async()=>{
     await pc.setLocalDescription(await pc.createOffer());
     if(pc.localDescription)transmit(id,other,'offer',{description:pc.localDescription.toJSON()});
   })().catch(()=>{if(running)events.status('Bir katılımcının görüntüsü bağlanamadı.');});
   return other;
 }
 async function receive(signal:Signal, allowed:Set<string>){
   if(!allowed.has(signal.fromId)||signal.fromId===seat)return;
   const other=others.get(signal.fromId);
   if(!other)return;
   const {pc}=other;
   if('description' in signal.data){
     const d=signal.data.description;
     if((d.type==='offer'&&!(signal.fromId<seat))||(d.type==='answer'&&!(seat<signal.fromId)))return;
     if(pc.remoteDescription)return; // A fresh seat ID is required to renegotiate.
     await pc.setRemoteDescription(d);
     for(const candidate of other.pending.splice(0))await pc.addIceCandidate(candidate).catch(()=>{});
     if(d.type==='offer'){
       await pc.setLocalDescription(await pc.createAnswer());
       if(pc.localDescription)transmit(signal.fromId,other,'answer',{description:pc.localDescription.toJSON()});
     }
   }else if('candidate' in signal.data){
     if(pc.remoteDescription)await pc.addIceCandidate(signal.data.candidate).catch(()=>{});
     else if(other.pending.length<100)other.pending.push(signal.data.candidate);
   }
 }
 async function poll(){
   if(!running)return;
   try{
     const result=await api<Poll>(base+'/poll',session,'POST',{seat,after:cursor},inflight.signal);
     if(!running)return;
     failed=0;
     const members=convoyVideoSeat(result.members,seat);
     if(!members.some(m=>m.id===seat)){stop();events.ended();return;}
     events.roster(members);
     const allowed=new Set(members.filter(m=>m.id!==seat).map(m=>m.id));
     for(const id of others.keys())if(!allowed.has(id))remove(id);
     for(const id of allowed)if(!others.has(id))add(id);
     for(const signal of result.signals){
       if(!running)return;
       await receive(signal,allowed).catch(()=>{});
       cursor=Math.max(cursor,Number(signal.seq));
     }
     if([...others.values()].some(p=>p.disconnectedAt&&Date.now()-p.disconnectedAt>9000 ||
       p.pc.connectionState!=='connected'&&Date.now()-p.openedAt>18000))
       events.status('Bazı katılımcılara bağlantı kurulamadı. Başka bir ağla veya tekrar katılarak deneyin.');
     else events.status(members.length===1?'Katılımcı bekleniyor…':'Görüntülü görüşme');
   }catch(error){
     if(!running)return;
     if(error instanceof PilotError&&[401,403,404].includes(error.status)){stop();events.ended();return;}
     if(++failed>=3){stop();events.ended();return;}
     events.status('Bağlantı yeniden kuruluyor…');
   }
   if(running)timer=setTimeout(poll,2400);
 }
 void poll();
 return {stop,flip:(target:CameraFacing)=>switchPilotCamera(local,target,
   ()=>[...others.values()].map(other=>other.pc),()=>running,convoyCameraConstraints),
   preview:()=>new MediaStream(local.getTracks())};
}
