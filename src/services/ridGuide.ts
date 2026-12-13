export type RidTopic='auto'|'weather'|'local'|'vehicle'|'news'|'music'|'food';
export type RidNewsSection='gundem'|'turkiye'|'dunya'|'ekonomi'|'spor'|'teknoloji';
export type RidNewsHeadline={title:string;url:string;publishedAt:string;source:string};
export type RidLookup=(section:RidNewsSection,signal:AbortSignal)=>Promise<{headlines:RidNewsHeadline[]}>;
export type RidReferenceItem={title:string;url:string;extract:string};
export type RidReferenceLookup=(query:string,signal:AbortSignal)=>Promise<{items:RidReferenceItem[]}>;
export type RidLink={label:string;url:string;detail?:string};
export type RidAnswer={text:string;links?:RidLink[];referenceQuery?:string};

export const ridTopics:ReadonlyArray<{id:RidTopic;label:string;hint:string;example:string}>=[
 {id:'auto',label:'Tümü',hint:'Hava, yerler, araç, haber, müzik veya yemek sor…',example:''},
 {id:'weather',label:'Hava & rota',hint:'İlçe veya güzergâh yaz…',example:'Yomra, Trabzon hava durumu'},
 {id:'local',label:'Gezi & yerler',hint:'İl veya ilçeyi ve ne aradığını yaz…',example:'Trabzon gezilecek yerler'},
 {id:'vehicle',label:'Araç & motor',hint:'Marka/model, gösterge ve belirti yaz…',example:'Motosiklette kırmızı yağ basıncı uyarısı'},
 {id:'news',label:'Haber',hint:'Gündem, dünya, ekonomi, spor veya teknoloji…',example:'Bugünün gündem haberleri'},
 {id:'music',label:'Müzik',hint:'Sanatçı, eser veya müzik türü yaz…',example:'TRT türkü arşivi'},
 {id:'food',label:'Yemek',hint:'Yemeğin adını veya elindeki malzemeyi yaz…',example:'Kuymak tarifi'},
];

const kindDate=new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
const n=(s:string)=>s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ı/g,'i');
const has=(text:string,pattern:RegExp)=>pattern.test(n(text));
const open=(label:string,url:string,detail?:string):RidLink=>({label,url,detail});
const TRABZON='https://goturkiye.com/tr/trabzon/abzon-rotalari';
const RIZE='https://goturkiye.com/tr/rize/rize-rotalari';
const KULTUR='https://www.kulturportali.gov.tr/';
const YOL='https://yol.kgm.gov.tr/';
const HONDA='https://global.honda/en/motorcycle-aftersales/plusone/202412.html';
const HYUNDAI='https://ownersmanual.hyundai.com/full_pdf/BC3/2023/en_UK';
const TRT='https://www.trthaber.com/';
const TRT_DINLE='https://www.trtdinle.com/';
const TRT_ARSIV='https://www.trtdinle.com/show/arsivden';
const TURKU='https://www.trtdinle.com/playlist/arsivden-turk-halk-muzigi-5966603';
export const ridWelcome='Vınvın burada. Hava ve rotaya bakabilir, gezi noktaları önerebilir, araç belirtilerini ayırt etmene yardım edebilir; TRT Haber başlıklarını, müzik arşivini ve yöresel tarifleri gösterebilirim.';
export const ridTraffic: RidAnswer={text:'Canlı trafik, yol çalışması, kapanma veya yol zeminini burada doğrulayamam. Yola çıkmadan önce KGM’nin güncel yol bilgisine bak. Bir güzergâh yazarsan ayrıca hava tahmini verebilirim.',links:[open('KGM · Güncel yol durumu',YOL)]};

