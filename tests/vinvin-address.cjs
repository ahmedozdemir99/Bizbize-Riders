const assert=require('node:assert/strict');
const {splitVinvinAddress:s,splitSpokenVinvin:voice}=require('../src/services/vinvinAddress.ts');
for (const text of ['Vın','Vınvın!','VIN!','Vin','Hey, Vınvın…','Vın Vın']) assert.deepEqual(s(text),{addressed:true,prompt:''});
for (const text of ['Vın, Rize’ye gidilir mi?','Vınvın — Rize’ye gidilir mi?','Hey Vın, Rize’ye gidilir mi?']) assert.deepEqual(s(text),{addressed:true,prompt:'Rize’ye gidilir mi?'});
for (const text of ['Vınlama nereden geliyor?','Vınvıncı nasıl bir kelime?','Yolda vın diye ses duydum.']) assert.deepEqual(s(text),{addressed:false,prompt:text});
console.log('PASS: Turkish Vın/Vınvın address, punctuation, speech spelling, and false positives');

for(const text of ['Van','VAN?','Hey, Van!']) {
 assert.deepEqual(voice(text),{addressed:true,prompt:''});
 assert.deepEqual(s(text),{addressed:false,prompt:text});
}
for(const text of ['Van’da hava nasıl?','Van Gölü nerededir?','Van hava durumu','Van’a nasıl giderim?','Van güzergâhı','Van Gogh kimdir?']){
 assert.deepEqual(voice(text),{addressed:false,prompt:text});
}
assert.deepEqual(voice('Vın, Van’da hava nasıl?'),{addressed:true,prompt:'Van’da hava nasıl?'});
assert.deepEqual(voice(''),{addressed:false,prompt:''});
console.log('PASS: microphone-only standalone Van alias; preserve written and spoken city queries');

for (const text of ['Van van','Van-Van','“Van”','Vân','Vaan','Vıın','vin-vin']){
 assert.deepEqual(voice(text),{addressed:true,prompt:''});
}
assert.deepEqual(voice('Van, Rize’de hava nasıl?',['Vın, Rize’de hava nasıl?']),{addressed:true,prompt:'Rize’de hava nasıl?'});
assert.deepEqual(voice('Van, Rize’de hava nasıl?',['Vın, Trabzon’da hava nasıl?']),{addressed:false,prompt:'Van, Rize’de hava nasıl?'});
assert.deepEqual(voice('Van, Erciş’te hava nasıl?'),{addressed:false,prompt:'Van, Erciş’te hava nasıl?'});
assert.deepEqual(voice('Van hava durumu',['Vın hava durumu']),{addressed:false,prompt:'Van hava durumu'});
console.log('PASS: distorted standalone and corroborated separated wake phrases without stripping an actual Van query');
