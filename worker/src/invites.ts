const utf8=new TextEncoder();
const r=/^r1\.([1-9][0-9]{9})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const s=/^s1\.([1-9][0-9]{9})\.([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;
const maxLifetime=86400, smokeLifetime=900;
export type Invite={digest:string;expiresAt:string;smokeGroup:string|null;};
function encode(value:Uint8Array){return btoa(String.fromCharCode(...value)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');}
function decode(value:string){return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}
async function signingKey(secret:string,usage:KeyUsage) {
  if(secret.length<24)throw Error('invite_signing_not_configured');
  return crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,[usage]);
}
export async function verifyInvite(token:unknown,secret:string,now=Date.now()):Promise<Invite|null> {
  if(typeof token!=='string'||token.length>128)return null;
  const normal=r.exec(token), smoke=normal?null:s.exec(token);
  const match=normal||smoke;
  if(!match)return null;
  const exp=Number(match[1]), age=exp-Math.floor(now/1000), jti=normal?normal[2]:smoke![3], sig=normal?normal[3]:smoke![4];
  if(age<=0||age>(normal?maxLifetime:smokeLifetime))return null;
  const mac=decode(sig);
  // Enforce canonical unpadded base64url: reject multiple spellings of one identifier.
  if(encode(mac)!==sig||encode(decode(jti))!==jti)return null;
  const data=token.slice(0,-44);
  if(!await crypto.subtle.verify('HMAC',await signingKey(secret,'verify'),mac,utf8.encode(data)))return null;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(token.slice(0,2)+':'+jti))),v=>v.toString(16).padStart(2,'0')).join('');
  return {digest,expiresAt:new Date(exp*1000).toISOString(),smokeGroup:smoke?.[2]??null};
}
// Only for local administrator tooling and tests; no public signing endpoint.
export async function mintInvite(secret:string,expiresAt:number,smokeGroup:string|null=null) {
  const jti=encode(crypto.getRandomValues(new Uint8Array(16)));
  const exp=Math.floor(expiresAt/1000);
  const data=smokeGroup?`s1.${exp}.${smokeGroup}.${jti}`:`r1.${exp}.${jti}`;
  const signature=await crypto.subtle.sign('HMAC',await signingKey(secret,'sign'),utf8.encode(data));
  return data+'.'+encode(new Uint8Array(signature));
}
