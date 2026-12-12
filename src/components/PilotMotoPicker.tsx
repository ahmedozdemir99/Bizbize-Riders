import {useId,useRef,useState,type KeyboardEvent} from 'react';
import {motoGifAssets} from '../assets/pilotMotoGifAssets';
import {motoGifIds,motoGifLabel,type MotoGifId} from '../services/pilotMotoGif';

const emojiOptions=[
  ['🏍️','Motosiklet'],['🛵','Scooter'],['🛣️','Yol'],['🏁','Damalı bayrak'],['⛽','Yakıt'],['🔧','Anahtar'],
  ['🧭','Pusula'],['🗺️','Harita'],['📍','Konum işareti'],['⛺','Kamp'],['☕','Kahve'],['🌦️','Değişken hava'],
  ['😀','Neşeli'],['😊','Gülümseme'],['😂','Kahkaha'],['😎','Güneş gözlüğü'],['🤝','Tokalaşma'],['👍','Onay'],
  ['🙌','Kutlama'],['🙏','Teşekkür'],['❤️','Kalp'],['🔥','Ateş'],['✨','Işıltı'],['👋','Selam'],
] as const;
const tileFocus='focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffc186]';
type Tab='emoji'|'gif';

export function PilotMotoGif({id,decorative=false,className}:{
  id:MotoGifId;decorative?:boolean;className?:string;
}) {
  const asset=motoGifAssets[id];
  if(!asset)return null;
  return <picture className="block">
    <source media="(prefers-reduced-motion: reduce)" srcSet={asset.still}/>
    <img src={asset.gif} alt={decorative?'':motoGifLabel(id)+' · Riders GIF'}
      width={144} height={92} className={'block h-auto max-w-full rounded-lg '+(className||'')} decoding="async" draggable={false}/>
  </picture>;
}

export function PilotMotoPicker({onEmoji,onGif,disabled=false,emojiDisabled=false,gifDisabled=false}:{
  onEmoji:(value:string)=>void;onGif:(id:MotoGifId)=>void;
  disabled?:boolean;emojiDisabled?:boolean;gifDisabled?:boolean;
}) {
  const [tab,setTab]=useState<Tab>('emoji');
  const tabUid=useId();
  const emoji=useRef<HTMLButtonElement>(null);
  const gif=useRef<HTMLButtonElement>(null);
  function tabKeys(event:KeyboardEvent<HTMLButtonElement>) {
    let next:Tab;
    if(event.key==='Home')next='emoji';
    else if(event.key==='End')next='gif';
    else if(['ArrowLeft','ArrowRight'].includes(event.key))next=tab==='emoji'?'gif':'emoji';
    else return;
    event.preventDefault();setTab(next);
    (next==='emoji'?emoji:gif).current?.focus();
  }
  return <div className="space-y-2">
    <div role="tablist" aria-label="Emoji veya GIF" className="grid grid-cols-2 gap-1 rounded-xl border border-[#36465e] bg-[#101a28] p-1">
      {(['emoji','gif'] as const).map(choice=><button key={choice} ref={choice==='emoji'?emoji:gif}
        id={tabUid+'-'+choice} role="tab" type="button" aria-selected={tab===choice}
        aria-controls={tabUid+'-'+choice+'-panel'} tabIndex={tab===choice?0:-1}
        onClick={()=>setTab(choice)} onKeyDown={tabKeys}
        className={'min-h-10 rounded-lg px-2.5 text-sm font-semibold '+tileFocus+' '+(tab===choice?'bg-[#28445f] text-white':'text-[#b9ccdf] hover:bg-white/5')}>
        {choice==='emoji'?'Emoji':'Riders GIF'}
      </button>)}
    </div>
    <div id={tabUid+'-emoji-panel'} role="tabpanel" aria-labelledby={tabUid+'-emoji'} hidden={tab!=='emoji'}>
      {tab==='emoji'&&<div className="grid grid-cols-6 gap-1 rounded-xl border border-[#36465e] p-1.5">
        {emojiOptions.map(([value,label])=><button type="button" key={value}
          aria-label={label+' emojisini ekle'} disabled={disabled||emojiDisabled} onClick={()=>onEmoji(value)}
          className={'min-h-11 min-w-0 rounded-lg text-lg hover:bg-white/5 disabled:opacity-45 '+tileFocus}>{value}</button>)}
      </div>}
    </div>
    <div id={tabUid+'-gif-panel'} role="tabpanel" aria-labelledby={tabUid+'-gif'} hidden={tab!=='gif'}>
      {tab==='gif'&&<div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {motoGifIds.map(id=><button type="button" key={id} disabled={disabled||gifDisabled}
          aria-label={motoGifLabel(id)+' GIF’ini seç'} onClick={()=>onGif(id)}
          className={'flex min-w-0 flex-col rounded-xl border border-[#36465e] bg-[#141e2e] p-1.5 text-left hover:bg-[#223349] disabled:opacity-45 '+tileFocus}>
          <PilotMotoGif id={id} decorative className="w-full"/>
          <span className="w-full px-1 pt-1.5 text-center text-xs font-medium text-[#dbe6f4]">{motoGifLabel(id)}</span>
        </button>)}
      </div>}
    </div>
    {tab==='gif'&&<p className="text-xs text-[#aebed3]">Riders’a özel GIF’ler · Seçim mesajı doğrudan göndermez.</p>}
  </div>;
}
