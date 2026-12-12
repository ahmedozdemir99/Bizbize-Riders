// TRT officially publishes these fixed feeds for reuse:
// https://www.trthaber.com/sitene_ekle.html
export const ridNewsFeeds={
  gundem:'gundem_articles.rss',
  turkiye:'turkiye_articles.rss',
  dunya:'dunya_articles.rss',
  ekonomi:'ekonomi_articles.rss',
  spor:'spor_articles.rss',
  teknoloji:'bilim_teknoloji_articles.rss',
} as const;
export type RidNewsSection=keyof typeof ridNewsFeeds;
export type RidHeadline={title:string;url:string;publishedAt:string;source:'TRT Haber'};
export type RidNewsLoader=(section:RidNewsSection)=>Promise<RidHeadline[]|null>;
const publisher='https://www.trthaber.com';
const maxBytes=512*1024, maxItems=6, okayTtl=120_000, failedTtl=15_000;
const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',hellip:'…',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”'};

export function isRidNewsSection(value:unknown):value is RidNewsSection {
  return typeof value==='string' && Object.hasOwn(ridNewsFeeds,value);
}
function text(value:string) {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,10});/gi,(all:string,encoded:string)=>{
    const key=encoded.toLowerCase();
    if(key.startsWith('#')){
      const cp=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
      return cp>0&&cp<=0x10ffff&&(cp<0xd800||cp>0xdfff)?String.fromCodePoint(cp):'';
    }
    return Object.hasOwn(entities,key)?entities[key]:all;
  }).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
}
function publisherArticle(raw:string) {
  try {
    const url=new URL(text(raw));
    if(url.origin!==publisher||url.username||url.password||
      !/^\/haber\/[a-z0-9-]{1,60}\/[a-z0-9-]{1,300}-[0-9]+\.html$/.test(url.pathname))return null;
    url.search='';url.hash='';
    return url.href;
  } catch {return null;}
}

export function readRidHeadlines(xml:string,now=Date.now()):RidHeadline[] {
  if(xml.length>maxBytes||/<!\s*(?:doctype|entity)\b/i.test(xml))return [];
  // A bounded RSS subset, not a DOM or HTML parser. Inspect only item fields
  // at rss/channel/item depth; descriptions/CDATA cannot create fake items.
  const token=/<!\[CDATA\[([\s\S]*?)\]\]>|<!--([\s\S]*?)-->|<\?([\s\S]*?)\?>|<(\/?)([A-Za-z][\w:.-]{0,90})((?:[^"'<>]|"[^"]*"|'[^']*')*)>|([^<]+)/gy;
  const stack:string[]=[];
  const rows:RidHeadline[]=[];
  const seen=new Set<string>();
  type Field='title'|'link'|'pubdate';
  let item:Partial<Record<Field,string>>|null=null, captured:Field|null=null, buffer='', invalidField=false, cursor=0;
  while(cursor<xml.length&&rows.length<maxItems){
    token.lastIndex=cursor;
    const part=token.exec(xml);
    if(!part)return [];
    cursor=token.lastIndex;
    if(part[5]) {
      const tag=part[5].toLowerCase(), closing=part[4]==='/', selfClosing=/\/\s*$/.test(part[6]);
      if(closing){
        if(stack.at(-1)!==tag) return [];
        if(captured&&stack.length===4&&tag===captured&&item){
          if(!invalidField&&item[captured]===undefined)item[captured]=buffer;
          captured=null;buffer='';invalidField=false;
        }
        if(tag==='item'&&stack.length===3&&item){
          const title=text(item.title??'').replace(/<[^>]*>/g,'').replace(/[<>]/g,'').trim();
          const url=publisherArticle(item.link??'');
          const published=Date.parse(text(item.pubdate??''));
          if(title&&url&&!seen.has(url)&&Number.isFinite(published)&&published<=now+15*60_000&&published>0){
            seen.add(url);
            rows.push({title:Array.from(title).slice(0,180).join(''),url,publishedAt:new Date(published).toISOString(),source:'TRT Haber'});
          }
          item=null;
        }
        stack.pop();
      }else if(!selfClosing){
        if(stack.length>=24)return [];
        if(captured)invalidField=true;
        if(tag==='item'&&stack.join('/')==='rss/channel')item={};
        if(item&&stack.length===3&&['title','link','pubdate'].includes(tag)){captured=tag as Field;buffer='';invalidField=false;}
        stack.push(tag);
      }else if(captured)invalidField=true;
    }else if(captured&&stack.length===4){
      const value=part[1]??part[7]??'';
      if(buffer.length+value.length>2048)invalidField=true;
      else buffer+=value;
    }
  }
  return rows.sort((lhs,rhs)=>rhs.publishedAt.localeCompare(lhs.publishedAt));
}

async function fetchHeadlines(section:RidNewsSection,fetcher:typeof fetch,now:()=>number):Promise<RidHeadline[]|null> {
  try {
    const result=await fetcher(publisher+'/'+ridNewsFeeds[section],{
      method:'GET',redirect:'error',credentials:'omit',
      headers:{accept:'application/rss+xml, application/xml;q=0.9, text/xml;q=0.8'},
      signal:AbortSignal.timeout(2800),
    });
    const type=result.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if(!result.ok||!result.body||!['application/rss+xml','application/xml','text/xml'].includes(type??'')||
      Number(result.headers.get('content-length')||0)>maxBytes)return null;
    const reader=result.body.getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let bytes=0,xml='';
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.length;
      if(bytes>maxBytes){await reader.cancel().catch(()=>{});return null;}
      xml+=decoder.decode(value,{stream:true});
    }
    const rows=readRidHeadlines(xml+decoder.decode(),now());
    return rows.length?rows:null;
  } catch {
    // Never relay upstream errors/raw data, or log provider and connection internals.
    return null;
  }
}

export function createRidNewsLoader(fetcher:typeof fetch=fetch,now=Date.now):RidNewsLoader {
  const cached=new Map<RidNewsSection,{rows:RidHeadline[]|null;until:number}>();
  const requests=new Map<RidNewsSection,Promise<RidHeadline[]|null>>();
  return async section=>{
    if(!isRidNewsSection(section))return null;
    const existing=cached.get(section);
    if(existing&&existing.until>now())return existing.rows;
    const pending=requests.get(section);
    if(pending)return pending;
    const load=fetchHeadlines(section,fetcher,now).then(rows=>{
      cached.set(section,{rows,until:now()+(rows?okayTtl:failedTtl)});
      return rows;
    }).finally(()=>requests.delete(section));
    requests.set(section,load);
    return load;
  };
}

export const loadRidNews=createRidNewsLoader();
