/** Detect an intentional address, not a word containing "vın". Works with Turkish dictation. */
export function splitVinvinAddress(value:string):{addressed:boolean;prompt:string}{
 const original=value.trim().normalize('NFC');
 const prefix=/^(?:hey[\s,]+)?v[ıi]n(?:\s*v[ıi]n)?(?=$|[\s.,!?;:…—–-])[\s.,!?;:…—–-]*/u
   .exec(original.toLocaleLowerCase('tr-TR'));
 return prefix ? {addressed:true,prompt:original.slice(prefix[0].length).trim()} : {addressed:false,prompt:original};
}

/** Recover a common microphone-only substitution without rewriting city questions or typed text. */
export function splitSpokenVinvin(value:string):{addressed:boolean;prompt:string}{
 const original=splitVinvinAddress(value);
 if(original.addressed)return original;
 const onlyAlias=/^(?:hey[\s,]+)?van[\s.,!?;:…—–-]*$/iu.test(original.prompt);
 return onlyAlias ? {addressed:true,prompt:''} : original;
}
