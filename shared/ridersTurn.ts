// Only Cloudflare's documented ICE endpoints. Shared validation protects both
// the broker's provider boundary and the client's RTCPeerConnection boundary.
const stunUrls=new Set(['stun:stun.cloudflare.com:3478','stun:stun.cloudflare.com:443']);
const relayUrls=new Set([
  'turn:turn.cloudflare.com:3478?transport=udp',
  'turn:turn.cloudflare.com:3478?transport=tcp',
  'turns:turn.cloudflare.com:5349?transport=tcp',
  'turn:turn.cloudflare.com:443?transport=udp',
  'turn:turn.cloudflare.com:80?transport=tcp',
  'turns:turn.cloudflare.com:443?transport=tcp',
]);
type Stun={urls:string[];username?:never;credential?:never};
type Relay={urls:string[];username:string;credential:string};
export type RiderIceServer=Stun|Relay;
export type RiderTurnResponse={iceServers:RiderIceServer[];expiresIn:number};
export const directIceServer='stun:stun.cloudflare.com:3478';
function usableKey(value:unknown):value is string {
  return typeof value==='string' && /^[\x21-\x7e]{1,512}$/.test(value);
}
export function parseCloudflareIceServers(input:unknown):RiderIceServer[] {
  if (!Array.isArray(input) || input.length>8) return [];
  const result:RiderIceServer[]=[];
  let foundRelay=false;
  const seen=new Set<string>();
  for (const row of input) {
    if (!row || typeof row!=='object' || Array.isArray(row)) continue;
    const raw=typeof row.urls==='string'?[row.urls]:row.urls;
    if (!Array.isArray(raw) || raw.length===0 || raw.length>12)continue;
    const urls=Array.from(new Set(raw.filter((url):url is string=>typeof url==='string')));
    const stun=urls.filter(url=>stunUrls.has(url)&&!seen.has(url));
    if(stun.length){stun.forEach(url=>seen.add(url));result.push({urls:stun});}
    const relays=urls.filter(url=>relayUrls.has(url)&&!seen.has(url));
    if(relays.length&&usableKey(row.username)&&usableKey(row.credential)){
      relays.forEach(url=>seen.add(url));
      result.push({urls:relays,username:row.username,credential:row.credential});
      foundRelay=true;
    }
  }
  return foundRelay?result:[];
}
