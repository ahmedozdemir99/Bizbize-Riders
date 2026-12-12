import assert from 'node:assert/strict';
import {createApp,hash} from '../src/http';
import type {Database} from '../src/db';
import type {Notifier} from '../src/push';
import {createRidReferenceLoader,parseRidReferences,ridReferenceQuery} from '../src/ridReference';

assert.equal(ridReferenceQuery({query:'  Yamaha Tracer 900  ',topic:'vehicle'}),'Yamaha Tracer 900');
assert.equal(ridReferenceQuery({query:'Hamsili pilav?',topic:'food'}),'Hamsili pilav');
for(const [query,topic,extra] of [
 ['x'],['X'.repeat(121)],['Trabzon','sales'],['merhaba\nözel konuşma'],['merhaba','general',{chatHistory:['private']}],
 ['https://bad.invalid?q=private'],['https://maps.google.com/?q=41.029,39.72'],['41.029,39.72'],['41.1,39.72 mavi'],['41,029 39,72'],
 ['41° 01\' 00" Kuzey 39° 45\' 00" Doğu'],['Maçka enlem:41.1 boylam:39.2'],['41, 39'],['somebody@example.com'],
 ['+90 555 123 45 67'],['WAUZZZ8V0HA000001'],['<script>private</script>']
] as [string,string?,Record<string,unknown>?][]){
 assert.equal(ridReferenceQuery({query,...(topic?{topic}:{}),...extra}),null,query);
}
const manyWords='bir iki üç dört beş altı yedi sekiz dokuz on onbir oniki onüç ondört onbeş onaltı onyedi onsekiz ondokuz yirmi yirmibir';
const pages=[
 {index:4,ns:1,pageid:4,title:'Talk page',extract:'Never displayed'},
 {index:3,ns:0,pageid:3,title:'Araç',extract:manyWords,fullurl:'https://wrong.invalid/private'},
 {index:1,ns:0,pageid:1,title:'<strong>Karadeniz</strong>',extract:'Kısa <a href="https://bad.invalid">giriş</a>.'},
 {index:2,ns:0,pageid:2,title:'Trabzon',extract:'a'.repeat(400)},
 {index:8,ns:0,pageid:8,title:'Fourth valid result',extract:'This is beyond the result cap'},
];
const expected=parseRidReferences({batchcomplete:true,query:{pages}})!;
assert.deepEqual(expected.map(article=>article.title),['Karadeniz','Trabzon','Araç']);
assert.deepEqual(expected.map(article=>article.url),['1','2','3'].map(id=>'https://tr.wikipedia.org/?curid='+id));
assert.equal(expected[0].excerpt,'Kısa giriş.');
assert.equal(expected[1].excerpt,'');
assert(expected[2].excerpt.endsWith('…'));
assert.equal(expected[2].excerpt.split(' ').length,18);
assert(expected.every(a=>a.source==='Türkçe Vikipedi'&&a.licenseUrl==='https://creativecommons.org/licenses/by-sa/4.0/'&&a.excerptKind==='Kısaltılmış giriş alıntısı'));
assert.deepEqual(parseRidReferences({batchcomplete:true}),[]);
assert.equal(parseRidReferences({error:{code:'maxlag'}}),null);
let issued=0;
const load=createRidReferenceLoader(async (input,options)=>{
 issued++;
 const url=new URL(String(input));
 assert.equal(url.origin,'https://tr.wikipedia.org');
 assert.equal(url.pathname,'/w/api.php');
 assert.equal(url.searchParams.get('gsrsearch'),'Yamaha Tracer 900');
 assert.equal(url.searchParams.get('gsrlimit'),'3');
 assert.equal(url.searchParams.get('gsrnamespace'),'0');
 assert.equal(url.searchParams.get('exintro'),'1');
 assert.equal(url.searchParams.get('explaintext'),'1');
 assert(!url.searchParams.has('topic'));
 assert.equal(options?.redirect,'error');
 assert.equal(options?.credentials,'omit');
 assert(options?.signal instanceof AbortSignal);
 const headers=new Headers(options?.headers);
 assert.equal(headers.get('authorization'),null);
 assert.equal(headers.get('cookie'),null);
 assert.match(headers.get('user-agent')||'',/^BizBizeRiders-Rid/);
 return Response.json({batchcomplete:true,query:{pages}});
});
assert.deepEqual(await load('Yamaha Tracer 900'),expected);
assert.equal(await load('41.01,39.72'),null);
assert.equal(issued,1);
assert.equal(await createRidReferenceLoader(async()=>new Response('X'.repeat(50*1024),{headers:{'content-type':'application/json'}}))('Trabzon'),null);
assert.equal(await createRidReferenceLoader(async()=>Response.json({error:{code:'maxlag'}}))('Trabzon'),null);
assert.deepEqual(await createRidReferenceLoader(async()=>Response.json({batchcomplete:true}))('Trabzon'),[]);

