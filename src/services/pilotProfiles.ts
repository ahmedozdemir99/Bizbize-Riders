import {api,type Session} from './pilot';

export type RiderProfile={id:string;name:string;status:string;avatar:string|null};
const limit=16384;
export const profileAvatarSource=(value:string|null|undefined)=>
 value&&value.length<=limit&&/^[A-Za-z0-9+/]+={0,2}$/.test(value)?'data:image/jpeg;base64,'+value:undefined;
type Cached={value?:RiderProfile;expires:number;pending?:Promise<RiderProfile|undefined>};
const caches=new WeakMap<Session,Map<string,Cached>>();
function cache(session:Session){
 let entries=caches.get(session);
 if(!entries){entries=new Map();caches.set(session,entries);}
 return entries;
}
export async function loadRiderProfile(session:Session,id:string,force=false){
 if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))return undefined;
 const entries=cache(session),current=entries.get(id);
 if(current?.pending)return current.pending;
 if(!force&&current&&current.expires>Date.now())return current.value;
 const record:Cached={expires:0};entries.set(id,record);
 if(entries.size>96)entries.delete(entries.keys().next().value!);
 record.pending=api<{profile:RiderProfile}>('/profile/'+encodeURIComponent(id),session)
 .then(result=>{record.value=result.profile;return result.profile;})
 .catch(()=>undefined).finally(()=>{record.expires=Date.now()+45000;delete record.pending;});
 return record.pending;
}
export function storeRiderProfile(session:Session,profile:RiderProfile){
 cache(session).set(profile.id,{value:profile,expires:Date.now()+45000});
}
export async function encodeProfilePhoto(file:File){
 if(file.size<1||file.size>8*1024*1024||!/^image\/(jpeg|png|webp|avif|heic|heif)$/i.test(file.type))throw Error('8 MB’a kadar desteklenen bir fotoğraf seç.');
 const url=URL.createObjectURL(file);
 try{
   const image=new Image();
   await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Fotoğraf okunamadı.'));image.src=url;});
   const {naturalWidth:w,naturalHeight:h}=image;
   if(!w||!h||w*h>40000000)throw Error('Fotoğraf boyutları desteklenmiyor.');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   if(!ctx)throw Error('Fotoğraf hazırlanamadı.');
   const crop=Math.min(w,h);
   for(const size of [192,144,112,80]){
     canvas.width=size;canvas.height=size;
     ctx.fillStyle='#17253c'; ctx.fillRect(0,0,size,size);
     ctx.drawImage(image,(w-crop)/2,(h-crop)/2,crop,crop,0,0,size,size);
     const data=canvas.toDataURL('image/jpeg',.8).split(',')[1];
     if(data&&data.length<=limit)return data;
   }
   throw Error('Bu fotoğraf çok büyük. Başka bir fotoğraf seç.');
 }finally{URL.revokeObjectURL(url);}
}
