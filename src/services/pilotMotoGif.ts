const legacyMotoGifMotifs={
  'motor-start':'Hadi sürelim',
  'road-wave':'Selam sürücü',
  'coffee-stop':'Mola vakti',
  'ride-safe':'Güvenli sürüş',
  'arrival-flag':'Vardım',
  'sunset-route':'Yol açık',
} as const;

export type MotoGifCategory='pist'|'surus'|'tepki';
const sources={
  noto:'https://googlefonts.github.io/noto-emoji-animation/',
  notoLicense:'https://creativecommons.org/licenses/by/4.0/',
  holeshot:'https://commons.wikimedia.org/wiki/File:Holeshot.gif',
} as const;

export const readyMotoGifMotifs={
  'noto-motorcycle':{label:'Motosiklet',category:'surus',search:'motor sürücü yol',source:'noto'},
  'commons-holeshot':{label:'Motokros startı',category:'pist',search:'motosiklet motor yarış arazi başlangıç',source:'holeshot'},
  'noto-flag':{label:'Damalı bayrak',category:'pist',search:'vardım finiş yarış',source:'noto'},
  'noto-fuel':{label:'Yakıt molası',category:'surus',search:'benzin istasyon durak',source:'noto'},
  'noto-coffee':{label:'Kahve molası',category:'surus',search:'çay ara mola',source:'noto'},
  'noto-wave':{label:'Selam',category:'tepki',search:'merhaba görüşürüz el',source:'noto'},
  'noto-fire':{label:'Ateş',category:'tepki',search:'harika efsane alev',source:'noto'},
} as const satisfies Record<string,{label:string;category:MotoGifCategory;search:string;source:'noto'|'holeshot'}>;

export type ReadyMotoGifId=keyof typeof readyMotoGifMotifs;
export type LegacyMotoGifId=keyof typeof legacyMotoGifMotifs;
export type MotoGifId=ReadyMotoGifId|LegacyMotoGifId;
export const readyMotoGifIds=Object.keys(readyMotoGifMotifs) as ReadyMotoGifId[];
export const motoGifIds=[...Object.keys(legacyMotoGifMotifs) as LegacyMotoGifId[],...readyMotoGifIds];
const prefix='[Riders GIF v1] ';
const isLegacy=(id:string):id is LegacyMotoGifId=>Object.hasOwn(legacyMotoGifMotifs,id);
export const isReadyMotoGif=(id:string):id is ReadyMotoGifId=>Object.hasOwn(readyMotoGifMotifs,id);
function isMotoGifId(value:unknown):value is MotoGifId {
  return typeof value==='string'&&(isLegacy(value)||isReadyMotoGif(value));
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
  return isLegacy(id)?legacyMotoGifMotifs[id]:readyMotoGifMotifs[id].label;
}
export function mediaForReadyMotoGif(id:ReadyMotoGifId) {
  const motif=readyMotoGifMotifs[id];
  const isNoto=motif.source==='noto';
  const path='/riders-ready/riders-'+id;
  return {
    gif:path+'.gif',still:path+'.png',
    credit:isNoto?'Google · CC BY 4.0':'Casanovan · Kamu malı',
    sourceUrl:sources[motif.source],licenseUrl:isNoto?sources.notoLicense:null,
    width:motif.source==='holeshot'||id==='noto-flag'?230:260,
    height:motif.source==='holeshot'?170:id==='noto-flag'?230:260,
  };
}
