import {parsePilotGroupVoice,type RoadAlertId} from '../components/PilotGroupVoice';

export type RidScreen='garage'|'chats'|'groups'|'calls'|'cockpit'|'settings'|'forecast'|'picker';
export type RidCommand=
 | {kind:'screen';screen:RidScreen}
 | {kind:'contact';name:string;call:'audio'|'video'|null}
 | {kind:'draft';text:string;name?:string}
 | {kind:'map'}
 | {kind:'road';id:RoadAlertId}
 | {kind:'blocked'}
 | {kind:'help'};
export type RidCommandResult={notice:string;close?:boolean};

export const ridCommandKey=(text:string)=>text.toLocaleLowerCase('tr-TR').normalize('NFD')
 .replace(/\p{M}/gu,'').replaceAll('ı','i').replace(/[’‘]/g,"'").trim();

const screens:ReadonlyArray<[RidScreen,RegExp]>=[
 ['garage',/^(?:garaj(?:a|i)?|ana (?:sayfa(?:ya|yi)?|ekran(?:a|i)?)) (?:ac|don|git|goster)$/],
 ['chats',/^(?:sohbet(?:ler(?:i|e)?)?|mesaj(?:lar(?:i|a)?)?) (?:ac|goster|git|don)$/],
 ['groups',/^(?:kortej(?:ler(?:i|e)?)?) (?:ac|goster|git|don)$/],
 ['calls',/^(?:aramalar(?:i|a)?|arama gecmisi(?:ni|ne)?) (?:ac|goster|git|don)$/],
 ['cockpit',/^(?:kokpit(?:i|e)?|hava durumu(?:nu|na)?|surus kokpiti(?:ni|ne)?|surus araclari(?:ni|na)?) (?:ac|goster|git)$/],
 ['settings',/^ayar(?:lar(?:i|a)?) (?:ac|goster|git)$/],
 ['forecast',/^(?:guzergah hava tahmini(?:ni)?|rota tahmini(?:ni)?) (?:ac|goster)$/],
 ['picker',/^(?:yeni sohbet(?: ac| baslat)?|surucu sec|kisileri (?:ac|goster))$/],
];
export const ridVoiceExamples=['Sohbetleri aç','Kokpiti aç','Arama geçmişini aç','Kortej haritasını aç','Mesaj yaz: Yola çıktım'];

export function parseRidAppCommand(raw:string):RidCommand|null {
 const text=raw.trim().replace(/^[Rr][İIıi][Dd]\s*[,!:.-]?\s+/u,'').trim();
 if(!text||text.length>250)return null;
 const key=ridCommandKey(text).replace(/[.!?]+$/,'').replace(/\s+/g,' ');
 if(/^(?:komutlar|sesli komutlar|komutlari goster|neler yapabilirsin)$/.test(key))return {kind:'help'};
 const direct=screens.find(([,re])=>re.test(key)); if(direct)return {kind:'screen',screen:direct[0]};
 if(/^(?:mesaj(?:i|lar[ıi])? gonder|sohbeti temizle|konum(?:u)? paylas|korteji sil|cikis yap|aramayi cevapla|aramayi reddet|aramayi bitir)$/.test(key))return {kind:'blocked'};
 const activeDraft=text.match(/^mesaj yaz(?:\s*[:：]\s*|\s+)(.+)$/iu);
 if(activeDraft&&activeDraft[1].trim())return {kind:'draft',text:activeDraft[1].trim()};
 const namedDraft=text.match(/^(.{2,62}?)\s+(?:için\s+)?mesaj yaz(?:\s*[:：]\s*|\s+)(.+)$/iu);
 if(namedDraft?.[2].trim())return {kind:'draft',name:namedDraft[1].trim(),text:namedDraft[2].trim()};
 const chat=text.match(/^(.{2,62}?)\s+ile\s+sohbet(?:i)?\s+aç[.!]?$/iu);
 if(chat)return {kind:'contact',name:chat[1].trim(),call:null};
 const call=text.match(/^(.{2,62}?)\s+(?:(sesli|görüntülü)\s+)?ara[.!]?$/iu);
 if(call&&!/\b(?:haber\w*|yemek\w*|sarki\w*|turku\w*|muzik\w*|otel\w*|restoran\w*|benzinlik\w*|kaynak\w*|vikipedi\w*|hava\w*|usta\w*|servis\w*|tarif\w*)\b/i.test(ridCommandKey(call[1])))return {kind:'contact',name:call[1].trim(),call:ridCommandKey(call[2]??'')==='goruntulu'?'video':'audio'};
 const group=parsePilotGroupVoice(text);
 return group?.type==='map'?{kind:'map'}:group?.type==='alert'?{kind:'road',id:group.id}:null;
}

export function ridContactMatches<T extends {name:string}>(riders:T[],spoken:string):T[]{
 const trim=(s:string)=>ridCommandKey(s).replace(/^["“«]|["”»]$/g,'').replace(/\s+/g,' ');
 const spokenKey=trim(spoken);
 const exact=riders.filter(rider=>trim(rider.name)===spokenKey);
 if(exact.length)return exact;
 const plain=spokenKey.replace(/'(?:y?[aiu]|ye|ya)$/,'');
 const conditional=riders.filter(rider=>{
   const name=trim(rider.name);
   return name===plain||(name.length>=3&&new RegExp("^(?:y?[aiu]|ye|ya)$").test(spokenKey.slice(name.length))&&spokenKey.startsWith(name));
 });
 return conditional;
}
