import type {Session} from './pilot';
import {directIceServer,parseCloudflareIceServers,type RiderTurnResponse} from '../../shared/ridersTurn';

type RequestTurn=(session:Session)=>Promise<RiderTurnResponse>;
type Slot={session:Session;iceServers:RTCIceServer[];validUntil:number;ready?:Promise<RTCIceServer[]>};
const direct=():RTCIceServer[]=>[{urls:directIceServer}];
const maxWait=300;
export function createPilotTurnLookup(request:RequestTurn) {
  let slot:Slot|null=null;
  const wait=(session:Session)=>{
    if(slot?.session.token===session.token&&(slot.ready||slot.validUntil>Date.now())) {
      return slot.ready||Promise.resolve(slot.iceServers);
    }
    const next:Slot={session,iceServers:direct(),validUntil:0};
    slot=next;
    next.ready=Promise.resolve().then(()=>request(session)).then(result=>{
      const servers=parseCloudflareIceServers(result?.iceServers);
      const ttl=result?.expiresIn;
      if(!servers.length||!Number.isInteger(ttl)||ttl<60||ttl>3600)return next.iceServers;
      const hasStun=servers.some(server=>server.urls.includes(directIceServer));
      next.iceServers=hasStun?servers:[...direct(),...servers];
      next.validUntil=Date.now()+(ttl-30)*1000; // leave room for negotiation, never persist to disk
      return next.iceServers;
    }).catch(()=>next.iceServers).finally(()=>{
      next.ready=undefined;
      if(!next.validUntil)next.validUntil=Date.now()+60_000;
    });
    return next.ready;
  };
  return {
    clear(session:Session|null){if(!session||slot?.session.token===session.token)slot=null;},
    prefetch(session:Session){void wait(session);},
    async config(session:Session):Promise<RTCConfiguration> {
      const ready=wait(session);
      const iceServers=await new Promise<RTCIceServer[]>(resolve=>{
        const timer=setTimeout(()=>resolve(direct()),maxWait);
        void ready.then(values=>{clearTimeout(timer);resolve(values);});
      });
      return {iceServers};
    },
  };
}
