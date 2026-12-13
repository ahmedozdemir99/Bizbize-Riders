import {validAndroidToken,type PushPayload} from './core.ts';
type FcmCredentials = { project_id:string; client_email:string; private_key:string };
const tokenEndpoint='https://oauth2.googleapis.com/token';
const encoder=new TextEncoder();
// Workers without fetch_redirect_error support manual mode. Never forward credentials.
function base64url(bytes:Uint8Array):string {
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/,'').replace(/\+/g,'-').replace(/\//g,'_');
}
function encode(value:unknown):string {return base64url(encoder.encode(JSON.stringify(value)));}
export function parseFcmCredentials(value:string):FcmCredentials|null {
  if (!value) return null;
  try {
    const obj=JSON.parse(value) as FcmCredentials;
    if (
      typeof obj.project_id!=='string' || typeof obj.client_email!=='string' ||
      !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(obj.project_id) ||
      !/^[a-z0-9._%-]+@[a-z0-9.-]+\.iam\.gserviceaccount\.com$/i.test(obj.client_email) ||
      typeof obj.private_key!=='string' || !obj.private_key.startsWith('-----BEGIN PRIVATE KEY-----')
    ) return null;
    return {project_id:obj.project_id,client_email:obj.client_email,private_key:obj.private_key};
  } catch {return null;}
}
export function buildFcmMessage(token:string,payload:PushPayload,ttl:number) {
  if (!validAndroidToken(token) || !Number.isFinite(ttl) || ttl<=0) throw new Error('invalid_fcm_request');
  const incoming=payload.type==='call' || payload.type==='group-call';
  return { message:{
    token,
    data:Object.fromEntries(Object.entries(payload).filter(([,value])=>value!==undefined).map(([key,value])=>[key,String(value)])),
    android:{ttl:`${Math.ceil(Math.min(ttl,incoming?45:86400))}s`,priority:['message','call','group-call','test'].includes(payload.type)?'high':'normal'}
  }};
}
export function createFcmSender(credentials:FcmCredentials, fetcher=fetch, now=Date.now) {
  let access:{value:string;expires:number}|null=null;
  let pending:Promise<string>|null=null;
  async function refresh() {
    const start=now();
    const raw=credentials.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
    const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
    const iat=Math.floor(start/1000);
    const assertion=encode({alg:'RS256',typ:'JWT'})+'.'+encode({
      iss:credentials.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:tokenEndpoint,iat,exp:iat+3600
    });
    const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(assertion));
    const response=await fetcher(tokenEndpoint,{method:'POST',body:new URLSearchParams({
      grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+base64url(new Uint8Array(signature))
    }),redirect:'manual',signal:AbortSignal.timeout(5000)});
    if (!response.ok) throw new Error('fcm_oauth_failed');
    const data=await response.json();
    if (typeof data.access_token!=='string' || !data.access_token || !Number.isFinite(data.expires_in) || data.expires_in<=0) throw new Error('fcm_oauth_failed');
    access={value:data.access_token,expires:start+Math.min(3600,data.expires_in)*1000};
    return access.value;
  }
  async function getAccess() {
    if(access && access.expires-60000>now()) return access.value;
    return pending??=(refresh().finally(()=>{pending=null;}));
  }
  return async (token:string,payload:PushPayload,ttl:number):Promise<number>=>{
    const send=async (bearer:string) => {
      const remaining=payload.expiresAt===undefined?ttl:Math.min(ttl,Math.ceil((payload.expiresAt-now())/1000));
      if (remaining<=0) return null;
      return await fetcher(`https://fcm.googleapis.com/v1/projects/${credentials.project_id}/messages:send`,{
        method:'POST',headers:{authorization:'Bearer '+bearer,'content-type':'application/json'},
        body:JSON.stringify(buildFcmMessage(token,payload,remaining)),redirect:'manual',signal:AbortSignal.timeout(5000)
      });
    };
    const bearer=await getAccess();let response=await send(bearer);
    if (response?.status===401) { if(access?.value===bearer)access=null;response=await send(await getAccess()); }
    if (!response) return 408;
    if (response.ok) return response.status;
    if (response.type==='opaqueredirect'||(response.status>=300&&response.status<400))return 502;
    const data=await response.json().catch(()=>null);
    const details=data?.error?.details;
    if (Array.isArray(details) && details.some(entry=>entry?.['@type']==='type.googleapis.com/google.firebase.fcm.v1.FcmError'&&entry.errorCode==='UNREGISTERED')) return 410;
    // A wrong project or route must not delete otherwise valid device bindings.
    if ([401,404,410].includes(response.status)) return 503;
    return response.status;
  };
}
