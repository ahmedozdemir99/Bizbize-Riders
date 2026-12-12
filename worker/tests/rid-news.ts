import assert from 'node:assert/strict';
import {createApp,hash} from '../src/http';
import type {Database} from '../src/db';
import type {Notifier} from '../src/push';
import {createRidNewsLoader,isRidNewsSection,readRidHeadlines,ridNewsFeeds} from '../src/ridNews';

const now=Date.parse('2026-12-12T22:41:00Z');
const date='Sat, 12 Dec 2026 23:48:00 +0300';
const hourEarlier='Sat, 12 Dec 2026 22:48:00 +0300';
const host='https://www.trthaber.com';
const article=(number:number)=>host+'/haber/gundem/test-baslik-'+number+'.html';
const item=(url:string,title:string,publishedAt=date,desc='')=>`<item><guid>not used</guid><pubDate>${publishedAt}</pubDate><title>${title}</title><description><![CDATA[${desc}]]></description><media:content url="https://not-a-news.example/abc?key=we-ignore"/><link>${url}</link></item>`;
const rss=(items:string)=>`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:media="urn:fixture"><channel><title>Publisher header</title>${items}</channel></rss>`;
const deceptive=`PRIVATE BODY <item><title>Fake nested title</title><link>${article(300)}</link><pubDate>${date}</pubDate></item>`;
const xml=rss([
 item(article(111)+'?tracking=secret&amp;k=1#ignore','Trafik &amp; hava &#x2014; &quot;Trabzon&quot;',hourEarlier,deceptive),
 item(article(222),'<![CDATA[İkinci haber]]>'),
 item(article(111),'Duplicate URL'),
 item('https://www.trthaber.com.evil.test/haber/gundem/fake-333.html','Wrong host'),
 item('https://www.trthaber.com@evil.test/haber/gundem/fake-333.html','Userinfo'),
 item('https://user:pass@www.trthaber.com/haber/gundem/fake-333.html','Userinfo same publisher'),
 item('http://www.trthaber.com/haber/gundem/fake-333.html','Unencrypted'),
 item(host+'/redir?url=https://bad.test','Nonarticle'),
 item(article(456),'Bad date','tomorrow afternoon'),
 item(article(657),'Future item','Fri, 20 Mar 2027 09:00:00 +0300'),
].join(''));
const expected=[
 {title:'İkinci haber',url:article(222),publishedAt:'2026-12-12T20:48:00.000Z',source:'TRT Haber'},
 {title:'Trafik & hava — "Trabzon"',url:article(111),publishedAt:'2026-12-12T19:48:00.000Z',source:'TRT Haber'}
];
assert.deepEqual(readRidHeadlines(xml,now),expected);
assert.deepEqual(readRidHeadlines('<!DOCTYPE rss [<!ENTITY external SYSTEM "file:///private">]>'+xml,now),[]);
assert.deepEqual(readRidHeadlines('<html>'+xml+'</html>',now),[]);
assert.equal(readRidHeadlines(rss(Array.from({length:60},(_,i)=>item(article(i),`Fixture ${i}`)).join('')),now).length,6);
assert(!isRidNewsSection('__proto__'));
assert(!isRidNewsSection('constructor'));

