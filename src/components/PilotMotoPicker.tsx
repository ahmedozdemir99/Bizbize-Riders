import {useId,useRef,useState,type KeyboardEvent} from 'react';
import {Search,Play,Square} from 'lucide-react';
import {motoGifAssets} from '../assets/pilotMotoGifAssets';
import {isReadyMotoGif,mediaForReadyMotoGif,motoGifLabel,readyMotoGifIds,readyMotoGifMotifs,type MotoGifCategory,type MotoGifId,type ReadyMotoGifId} from '../services/pilotMotoGif';

const emojiSections={
  surus:[
    ['🏍️','Motosiklet'],['🛵','Scooter'],['🛣️','Yol'],['🏁','Damalı bayrak'],['⛽','Yakıt'],
    ['🔧','Anahtar'],['🧰','Takım çantası'],['🧭','Pusula'],['🗺️','Harita'],['📍','Konum işareti'],
    ['🚦','Trafik lambası'],['🚧','Yol çalışması'],['⚠️','Uyarı'],['🏆','Kupa'],['🪖','Kask'],
  ],
  tepki:[
    ['😀','Neşeli'],['😊','Gülümseme'],['😂','Kahkaha'],['😎','Güneş gözlüğü'],['🤩','Hayranlık'],
    ['😮','Şaşkın'],['😅','Rahatlama'],['🙃','Ters gülümseme'],['🤝','Tokalaşma'],['👍','Onay'],
    ['👌','Tamam'],['🙌','Başarı'],['🙏','Teşekkür'],['👋','Selam'],['🤘','Rock'],
    ['❤️','Kalp'],['🔥','Ateş'],['✨','Işıltı'],['🎉','Kutlama'],['💪','Güç'],
  ],
  mola:[
    ['⛺','Kamp'],['☕','Kahve'],['🫖','Çay'],['🥤','İçecek'],['🍔','Hamburger'],
    ['🌦️','Değişken hava'],['🌧️','Yağmur'],['☀️','Güneş'],['🌄','Gün doğumu'],['🌅','Gün batımı'],
    ['🏔️','Dağ'],['🏞️','Doğa'],['🌲','Ağaç'],['📸','Fotoğraf'],['🎵','Müzik'],
  ],
} as const;
type Tab='emoji'|'gif';
type EmojiCategory='all'|keyof typeof emojiSections;
type GifCategory='all'|MotoGifCategory;
const outline='focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffc186]';
const textForSearch=(value:string)=>value.trim().toLocaleLowerCase('tr').normalize('NFD').replace(/\p{Diacritic}/gu,'').replaceAll('ı','i');