const sectionLabels:ReadonlyArray<{id:RidNewsSection;label:string;match:RegExp}>=[
 {id:'teknoloji',label:'Bilim ve teknoloji',match:/\b(teknoloji|bilim|dijital)\b/},
 {id:'ekonomi',label:'Ekonomi',match:/\b(ekonomi|finans|piyasa)\b/},
 {id:'spor',label:'Spor',match:/\b(spor|futbol|basketbol)\b/},
 {id:'dunya',label:'Dünya',match:/\b(dunya|uluslararasi)\b/},
 {id:'turkiye',label:'Türkiye',match:/\b(turkiye|yurt)\b/},
 {id:'gundem',label:'Gündem',match:/\b(gundem|manset)\b/},
];
export const newsSection=(text:string)=>sectionLabels.find(s=>s.match.test(n(text)))?.id??'gundem';
export function ridNewsAnswer(section:RidNewsSection,headlines:RidNewsHeadline[],timestamp=new Date()):RidAnswer{
 const labels=sectionLabels.find(s=>s.id===section);
 const links: RidLink[]=[];
 for(const row of headlines.slice(0,8)){
  if(typeof row?.title!=='string'||typeof row.url!=='string')continue;
  let url:URL;
  try{url=new URL(row.url);}catch{continue;}
  if(url.protocol!=='https:'||!['www.trthaber.com','trthaber.com'].includes(url.hostname)||url.username||url.password)continue;
  const date=new Date(row.publishedAt);
  links.push(open(row.title.slice(0,220),url.href,Number.isFinite(+date)?'TRT Haber · '+kindDate.format(date)+' TSİ':'TRT Haber · Yayın saati belirtilmemiş'));
  if(links.length>=5)break;
 }
 if(!links.length)return ridNewsUnavailable;
 return {text:(labels?.label??'Gündem')+' · TRT Haber akışı. '+kindDate.format(timestamp)+' TSİ’de kontrol edildi. Bunlar haber başlıkları; ayrıntıları kaynağından okuyabilirsin.',links};
}
export const ridNewsUnavailable: RidAnswer={text:'TRT Haber’in güncel akışını bu oturumda alamadım. Başlık uydurmak yerine kaynağı açabilirsin.',links:[open('TRT Haber · Güncel haberler',TRT)]};

export function inferRidTopic(text:string,last:RidTopic):RidTopic{
 if(has(text,/\b(haber(?:ler|leri|ine|lerde|i)?|son dakika|manset(?:ler)?|gundem(?:de)?)\b/))return 'news';
 if(last==='news'&&sectionLabels.some(s=>s.match.test(n(text)))&&text.trim().split(/\s+/).length<=3)return 'news';
 if(has(text,/\b(gezilecek(?: yerler)?|gezi(?:si)?|gezelim|muzesi|muze|yakinimda|yakin(?:larda|daki)|nerede yenir|restoran(?:lar)?|lokanta|benzinlik|sarj istasyonu|nerede bulunur)\b/))return 'local';
 if(has(text,/\b(sarki(?:si|lar|lari)?|turku(?:su|ler|leri)?|muzik|album(?:u|ler)?|sanatci|konser|trt arsiv|playlist)\b/))return 'music';
 if(has(text,/\b(kuymak|muhlama|hamsili pilav|sutlac|mercimek corbasi|yemek(?:ler|leri)?|tarif(?:i|ler|leri)?|mutfak)\b/))return 'food';
 if(has(text,/\b(araba(?:m|da)?|otomobil|motosiklet(?:im|te)?|motor(?:um|da)?|ariza(?:si)?|hareket etmiyor|mars|hararet|fren|lastik|yag basinci|aku|egzoz|p[0-9]{4}|yak(?:it|it kacagi))\b/))return 'vehicle';
 if(last==='vehicle'&&has(text,/\b(kirmizi|sari|turuncu|yanip sonuyor|isik yaniyor|pedal)\b/))return 'vehicle';
 return 'weather';
}

