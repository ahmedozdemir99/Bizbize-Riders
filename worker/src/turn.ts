import {parseCloudflareIceServers,type RiderTurnResponse} from '../../shared/ridersTurn';

type TurnEnv={RIDERS_TURN_ENABLED?:string;TURN_KEY_ID?:string;TURN_KEY_API_TOKEN?:string};
export type TurnIssuer=()=>Promise<RiderTurnResponse>;
const ttl=3600;
const maxBody=16384;
export const noTurnCredentials=():RiderTurnResponse=>({iceServers:[],expiresIn:0});

export function createTurnIssuer(env:TurnEnv,request=fetch):TurnIssuer|null {
  const {RIDERS_TURN_ENABLED,TURN_KEY_ID:id,TURN_KEY_API_TOKEN:key}=env;
  if(RIDERS_TURN_ENABLED!=='true'||!id||!key||!/^[a-f0-9]{32}$/.test(id)||!/^[A-Za-z0-9_+/-]{32,512}={0,2}$/.test(key))return null;
  const endpoint=`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`;
  return async()=>{
    try {
      const response=await request(endpoint,{method:'POST',redirect:'error',cache:'no-store',
        headers:{authorization:'Bearer '+key,'content-type':'application/json'},
        body:JSON.stringify({ttl}),signal:AbortSignal.timeout(2200)});
      if(!response.ok||Number(response.headers.get('content-length')||0)>maxBody||!response.body)return noTurnCredentials();
      const reader=response.body.getReader();
      const decoder=new TextDecoder('utf-8',{fatal:true});
      let content='',length=0;
      while(true) {
        const {done,value}=await reader.read();
        if(done)break;
        length+=value.length;
        if(length>maxBody){await reader.cancel().catch(()=>{});return noTurnCredentials();}
        content+=decoder.decode(value,{stream:true});
      }
      const iceServers=parseCloudflareIceServers(JSON.parse(content+decoder.decode())?.iceServers);
      return iceServers.length?{iceServers,expiresIn:ttl}:noTurnCredentials();
    } catch {
      // A provider failure must never block a direct call or disclose its details.
      return noTurnCredentials();
    }
  };
}
