export type PilotLocation = { latitude: number; longitude: number };
const prefix='[Riders konumu] ';
export function encodePilotLocation({latitude,longitude}:PilotLocation):string {
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)throw new Error('invalid_location');
  return prefix+latitude.toFixed(5)+','+longitude.toFixed(5);
}
export function decodePilotLocation(text:string):PilotLocation|null {
  if(!text.startsWith(prefix))return null;
  const match=text.slice(prefix.length).match(/^(-?\d{1,3}\.\d{5}),(-?\d{1,3}\.\d{5})$/);
  if(!match)return null;
  const latitude=Number(match[1]),longitude=Number(match[2]);
  return Math.abs(latitude)<=90&&Math.abs(longitude)<=180?{latitude,longitude}:null;
}
export function mapForPilotLocation({latitude,longitude}:PilotLocation){
  const url=new URL('https://www.openstreetmap.org/');
  url.searchParams.set('mlat',String(latitude));
  url.searchParams.set('mlon',String(longitude));
  url.hash='map=16/'+latitude+'/'+longitude;
  return url.href;
}
