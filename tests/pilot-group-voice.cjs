const assert=require('node:assert/strict');
(async()=>{
 const voice=await import('../src/components/PilotGroupVoice.tsx');
 const {parsePilotGroupVoice:parse}=voice.parsePilotGroupVoice?voice:voice.default;
 assert.deepEqual(parse('Kortej haritasını aç, lütfen.'),{type:'map'});
 assert.deepEqual(parse('LÜTFEN HARİTAYI GÖSTER'),{type:'map'});
 assert.deepEqual(parse('Mola verelim.'),{type:'alert',id:'mola'});
 assert.deepEqual(parse('Yolda tehlike var'),{type:'alert',id:'tehlike'});
 assert.deepEqual(parse('Yol kapanmış'),{type:'alert',id:'yol-kapali'});
 assert.deepEqual(parse('Yavaşlayın.'),{type:'alert',id:'yavasla'});
 assert.deepEqual(parse('Yağmur başladı'),{type:'alert',id:'yagis'});
 for(const phrase of ['haritayı açma','yol kapalı değil','yağış yok','yavaşlama','mola verme','tehlike mi','yol kapalı mı','haritada tehlike yok','bu uyarıyı gönder','hayır, haritayı aç','yol kapalı uyarısı gönder'])
  assert.equal(parse(phrase),null,phrase);
 console.log('PASS exact Turkish mapping and safe rejection of negations, questions, and auto-send requests');
})().catch(e=>{console.error(e);process.exit(1);});
