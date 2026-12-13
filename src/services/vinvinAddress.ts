/** Detect an intentional address, not a word containing "vın". Works with Turkish dictation. */
export function splitVinvinAddress(value:string):{addressed:boolean;prompt:string}{
 const original=value.trim().normalize('NFC');
 const prefix=/^(?:hey[\s,]+)?v[ıi]n(?:\s*v[ıi]n)?(?=$|[\s.,!?;:…—–-])[\s.,!?;:…—–-]*/u
   .exec(original.toLocaleLowerCase('tr-TR'));
 return prefix ? {addressed:true,prompt:original.slice(prefix[0].length).trim()} : {addressed:false,prompt:original};
}
