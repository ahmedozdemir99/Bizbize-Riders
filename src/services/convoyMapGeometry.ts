/** The district database is shipped with Riders. GPS points are used only for local drawing. */
type Point=[number,number];
type Rect=[number,number,number,number];
type StoredDistrict=[number,string,Rect,number[][][]];
export type MapDistrict={id:number;name:string;bounds:Rect;rings:number[][];center:Point};
export type ConvoyPoint={latitude:number;longitude:number};
export const MAP_WIDTH=400,MAP_HEIGHT=290;
const RAD=Math.PI/180,SCALE=100000;
// AAPT transparently expands .gz assets and drops their suffix inside the APK.
const DISTRICT_ASSET=import.meta.env?.MODE==='android'?'/maps/tr-districts-v1.json':'/maps/tr-districts-v1.json.gz';
let cached:Promise<MapDistrict[]>|undefined;
export function loadConvoyDistricts():Promise<MapDistrict[]>{
 return cached??=(async()=>{
  const response=await fetch(DISTRICT_ASSET,{credentials:'omit'});
  if(!response.ok)throw new Error('map_base_unavailable');
  const raw=await response.arrayBuffer();
  const bytes=new Uint8Array(raw,0,Math.min(2,raw.byteLength));
  const text=bytes[0]===31&&bytes[1]===139
   ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
   : new TextDecoder().decode(raw);
  const data=JSON.parse(text) as StoredDistrict[];
  if(!Array.isArray(data)||!data.length)throw new Error('map_base_invalid');
  return data.map(([id,name,box,polygons])=>{
   const bounds=box.map(x=>x/SCALE) as Rect;
   const rings=polygons.flatMap(p=>p.map(r=>{
    let x=0,y=0;const decoded:number[]=[];
    for(let i=0;i<r.length;i+=2){x+=r[i];y+=r[i+1];decoded.push(x/SCALE,y/SCALE);}
    return decoded;
   }));
   return {id,name,bounds,rings,center:[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2] as Point};
  });
 })().catch(e=>{cached=undefined;throw e;});
}
export function metersBetween(a:ConvoyPoint,b:ConvoyPoint):number{
 const dLat=(b.latitude-a.latitude)*RAD,dLon=(b.longitude-a.longitude)*RAD;
 const h=Math.sin(dLat/2)**2+Math.cos(a.latitude*RAD)*Math.cos(b.latitude*RAD)*Math.sin(dLon/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}

export function convoyViewport(points:ConvoyPoint[],zoom:number,selected?:ConvoyPoint){
 const xs=(points.length?points:[{longitude:35.3}]).map(p=>p.longitude);
 const ys=(points.length?points:[{latitude:39.1}]).map(p=>p.latitude);
 // Unwrap positions around the first rider so a group across the date line
 // doesn't force the globe to fill the viewport.
 const base=xs[0],unwrap=(lon:number)=>base+((lon-base+540)%360)-180;
 const lo=xs.map(unwrap),x0=Math.min(...lo),x1=Math.max(...lo),y0=Math.min(...ys),y1=Math.max(...ys);
 const lat=selected?.latitude??(y0+y1)/2,lon=selected?unwrap(selected.longitude):(x0+x1)/2;
 const stretch=Math.max(.08,Math.cos(lat*RAD));
 const fit=Math.max(.13,(x1-x0)*stretch*1.32,(y1-y0)*(MAP_WIDTH/MAP_HEIGHT)*1.32);
 const world=(points.length?(selected ? .065 : fit):22)/Math.max(.6,Math.min(8,zoom));
 const pixels=MAP_WIDTH/world;
 const project=(longitude:number,latitude:number):Point=>[
  MAP_WIDTH/2+(unwrap(longitude)-lon)*stretch*pixels,
  MAP_HEIGHT/2-(latitude-lat)*pixels,
 ];
 const west=lon-MAP_WIDTH/(2*stretch*pixels),east=lon+MAP_WIDTH/(2*stretch*pixels);
 const south=lat-MAP_HEIGHT/(2*pixels),north=lat+MAP_HEIGHT/(2*pixels);
 const scaleKm=world*111.195;
 return {project,west,east,south,north,scaleKm};
}
type View=ReturnType<typeof convoyViewport>;
export function visibleDistricts(districts:MapDistrict[],view:View){
 return districts.filter(({bounds:b})=>b[0]<=view.east&&b[2]>=view.west&&b[1]<=view.north&&b[3]>=view.south)
  .slice(0,view.scaleKm>400?300:160);
}
export function districtOutline(district:MapDistrict,view:View){
 const cmds:string[]=[];
 for(const ring of district.rings){
  let previous:Point|undefined;let started=false;
  for(let i=0;i<ring.length;i+=2){
   const [x,y]=view.project(ring[i],ring[i+1]);
   if(previous&&Math.abs(x-previous[0])+Math.abs(y-previous[1])<1&&i<ring.length-2)continue;
   cmds.push((started?'L':'M')+x.toFixed(1)+' '+y.toFixed(1));previous=[x,y];started=true;
  }
  if(started)cmds.push('Z');
 }
 return cmds.join('');
}