const news={value:xml,code:200,mime:'application/rss+xml; charset=utf-8'};
let virtualNow=now;
const calls:Array<{url:string;method?:string;headers?:Headers;signal?:AbortSignal|null;redirect?:RequestRedirect;credentials?:RequestCredentials}>=[];
const fetchStub:typeof fetch=async(input,init)=>{
  calls.push({url:String(input),method:init?.method,headers:new Headers(init?.headers),signal:init?.signal,redirect:init?.redirect,credentials:init?.credentials});
  return new Response(news.value,{status:news.code,headers:{'content-type':news.mime}});
};
const load=createRidNewsLoader(fetchStub,()=>virtualNow);
const [first,second]=await Promise.all([load('gundem'),load('gundem')]);
assert.deepEqual(first,expected);assert.deepEqual(second,expected);
assert.equal(calls.length,1,'coalesce parallel public-source requests in a single isolate');
for(const section of Object.keys(ridNewsFeeds).filter(isRidNewsSection))assert.deepEqual(await load(section),expected);
assert.deepEqual(calls.map(call=>call.url).sort(),Object.values(ridNewsFeeds).map(file=>host+'/'+file).sort());
assert(calls.every(call=>call.headers?.get('authorization')===null&&call.headers?.get('cookie')===null&&
  call.signal instanceof AbortSignal&&call.method==='GET'&&call.credentials==='omit'&&call.redirect==='error'));
virtualNow+=120_001;
news.code=502;
assert.equal(await load('gundem'),null);
assert.equal(await load('gundem'),null);
assert.equal(calls.length,7,'short failure cooldown prevents upstream request storms');
virtualNow+=15_001;
news.code=200;
assert.deepEqual(await load('gundem'),expected);
assert.equal(calls.length,8);
assert.equal(await createRidNewsLoader(async()=>new Response('X'.repeat(512*1024+1),{headers:{'content-type':'application/xml'}}))('gundem'),null);
assert.equal(await createRidNewsLoader(async()=>new Response(xml,{headers:{'content-type':'text/html'}}))('gundem'),null);
assert.equal(await createRidNewsLoader(async()=>{throw Error('Sensitive upstream error');})('gundem'),null);

const uid='fdf70416-d028-41df-a487-3976ce19bc85',token='11'.repeat(32),tokenHash=await hash(token);
let rate=0, invocations=0;
const db:Database={async query(sql,values=[]){
  if(sql.includes('from riders.sessions'))return values[0]===tokenHash?[{id:uid,name:'Synthetic',smoke_group:null}]:[];
  if(sql.includes('riders.rate_limits')){
    assert.deepEqual(values,['rid-news:'+uid,12]);rate++;return rate<=12?[{count:rate}]:[];
  }
  throw Error('unexpected query');
}};
const notifier:Notifier={status:{androidReady:false},async request(){throw Error('unexpected notify');},async drain(){}};
const handler=createApp(db,{inviteSigningKey:'synthetic-fixture-signing-secret',origins:['https://riders.test']},notifier,null,async section=>{
  invocations++;
  assert(isRidNewsSection(section));
  return section==='teknoloji'?null:expected as Awaited<ReturnType<typeof load>>;
});
const get=(query='',bearer:string|null=token,origin='https://riders.test')=>handler(new Request('https://example.invalid/v1/rid/news'+query,{
  headers:{origin,...(bearer?{authorization:'Bearer '+bearer}:{})}
}),{waitUntil(){throw Error('unexpected background process');}});
assert.equal((await get('?section=gundem',null)).status,401);
assert.equal((await get('?section=gundem',token,'https://bad.test')).status,403);
assert.equal((await get('?section=https://bad.test/?q=private')).status,400);
assert.equal((await get('?section=__proto__')).status,400);
assert.equal(invocations,0);
const response=await get();
assert.equal(response.status,200);
assert.equal(response.headers.get('cache-control'),'no-store');
assert.deepEqual(await response.json(),{headlines:expected});
const unavailable=await get('?section=teknoloji&private-text=must-not-be-forwarded');
assert.equal(unavailable.status,503);
assert.deepEqual(await unavailable.json(),{error:'rid_news_unavailable'});
for(let i=0;i<10;i++)assert.equal((await get('?section=spor')).status,200);
assert.equal((await get('?section=spor')).status,429);
assert.equal(invocations,12);
console.log('PASS: fixed TRT feeds, bounded RSS and plain headlines only; publisher link/date validation, coalescing and TTL, authenticated/capped Worker route, no user data forwarded or upstream errors exposed.');
