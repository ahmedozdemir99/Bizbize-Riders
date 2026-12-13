import {useEffect,useState} from 'react';

const prefix='riders-hidden-contacts:';
function read(key:string):string[]{
 if(!key)return [];
 try{
  const ids:unknown=JSON.parse(localStorage.getItem(key)||'[]');
  return Array.isArray(ids)?ids.filter(id=>typeof id==='string'):[];
 }catch{return [];}
}
export function useHiddenPilotContacts(userId?:string){
 const key=userId?prefix+userId:'';
 const [saved,setSaved]=useState(()=>({key,ids:read(key)}));
 useEffect(()=>{
  setSaved({key,ids:read(key)});
  const sync=(event:StorageEvent)=>{if(event.key===key||event.key===null)setSaved({key,ids:read(key)});};
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[key]);
 const ids=saved.key===key?saved.ids:read(key);
 function save(values:string[]){
  if(!key)return false;
  const clean=[...new Set(values)];
  try{localStorage.setItem(key,JSON.stringify(clean));}
  catch{return false;}
  setSaved({key,ids:clean});
  return true;
 }
 return {hidden:ids,saveHidden:save};
}
