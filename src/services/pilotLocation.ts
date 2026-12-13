export type PilotLocation = { latitude: number; longitude: number };
const prefix='[Riders konumu] ';
export function encodePilotLocation({latitude,longitude}:PilotLocation):string {
  if(!validPilotCoordinates({latitude,longitude}))throw new Error('invalid_location');
  return prefix+latitude.toFixed(5)+','+longitude.toFixed(5);
}
export function decodePilotLocation(text:string):PilotLocation|null {
  if(!text.startsWith(prefix))return null;
  const match=text.slice(prefix.length).match(/^(-?\d{1,3}\.\d{5}),(-?\d{1,3}\.\d{5})$/);
  if(!match)return null;
  const latitude=Number(match[1]),longitude=Number(match[2]);
  return Math.abs(latitude)<=90&&Math.abs(longitude)<=180?{latitude,longitude}:null;
}
export function validPilotCoordinates({latitude,longitude}:PilotLocation){
  return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180;
}
export function mapForPilotLocation({latitude,longitude}:PilotLocation){
  const url=new URL('https://www.google.com/maps/@');
  url.searchParams.set('api','1');
  url.searchParams.set('map_action','map');
  url.searchParams.set('center',latitude+','+longitude);
  url.searchParams.set('zoom','17');
  url.searchParams.set('basemap','roadmap');
  return url.href;
}
