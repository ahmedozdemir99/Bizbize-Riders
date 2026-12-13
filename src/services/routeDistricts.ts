export type RoutePair=[number,number];
type Box=[number,number,number,number];
type EncodedDistrict=[number,string,Box,number[][][]];
type District={id:number;name:string;bounds:Box;polygons:number[][][]};
export type DistrictPass={id:number|null;name:string;from:number;to:number};
const URL=import.meta.env?.MODE==='android'?'/maps/tr-districts-v1.json':'/maps/tr-districts-v1.json.gz';
const SCALE=100_000,TILE=50_000;
type Index={tiles:Map<string,District[]>};
let pending:Promise<Index>|undefined;
const tile=(x:number,y:number)=>x+':'+y;

async function load():Promise<Index>{
 const response=await fetch(URL,{credentials:'omit'});
 if(!response.ok)throw new Error('District boundary data unavailable');
 const raw=await response.arrayBuffer();
 const bytes=new Uint8Array(raw,0,Math.min(2,raw.byteLength));
 const json=bytes[0]===31&&bytes[1]===139?
   await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json():
   JSON.parse(new TextDecoder().decode(raw));
 if(!Array.isArray(json)||!json.length)throw new Error('Malformed district boundary data');
 const tiles=new Map<string,District[]>();
 for(const [id,name,bounds,polygons] of json as EncodedDistrict[]){
  const district={id,name,bounds,polygons:polygons.map(p=>p.map(r=>{
   const coords:number[]=[];
   let x=0,y=0;
   for(let i=0;i<r.length;i+=2){x+=r[i];y+=r[i+1];coords.push(x,y);}
   return coords;
  }))};
  for(let x=Math.floor(bounds[0]/TILE);x<=Math.floor(bounds[2]/TILE);x++){
   for(let y=Math.floor(bounds[1]/TILE);y<=Math.floor(bounds[3]/TILE);y++){
    const key=tile(x,y),list=tiles.get(key)??[];
    list.push(district);tiles.set(key,list);
   }
  }
 }
 return{tiles};
}
const districtIndex=()=>pending??=(load().catch(e=>{pending=undefined;throw e;}));
function ringContains(r:number[],x:number,y:number):boolean{
 let inside=false;
 for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
  if((r[i+1]>y)!==(r[j+1]>y)&&x<(r[j]-r[i])*(y-r[i+1])/(r[j+1]-r[i+1])+r[i])inside=!inside;
 }
 return inside;
}
function districtFor(index:Index,point:RoutePair,previous?:District):District|undefined{
 const x=point[0]*SCALE,y=point[1]*SCALE;
 const candidates=index.tiles.get(tile(Math.floor(x/TILE),Math.floor(y/TILE)))??[];
 const contains=(d:District)=>x>=d.bounds[0]&&y>=d.bounds[1]&&x<=d.bounds[2]&&y<=d.bounds[3]&&
    d.polygons.some(p=>ringContains(p[0],x,y)&&!p.slice(1).some(h=>ringContains(h,x,y)));
 return previous&&contains(previous)?previous:candidates.find(contains);
}

/** Trace the route geometry rather than the straight line between towns. Distances are along the route. */
export async function traceDistricts(cumulative:number[],positionAt:(km:number)=>RoutePair,signal:AbortSignal):Promise<DistrictPass[]>{
 const length=cumulative[cumulative.length-1];
 if(!length)return [];
 const index=await districtIndex();
 if(signal.aborted)throw new DOMException('Canceled','AbortError');
 const steps=Math.ceil(length/0.18),passes:DistrictPass[]=[];
 const samples=Array.from({length:steps},(_,i)=>i*length/steps+length/steps/2);
 // Include route bends for short traversals that fall between the regular samples.
 const checks=[...samples,...cumulative].sort((a,b)=>a-b);
 let previous:District|undefined;
 for(let i=0;i<checks.length;i++){
  const at=checks[i];
  if(i&&at===checks[i-1])continue;
  const district=districtFor(index,positionAt(at),previous);
  const id=district?.id??null;
  const last=passes[passes.length-1];
  if(!last||last.id!==id){
   const boundary=i?(at+checks[i-1])/2:0;
   if(last)last.to=boundary;
   passes.push({id,name:district?.name??'İlçe belirlenemedi',from:boundary,to:length});
  }
  previous=district;
 }
 // Simplification can leave narrow gaps between adjacent polygons.
 // Fill only a tiny gap inside the same known district; leave all other gaps explicit.
 for(let i=1;i+1<passes.length;){
  const gap=passes[i],before=passes[i-1],after=passes[i+1];
  if(gap.id===null&&before.id!==null&&before.id===after.id&&gap.to-gap.from<0.18){
   before.to=after.to;passes.splice(i,2);
  }else i++;
 }
 return passes;
}