export function PilotMotoGif({id,decorative=false,className,stillOnly=false,showCredit=true}:{
  id:MotoGifId;decorative?:boolean;className?:string;stillOnly?:boolean;showCredit?:boolean;
}) {
  const ready=isReadyMotoGif(id)?mediaForReadyMotoGif(id):null;
  const legacy=ready?null:motoGifAssets[id as keyof typeof motoGifAssets];
  const asset=ready||legacy;
  if(!asset)return null;
  const desc=decorative?'':motoGifLabel(id)+' · Riders GIF';
  return <div className="min-w-0">
    <picture className="block">
      {!stillOnly&&<source media="(prefers-reduced-motion: reduce)" srcSet={asset.still}/>}
      <img src={stillOnly?asset.still:asset.gif} alt={desc} width={ready?.width??144} height={ready?.height??92}
        className={'block h-auto max-w-full rounded-[inherit] object-contain '+(className||'w-40 rounded-lg')}
        decoding="async" loading="lazy" draggable={false}/>
    </picture>
    {!!ready&&!decorative&&showCredit&&<p className="mt-1 text-[10px] leading-tight text-[#b9ccdf]">
      <a href={ready.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline underline-offset-2">{ready.licenseUrl?'Google':'Casanovan'}</a>
      {' · '}{ready.licenseUrl?<a href={ready.licenseUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline underline-offset-2">CC BY 4.0</a>:'Kamu malı'}
    </p>}
  </div>;
}

function FilterRow<T extends string>({current,onChange,options}:{current:T;onChange:(v:T)=>void;options:readonly (readonly [T,string])[]}) {
  return <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kategoriler">
    {options.map(([value,label])=><button key={value} type="button" aria-pressed={current===value} onClick={()=>onChange(value)}
      className={'min-h-9 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold '+outline+' '+(current===value?
        'border-[#6787ac] bg-[#304c6d] text-white':'border-[#3b4d63] bg-[#162335] text-[#c2d3e7] hover:bg-[#24384e]')}>{label}</button>)}
  </div>;
}

function ReadyGifCard({id,active,disabled,onPlay,onChoose}:{
  id:ReadyMotoGifId;active:boolean;disabled:boolean;onPlay:()=>void;onChoose:()=>void;
}) {
  const label=motoGifLabel(id);
  const photo=readyMotoGifMotifs[id].source!=='noto';
  return <div className="relative min-w-0 rounded-xl border border-[#405873] bg-[#152438]">
    <button type="button" disabled={disabled} onClick={onChoose} aria-label={label+' GIF’ini seç'}
      className={'block w-full rounded-xl px-1.5 pb-2 pt-1.5 hover:bg-[#20374e] disabled:opacity-45 '+outline}>
      <div className={'mb-1.5 grid h-[5rem] place-items-center overflow-hidden rounded-lg sm:h-24 '+(photo?'bg-[#182434]':'bg-[#20344c]')}>
        <PilotMotoGif id={id} decorative stillOnly={!active} className={photo?'max-h-[5rem] w-full sm:max-h-24':'h-[4.75rem] w-[4.75rem] sm:h-[5.75rem] sm:w-[5.75rem]'}/>
      </div>
      <span className="block truncate px-0.5 text-center text-xs font-semibold text-[#e0ecfa]">{label}</span>
    </button>
    <button type="button" onClick={onPlay} aria-pressed={active}
      aria-label={label+' GIF önizlemesini '+(active?'duraklat':'oynat')}
      className={'absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full border border-[#506887] bg-[#0d1929]/95 text-[#e8f5ff] '+outline}>
      {active?<Square size={13} aria-hidden="true"/>:<Play size={14} aria-hidden="true"/>}
    </button>
  </div>;
}

export function PilotMotoPicker({onEmoji,onGif,disabled=false,emojiDisabled=false,gifDisabled=false}:{
  onEmoji:(value:string)=>void;onGif:(id:MotoGifId)=>void;
  disabled?:boolean;emojiDisabled?:boolean;gifDisabled?:boolean;
}) {
  const [tab,setTab]=useState<Tab>('emoji');
  const [query,setQuery]=useState('');
  const [emojiType,setEmojiType]=useState<EmojiCategory>('all');
  const [gifType,setGifType]=useState<GifCategory>('all');
  const [playing,setPlaying]=useState<ReadyMotoGifId|null>(null);
  const tabUid=useId();
  const emoji=useRef<HTMLButtonElement>(null);
  const gif=useRef<HTMLButtonElement>(null);
  const term=textForSearch(query);
  const emojis=(emojiType==='all'?Object.values(emojiSections).flat():emojiSections[emojiType])
    .filter(([value,label])=>textForSearch(value+' '+label).includes(term));
  const gifs=readyMotoGifIds.filter(id=>{
    const motif=readyMotoGifMotifs[id];
    return (gifType==='all'||motif.category===gifType)&&textForSearch(motif.label+' '+motif.search).includes(term);
  });
  function changeTab(choice:Tab){setTab(choice);setQuery('');setPlaying(null);}
  function tabKeys(event:KeyboardEvent<HTMLButtonElement>) {
    let next:Tab;
    if(event.key==='Home')next='emoji';
    else if(event.key==='End')next='gif';
    else if(['ArrowLeft','ArrowRight'].includes(event.key))next=tab==='emoji'?'gif':'emoji';
    else return;
    event.preventDefault();changeTab(next);(next==='emoji'?emoji:gif).current?.focus();
  }
  return <div className="space-y-2.5">
    <div role="tablist" aria-label="Emoji veya GIF" className="grid grid-cols-2 gap-1 rounded-xl border border-[#415875] bg-[#111e31] p-1">
      {(['emoji','gif'] as const).map(choice=><button key={choice} ref={choice==='emoji'?emoji:gif}
        id={tabUid+'-'+choice} role="tab" type="button" aria-selected={tab===choice}
        aria-controls={tabUid+'-'+choice+'-panel'} tabIndex={tab===choice?0:-1}
        onClick={()=>changeTab(choice)} onKeyDown={tabKeys}
        className={'min-h-10 rounded-lg px-2.5 text-sm font-semibold '+outline+' '+(tab===choice?'bg-[#28445f] text-white':'text-[#b9ccdf] hover:bg-white/5')}>
        {choice==='emoji'?'Emoji':'Riders GIF'}
      </button>)}
    </div>
    <label className="flex min-h-11 items-center gap-2 rounded-xl border border-[#405873] bg-[#122038] px-3 text-[#b9cce1]">
      <Search size={17} aria-hidden="true"/>
      <input type="search" autoComplete="off" aria-label={tab==='emoji'?'Emoji ara':'GIF ara'} placeholder={tab==='emoji'?'Emoji ara…':'GIF ara…'}
        className="min-w-0 flex-1 bg-transparent py-2 text-base text-white outline-none placeholder:text-[#a8bfd8]" value={query}
        onChange={event=>{setQuery(event.target.value);setPlaying(null);}}/>
    </label>
    <div id={tabUid+'-emoji-panel'} role="tabpanel" aria-labelledby={tabUid+'-emoji'} hidden={tab!=='emoji'}>
      {tab==='emoji'&&<div className="space-y-2">
        <FilterRow<EmojiCategory> current={emojiType} onChange={setEmojiType} options={ [['all','Hepsi'],['surus','Sürüş'],['mola','Mola'],['tepki','Tepkiler']] }/>
        {!!emojis.length?<div className="grid grid-cols-6 gap-1 rounded-xl border border-[#36465e] p-1.5 sm:grid-cols-8">
          {emojis.map(([value,label])=><button type="button" key={value}
            aria-label={label+' emojisini ekle'} disabled={disabled||emojiDisabled} onClick={()=>onEmoji(value)}
            className={'min-h-11 min-w-0 rounded-lg text-xl hover:bg-[#22364e] disabled:opacity-45 '+outline}>{value}</button>)}
        </div>:<p role="status" className="py-3 text-sm text-[#bdcee2]">Bu aramaya uygun emoji yok.</p>}
      </div>}
    </div>
    <div id={tabUid+'-gif-panel'} role="tabpanel" aria-labelledby={tabUid+'-gif'} hidden={tab!=='gif'}>
      {tab==='gif'&&<div className="space-y-2">
        <FilterRow<GifCategory> current={gifType} onChange={type=>{setGifType(type);setPlaying(null);}} options={ [['all','Hepsi'],['pist','Pist'],['surus','Sürüş'],['tepki','Tepkiler']] }/>
        {!!gifs.length?<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {gifs.map(id=><ReadyGifCard key={id} id={id} active={playing===id} disabled={disabled||gifDisabled}
            onPlay={()=>setPlaying(playing===id?null:id)} onChoose={()=>{setPlaying(null);onGif(id);}}/>)}
        </div>:<p role="status" className="py-3 text-sm text-[#bdcee2]">Bu aramaya uygun GIF yok.</p>}
        <p className="text-xs leading-5 text-[#b9ccdf]">GIF’i seçince önce taslağa eklenir. {' '}
          <a className="font-semibold underline underline-offset-2" href="/riders-ready/ATTRIBUTION.txt" target="_blank" rel="noopener noreferrer">Kaynaklar ve lisanslar</a>
        </p>
      </div>}
    </div>
  </div>;
}