const uid='b6849aa1-cd90-44d0-9095-14fe66e5298e',token='12'.repeat(32),tokenHash=await hash(token);
const limits=new Map<string,number>();
let lookupCount=0;
const db:Database={async query(sql,args=[]){
 if(sql.includes('from riders.sessions'))return args[0]===tokenHash?[{id:uid,name:'Synthetic',smoke_group:null}]:[];
 if(sql.includes('riders.rate_limits')){
  const label=String(args[0]),count=(limits.get(label)||0)+1;
  limits.set(label,count);
  return count<=Number(args[1])?[{count}]:[];
 }
 throw Error('unexpected database operation');
}};
const notifier:Notifier={status:{androidReady:false},async request(){throw Error('unused');},async drain(){}};
const handler=createApp(db,{inviteSigningKey:'synthetic-fixture-key-not-used',origins:['https://riders.test']},notifier,null,undefined,async query=>{
 lookupCount++;
 if(query==='provider unavailable')return null;
 if(query==='no matches')return [];
 assert.equal(query,'Yamaha Tracer 900');
 return expected;
});
const post=(body:Record<string,unknown>,bearer:string|null=token,origin='https://riders.test')=>handler(new Request('https://riders-api.test/v1/rid/reference',{
 method:'POST',headers:{origin,'content-type':'application/json',...(bearer?{authorization:'Bearer '+bearer}:{})},body:JSON.stringify(body)
}),{waitUntil(){throw Error('unexpected background work');}});
assert.equal((await post({query:'Yamaha Tracer 900'},null)).status,401);
assert.equal((await post({query:'Yamaha Tracer 900'},token,'https://attacker.test')).status,403);
assert.equal((await post({query:'Yamaha Tracer 900',coordinates:'41.02,39.72'})).status,400);
assert.equal(lookupCount,0);
const valid=await post({query:'Yamaha Tracer 900',topic:'vehicle'});
assert.equal(valid.status,200);
assert.equal(valid.headers.get('cache-control'),'no-store');
assert.deepEqual(await valid.json(),{articles:expected,kind:'encyclopedic'});
assert.deepEqual(await (await post({query:'no matches'})).json(),{articles:[],kind:'encyclopedic'});
const unavailable=await post({query:'provider unavailable'});
assert.equal(unavailable.status,503);
assert.deepEqual(await unavailable.json(),{error:'rid_reference_unavailable'});
for(let i=0;i<5;i++)assert.equal((await post({query:'Yamaha Tracer 900'})).status,200);
assert.equal((await post({query:'Yamaha Tracer 900'})).status,429);
assert.equal(lookupCount,8);
assert.equal(limits.get('rid-reference:global'),8);
console.log('PASS: authorized, rate-limited Turkish Wikipedia lookup; fixed provider, private fields/coordinates blocked, capped attributed plain intros and no provider errors leaked.');
