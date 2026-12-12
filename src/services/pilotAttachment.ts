import { api, type Message, type Session } from './pilot';
export const fileLimit=4*1024*1024;
export const fileTypes='image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf,audio/mp4,audio/mpeg,audio/webm,audio/ogg';
export const attachmentLabel=(text:string)=>text.startsWith('[Riders eki] ')&&text.length>13?text.slice(13):null;
export async function uploadAttachment(file:File,peerId:string,session:Session) {
  if(file.size>fileLimit||file.size<1)throw new Error('Boş veya 4 MB’tan büyük dosya gönderilemez.');
  const mime=file.type.toLowerCase().split(';')[0];
  if(!fileTypes.split(',').includes(mime))throw new Error('Fotoğraf, MP4/WebM, PDF veya desteklenen ses dosyasını seç.');
  const base64=await new Promise<string>((resolve,reject)=>{
    const r=new FileReader();r.onerror=()=>reject(new Error('Dosya okunamadı.'));r.onload=()=>resolve(String(r.result).split(',',2)[1]||'');r.readAsDataURL(file);
  });
  return (await api<{message:Message}>('/attachments',session,'POST',{peerId,mime,base64,name:file.name})).message;
}
export async function fetchAttachment(id:string,session:Session) {
  const {label,mime,base64}=await api<{label:string;mime:string;base64:string}>('/attachments/'+encodeURIComponent(id),session);
  if(!fileTypes.split(',').includes(mime)||base64.length>Math.ceil(fileLimit/3)*4+fileLimit/40)throw new Error('Desteklenmeyen ek.');
  const bytes=Uint8Array.from(atob(base64.replace(/\s/g,'')),part=>part.charCodeAt(0));
  return {label,mime,blob:new Blob([bytes],{type:mime})};
}
