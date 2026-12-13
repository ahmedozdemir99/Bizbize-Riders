/** Detect intentional contact, not words containing "vın". Typed queries are never treated as speech alternatives. */
export function splitVinvinAddress(value:string):{addressed:boolean;prompt:string}{
 const original=value.trim().normalize('NFC');
 const prefix=/^(?:hey[\s,]+)?v[ıi]n(?:\s*v[ıi]n)?(?=$|[\s.,!?;:…—–-])[\s.,!?;:…—–-]*/u
   .exec(original.toLocaleLowerCase('tr-TR'));
 return prefix ? {addressed:true,prompt:original.slice(prefix[0].length).trim()} : {addressed:false,prompt:original};
}
const edgePunctuation=/^[\s"'“”‘’«».,!?;:…—–-]+|[\s"'“”‘’«».,!?;:…—–-]+$/gu;
const foldUtterance=(v:string)=>v.toLocaleLowerCase('tr-TR').normalize('NFKD').replace(/\p{M}/gu,'').replace(/ı/g,'i').trim().replace(edgePunctuation,'').replace(/\s+/g,' ');
const localWake=/^(?:hey[\s,]+)?v(?:i{1,3}|a{1,2})n(?:[\s.,;:—–-]*v(?:i{1,3}|a{1,2})n)?$/u;

/** Only called after the user taps Vınvın's microphone. */
export function splitSpokenVinvin(value:string,alternatives:readonly string[]=[]):{addressed:boolean;prompt:string}{
 if(localWake.test(foldUtterance(value)))return {addressed:true,prompt:''};
 const original=splitVinvinAddress(value);
 if(original.addressed)return original;

 // A bare "Van'da hava nasıl?" or "Van hava durumu" is always a city query.
 // Only a separated "Van, ..." may be a misheard greeting; check a second
 // recognition hypothesis for an actual wake word with exactly the same question.
 const near=/^(?:hey[\s,]+)?van\s*[,;:—–-]\s*(.+)$/iu.exec(original.prompt);
 if(near&&alternatives.slice(0,3).some(v=>{
  if(typeof v!=='string')return false;
  const result=splitVinvinAddress(v);
  return result.addressed&&result.prompt&&foldUtterance(result.prompt)===foldUtterance(near[1]);
 }))return {addressed:true,prompt:near[1].trim()};
 return original;
}
