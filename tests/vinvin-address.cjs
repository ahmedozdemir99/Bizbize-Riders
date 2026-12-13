const assert=require('node:assert/strict');
const {splitVinvinAddress:s}=require('../src/services/vinvinAddress.ts');
for (const text of ['Vın','Vınvın!','VIN!','Vin','Hey, Vınvın…','Vın Vın']) assert.deepEqual(s(text),{addressed:true,prompt:''});
for (const text of ['Vın, Rize’ye gidilir mi?','Vınvın — Rize’ye gidilir mi?','Hey Vın, Rize’ye gidilir mi?']) assert.deepEqual(s(text),{addressed:true,prompt:'Rize’ye gidilir mi?'});
for (const text of ['Vınlama nereden geliyor?','Vınvıncı nasıl bir kelime?','Yolda vın diye ses duydum.']) assert.deepEqual(s(text),{addressed:false,prompt:text});
console.log('PASS: Turkish Vın/Vınvın address, punctuation, speech spelling, and false positives');