function cleanOutbound(text:string){
 return text
  .replace(/https?:\/\/\S+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,' ')
  .replace(/\+?\d[\d\s().-]{6,}\d/g,' ')
  .replace(/\b\d+\b/g,' ')
  .replace(/[^\p{L}\p{M}\s&'’-]/gu,' ')
  .replace(/\s+/g,' ').trim().slice(0,105);
}
export const ridReferenceQuery=(text:string)=>cleanOutbound(text);
export const ridReferenceUnavailable:RidAnswer={text:'Bu soru için Türkçe Vikipedi’den doğrulanabilir bir kaynak özeti alamadım.'};
export function ridReferenceAnswer(rows:RidReferenceItem[]):RidAnswer{
 const paragraphs:string[]=[],links:RidLink[]=[];
 for(const item of rows.slice(0,3)){
  if(typeof item?.title!=='string'||typeof item.url!=='string'||typeof item.extract!=='string')continue;
  let url:URL;
  try{url=new URL(item.url);}catch{continue;}
  const validWikiPath=url.pathname.startsWith('/wiki/')||(url.pathname==='/'&&/^[1-9]\d*$/.test(url.searchParams.get('curid')??'')&&Array.from(url.searchParams).length===1);
  if(url.protocol!=='https:'||url.hostname!=='tr.wikipedia.org'||!validWikiPath||url.username||url.password||!item.extract.trim())continue;
  const title=item.title.trim().slice(0,140);
  const extract=item.extract.trim().slice(0,330);
  paragraphs.push(title+' — '+extract);
  links.push(open(title+' · Türkçe Vikipedi',url.href));
 }
 if(!links.length)return ridReferenceUnavailable;
 return {text:'Türkçe Vikipedi’den kısa kaynak alıntısı. Acil, tıbbi, hukuki veya teknik karar için tek başına yeterli değildir. '+kindDate.format(new Date())+' TSİ’de erişildi.\n\n'+paragraphs.join('\n\n'),links:[...links,open('Vikipedi metin lisansı · CC BY-SA 4.0','https://creativecommons.org/licenses/by-sa/4.0/')]};
}
export function ridMapSearch(text:string){return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(cleanOutbound(text));}
function musicSearch(text:string){
 const around=cleanOutbound(text).replace(/\b(?:trt|arsiv|muzik|m[üu]zik|d[iı]nle|[sş]ark[ıi]|bul|a[çc])\b/gi,' ').replace(/\s+/g,' ').trim();
 return 'https://www.youtube.com/results?search_query='+encodeURIComponent(around+' müzik resmî');
}
const travelSource=open('GoTürkiye · Türkiye rehberi','https://goturkiye.com/tr');
const localText='Mekânların açık olup olmadığını, fiyatını ve kalabalığını doğrulamadım. Harita bağlantısına dokunursan arama metni o servise gider; telefon konumu burada okunmaz.';
type Point={name:string;province:string;speech:string};
const points:Point[]=[
 {name:'Sümela Manastırı',province:'Maçka Trabzon',speech:'Tarih ve manzara için Sümela; kayalık yamaçtaki konumu bu rotayı diğerlerinden ayırır.'},
 {name:'Uzungöl',province:'Çaykara Trabzon',speech:'Göl çevresinde yürüyüş ve doğa için Uzungöl.'},
 {name:'Zil Kale',province:'Çamlıhemşin Rize',speech:'Vadi manzarası ve tarih için Zil Kale.'},
 {name:'Fırtına Vadisi',province:'Çamlıhemşin Rize',speech:'Dere, taş köprüler ve doğa için Fırtına Vadisi.'},
];
function localAnswer(text:string):RidAnswer{
 if(has(text,/\b(benzinlik|sarj istasyonu|restoran(?:lar)?|lokanta|otopark|eczane|servis|nerede yenir)\b/)){
  const name=cleanOutbound(text);
  if(!name||has(name,/^(nerede|yakinlarda|yakinimda)?\s*(benzinlik|sarj istasyonu|restoran|lokanta|otopark|eczane|servis)(?:\s*(bul|var mi))?$/))
   return {text:'İl veya ilçeyi de yazarsan aramayı daraltabilirim. Örnek: “Yomra benzinlik” veya “Rize merkez lokanta”. Konumunu kendiliğinden almam.'};
  return {text:'Bu arama için belirli bir işletmeyi, açık saatini veya fiyatı doğrulamadım. Haritada yazdığın bölgeyi kontrol edebilirsin. '+localText,links:[open('Google Maps’te yer ara',ridMapSearch(name))]};
 }
 const places=has(text,/\b(trabzon|macka|yomra|sumela|uzungol|caykara)\b/)?points.slice(0,2):
  has(text,/\b(rize|camlihemsin|ayder|firtina vadisi|zil kale)\b/)?points.slice(2):[];
 if(places.length){
  const region=places[0].province.includes('Trabzon')?'Trabzon':'Rize';
  return {text:region+' için iki seçenek:\n'+places.map(point=>'• '+point.speech).join('\n')+'\n'+localText,
   links:[open('GoTürkiye · '+region+' rotaları',region==='Trabzon'?TRABZON:RIZE),...places.map(p=>open(p.name+' · Google Maps',ridMapSearch(p.name+' '+p.province)))]};
 }
 const query=cleanOutbound(text);
 if(!query||has(query,/^(gezi|gezilecek yerler|yakinda ne var|yakinimda ne var)$/))
  return {text:'İl veya ilçeyi yaz. Örnek: “Trabzon gezilecek yerler” ya da “Çamlıhemşin doğa”.',links:[travelSource]};
 return {text:'Bu yer hakkında hazır doğrulanmış bir gezi notum yok. İstersen resmî rehberden veya haritadan bak. '+localText,
  links:[travelSource,open('Google Maps’te yeri ara',ridMapSearch(query))]};
}
function vehicleAnswer(text:string):RidAnswer{
 const urgentLinks=[open('Honda · Motosiklet ikaz göstergeleri',HONDA),open('Hyundai · Örnek araç kullanım kılavuzu',HYUNDAI)];
 const refine='Marka/model/yıl, uyarının rengi ve ne zaman başladığını yazarsan sonraki adımı ayırabiliriz. Plaka, şasi numarası veya tam konum paylaşmana gerek yok.';
 const limits='Bu yalnızca ilk değerlendirme; servisteki kontrolün ve kendi modelinin kılavuzunun yerine geçmez.';
 if(has(text,/\b(fren (?:tutmuyor|bosaldi|bos|basinci yok)|pedal (?:bosa|tabana) (?:dustu|iniyor|gitti)|balata cikti|lastik (?:patladi|yarildi)|benzin (?:kokusu|kacagi)|yakit kacagi|duman|yangin)\b/))
  return {text:'Sürüşe devam etme. Aracı trafiği tehlikeye atmadan güvenli bir yerde durdur, motoru kapat ve yol yardımı iste. Yangın, yaralanma veya doğrudan tehlike varsa Türkiye’de 112’yi ara. '+limits,links:urgentLinks};
 if(has(text,/\b(yag basinci|yag lambasi|yag isigi|hararet|motor asiri isindi|sicaklik kirmizi)\b/)){
  const oil=has(text,/\b(yag basinci|yag lambasi|yag isigi)\b/);
  return {text:oil?'Motor çalışırken kırmızı yağ basıncı ikazı yanıyorsa güvenli yerde durup motoru kapat. Yağ basıncı ile yağ seviyesi farklı uyarılardır. Uyarı sürüyorsa kullanmaya devam etme; kendi kılavuzuna ve yol yardımına başvur. '+limits:
  'Hararet yükseliyorsa güvenli yerde dur. Motor veya soğutma sistemi sıcakken radyatör/genleşme kabı kapağını açma. Buhar, kaçak veya süren kırmızı uyarıda aracı kullanmaya devam etme; model kılavuzunu kontrol et ve yol yardımı iste. '+limits,links:urgentLinks};
 }
 if(has(text,/\b(aku|mars|calismiyor|calismadi|tik sesi|motor ariza|p[0-9]{4})\b/))
  return {text:'Önce belirtiyi ayıralım: Marş hiç mi dönmüyor, tık mı ediyor, yoksa dönüyor ama çalışmıyor mu? Gösterge ışıkları ve varsa arıza kodu da önemli. Akü, bağlantı veya başka bir sistem aynı belirtiyi verebilir; bu bilgiyle parça değişimi önermem. '+refine,links:urgentLinks};
 return {text:'Kesin arıza söylemek için bilgi yetersiz. Kırmızı yağ basıncı, hararet, fren kaybı veya duman varsa güvenli bir yerde dur ve yol yardımı al. Diğer belirtileri sırayla ayıralım. '+refine,links:urgentLinks};
}
function musicAnswer(text:string):RidAnswer{
 if(has(text,/\b(turku(?:ler|leri)?|halk muzigi)\b/))
  return {text:'Türkü için TRT Dinle’nin arşiv derlemesi iyi bir başlangıç. Bazı kayıtlar bölgeye göre oynatılamayabilir; Vınvın kendi içinde müzik başlatmaz.',links:[open('TRT Dinle · Arşivden Türk Halk Müziği',TURKU)]};
 if(has(text,/\b(zeki muren|baris manco|70 ler|80 ler|90 lar|arsivden|nostalji|sanat muzigi)\b/))
  return {text:'TRT Arşivden programında eski müzik yayınları ve sanatçı bölümleri var. Açtığın kaydın sanatçısını ve bölümünü kaynağından görebilirsin.',links:[open('TRT Dinle · Arşivden',TRT_ARSIV)]};
 return {text:'Bu eser ya da sanatçı için uygulama içinde oynatılabilir bir kayıt doğrulamadım. TRT Dinle arşivine bakabilir veya ayrı aramayı açıp sanatçının resmî kanalını seçebilirsin. Arama, bağlantıya dokunduğunda yapılır.',links:[open('TRT Dinle',TRT_DINLE),open('YouTube’da sanatçı / eser ara',musicSearch(text))]};
}
const recipes:ReadonlyArray<{match:RegExp;text:string;links:RidLink[]}>= [
 {match:/\b(kuymak|muhlama)\b/,text:'Kuymak/muhlama: Tereyağında mısır ununu yakmadan kavur; suyu azar azar ekleyip karıştır. Kıvam alınca yöresel eriyen peyniri ekle ve kısık ateşte erimesini bekle. Süt ürünleri içerir. Karadeniz’de malzeme ve ölçüler yöreye göre değişir; bağlantı Gümüşhane’nin kayıtlı çeşidini gösterir.',links:[open('Kültür Portalı · Kuymak (Gümüşhane)','https://www.kulturportali.gov.tr/turkiye/gumushane/neyenir/kuymak668123')]},
 {match:/\b(hamsili pilav|hamsi pilavi)\b/,text:'Trabzon usulü hamsili pilav için baharatlı bir pirinç içi hazırla. Temizlenmiş hamsilerle fırın kabını döşe, pilavı içine al ve üstünü tekrar hamsiyle kapatıp fırında pişir. Balık içerir. Ölçü ve hazırlık için yöresel tarifi aç.',links:[open('Kültür Portalı · Trabzon hamsili pilavı','https://www.kulturportali.gov.tr/turkiye/trabzon/neyenir/hamsili-pilav')]},
 {match:/\b(sutlac|hamsikoy sutlaci)\b/,text:'Hamsiköy sütlacında ana malzemeler süt, pirinç ve şeker. Pirinç yumuşayana kadar pişirilir, sütle kıvam alınır, ardından şeker eklenir. Bu tarif süt ürünü içerir; yöresel yapım ayrıntısını kaynağından kontrol edebilirsin.',links:[open('Kültür Portalı · Hamsiköy sütlacı','https://www.kulturportali.gov.tr/portal/hamsikoysutlaci')]},
 {match:/\b(mercimek corbasi|mercimek)\b/,text:'Mercimek çorbası için mercimeği yıkayıp suyla yumuşayana dek pişir. Pürüzsüz kıvam istersen çekebilir, daha akışkan istiyorsan sıcak su ekleyebilirsin. Konya usulü için aşağıdaki yöresel tarife bak; malzemeler evden eve değişebilir.',links:[open('Kültür Portalı · Konya usulü mercimek çorbası','https://www.kulturportali.gov.tr/turkiye/konya/NeYenir/mercimek-corbasi')]},
];
function foodAnswer(text:string):RidAnswer{
 const known=recipes.find(r=>r.match.test(n(text)));
 if(known)return {text:known.text,links:known.links};
 if(has(text,/\b(trabzon|karadeniz|yoresel|yerel)\b/))
  return {text:'Trabzon mutfağından üç farklı seçenek: sıcak bir kahvaltı için kuymak, ana yemek için hamsili pilav, sütlü tatlı için Hamsiköy sütlacı. Birinin adını yazarsan kısaca yapımını anlatabilirim.',links:[open('Trabzon Valiliği · Yöresel yemekler','https://www.trabzon.gov.tr/yoresel-yemeklerimiz')]};
 return {text:'Kuymak, hamsili pilav, Hamsiköy sütlacı ve mercimek çorbası için kaynaklı kısa tarifim var. Başka bir yemek için doğrulanmış ayrıntı vermek yerine Kültür Portalı’ndan arayabilirsin.',links:[open('Kültür Portalı · Türk mutfağı ve yöresel tarifler',KULTUR)]};
}
export function ridGuideAnswer(topic:Exclude<RidTopic,'auto'|'weather'|'news'>,text:string):RidAnswer{
 if(topic==='local')return localAnswer(text);
 if(topic==='vehicle')return vehicleAnswer(text);
 if(topic==='music')return musicAnswer(text);
 return foodAnswer(text);
}
