const host='bizbize-riders-pilot.vercel.app';
const hex=/^[a-f0-9]{32}$/;
export function parsePilotContactLink(input:string):string{
 const value=input.trim();
 if(hex.test(value))return value;
 try{
  const url=new URL(value);
  if(url.origin!=='https://'+host||url.username||url.password||url.search||!['/','/kisi'].includes(url.pathname))return '';
  return contactCodeFromHash(url.hash);
 }catch{return '';}
}
export const contactCodeFromHash=(hash:string)=>/^#kisi=([a-f0-9]{32})$/.exec(hash)?.[1]??'';
export const pilotContactLink=(code:string)=>hex.test(code)?'https://'+host+'/kisi#kisi='+code:'';
export const pilotAndroidContactIntent=(code:string)=>hex.test(code)?
 'intent://kisi?code='+code+'#Intent;scheme=bizbizeriders;package=app.bizbizeriders.android;end':'';
