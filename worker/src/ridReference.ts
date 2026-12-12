const origin='https://tr.wikipedia.org';
const licenseUrl='https://creativecommons.org/licenses/by-sa/4.0/';
const identification='BizBizeRiders-Rid/1.0 (https://github.com/ahmedozdemir99/Bizbize-Riders/issues)';
const topics=new Set(['vehicle','food','general','local','music']);
const maxBytes=48*1024;
export type RidReferenceArticle={title:string;url:string;excerpt:string;source:'Türkçe Vikipedi';license:'CC BY-SA 4.0';licenseUrl:string;excerptKind:'Kısaltılmış giriş alıntısı'};
export type RidReferenceLoader=(query:string)=>Promise<RidReferenceArticle[]|null>;

export function ridReferenceQuery(body:Record<string,unknown>):string|null {
  if(Object.keys(body).some(key=>key!=='query'&&key!=='topic')||
    (body.topic!==undefined&&(typeof body.topic!=='string'||!topics.has(body.topic))))return null;
  const raw=body.query;
  if(typeof raw!=='string'||/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(raw))return null;
  const query=raw.normalize('NFKC').trim();
  if(Array.from(query).length<2||Array.from(query).length>120||
    /[@<>]|(?:https?:\/\/|www\.)|(?:\b(?:lat(?:itude)?|lng|lon(?:gitude)?)\p{Z}*[=:])|(?:\b(?:enlem|boylam)\p{Z}*[=:])/iu.test(query)||
    /(?:[+-]?\d{1,3}[.,]\d+)(?:\s*[,;/|]\s*)(?:[+-]?\d{1,3}[.,]\d+)/u.test(query)||
    /(?:[+-]?\d{1,3}[.,]\d{2,})\s+(?:[+-]?\d{1,3}[.,]\d{2,})|\d{1,3}\s*°/u.test(query)||
    /^\s*[+-]?\d{1,3}\s*[,;]\s*[+-]?\d{1,3}\s*$/.test(query)||
    /(?:\+?\d[\s().-]*){9,}|\b[A-HJ-NPR-Z0-9]{17}\b/i.test(query))return null;
  // Plain search keywords only; do not forward URL or MediaWiki advanced
  // search syntax (including operators, filters or regex).
  const terms=query.replace(/[^\p{L}\p{M}\p{N}\s.'’\-]/gu,' ').replace(/\s+/g,' ').trim();
  return Array.from(terms).length>=2&&/[\p{L}\p{N}]/u.test(terms)?terms:null;
}

function cleanText(value:unknown) {
  return typeof value==='string' ? value.replace(/<[^>]*>/g,'').replace(/[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim() : '';
}
function shortExtract(value:unknown):string {
  const plain=cleanText(value);
  const words=plain.split(/\s+/);
  let result='';
  for(const word of words.slice(0,18)){
    const next=result?result+' '+word:word;
    if(Array.from(next).length>149)break;
    result=next;
  }
  if(!result)return '';
  return result===plain?result:result+'…';
}

export function parseRidReferences(data:unknown):RidReferenceArticle[]|null {
  if(!data || typeof data!=='object' || Array.isArray(data))return null;
  const payload=data as {error?:unknown;batchcomplete?:unknown;query?:{pages?:unknown}};
  if(payload.error)return null;
  const pages=payload.query?.pages;
  if(!Array.isArray(pages))return payload.batchcomplete===true&&!payload.query?[]:null;
  if(pages.length>20)return null;
  const rows:RidReferenceArticle[]=[];
  const seen=new Set<number>();
  const ordered=pages.slice().sort((a,b)=>(Number(a?.index)||999)-(Number(b?.index)||999));
  for(const page of ordered){
    if(page?.ns!==0||!Number.isSafeInteger(page.pageid)||page.pageid<=0||page.missing||page.invalid||seen.has(page.pageid))continue;
    const title=Array.from(cleanText(page.title)).slice(0,120).join('');
    if(!title)continue;
    seen.add(page.pageid);
    // The numerical page ID is from a validated namespace-0 result. Build our
    // own publisher link instead of forwarding external URLs from wiki content.
    rows.push({title,url:origin+'/?curid='+page.pageid,excerpt:shortExtract(page.extract),source:'Türkçe Vikipedi',
      license:'CC BY-SA 4.0',licenseUrl,excerptKind:'Kısaltılmış giriş alıntısı'});
    if(rows.length===3)break;
  }
  return rows;
}

export function createRidReferenceLoader(fetcher:typeof fetch=fetch):RidReferenceLoader {
  return async query=>{
    // Defensive check at the provider boundary too, in case another route
    // reuses this loader. No query content is cached or logged.
    const terms=ridReferenceQuery({query});
    if(!terms)return null;
    const endpoint=new URL(origin+'/w/api.php');
    endpoint.search=new URLSearchParams({
      action:'query',generator:'search',gsrsearch:terms,gsrnamespace:'0',gsrlimit:'3',
      prop:'extracts',exintro:'1',explaintext:'1',exchars:'175',exlimit:'3',format:'json',formatversion:'2',maxlag:'5',
    }).toString();
    try {
      const result=await fetcher(endpoint.href,{
        method:'GET',redirect:'error',credentials:'omit',
        headers:{accept:'application/json','user-agent':identification,'api-user-agent':identification},
        signal:AbortSignal.timeout(3200),
      });
      if(!result.ok||!result.body||Number(result.headers.get('content-length')||0)>maxBytes||
        result.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return null;
      const reader=result.body.getReader();
      const decoder=new TextDecoder('utf-8',{fatal:true});
      let bytes=0,raw='';
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        bytes+=value.length;
        if(bytes>maxBytes){await reader.cancel().catch(()=>{});return null;}
        raw+=decoder.decode(value,{stream:true});
      }
      return parseRidReferences(JSON.parse(raw+decoder.decode()));
    } catch {
      return null;
    }
  };
}

export const loadRidReference=createRidReferenceLoader();
