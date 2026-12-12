export const motoGifMotifs={
  'motor-start':'Hadi sürelim',
  'road-wave':'Selam sürücü',
  'coffee-stop':'Mola vakti',
  'ride-safe':'Güvenli sürüş',
  'arrival-flag':'Vardım',
  'sunset-route':'Yol açık',
} as const;

export type MotoGifId=keyof typeof motoGifMotifs;
export const motoGifIds=Object.keys(motoGifMotifs) as MotoGifId[];
const prefix='[Riders GIF v1] ';
function isMotoGifId(value:unknown):value is MotoGifId {
  return typeof value==='string'&&Object.hasOwn(motoGifMotifs,value);
}
export function encodeMotoGif(id:MotoGifId):string {
  if(!isMotoGifId(id))throw new Error('Geçersiz Riders GIF’i.');
  return prefix+id;
}
export function parseMotoGif(text:string):MotoGifId|null {
  if(typeof text!=='string'||!text.startsWith(prefix))return null;
  const id=text.slice(prefix.length);
  return isMotoGifId(id)?id:null;
}
export function motoGifLabel(id:MotoGifId):string {
  return motoGifMotifs[id];
}
