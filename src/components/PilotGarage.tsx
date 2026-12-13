import type {Ref} from 'react';
import {VinvinSquirrel} from './RidFrog';
import type {Rider} from '../services/pilot';
import { ChainEdge,MotorcycleWatermark } from './RidersMotifs';
import { BrandLogo } from './BrandLogo';
import { ArrowUpRight,Flag,Mic,Route } from 'lucide-react';
import { PilotNewChatButton } from './PilotInbox';

export function PilotGarage({name,online,disabled,onGroups,onNewChat,recent=[],onRecent,ridRef,ridOpen,onRid}:{
  name:string;online:boolean|null;disabled:boolean;onGroups:()=>void;onNewChat:()=>void;recent?:Rider[];onRecent?:(rider:Rider)=>void;ridRef:Ref<HTMLButtonElement>;ridOpen:boolean;onRid:()=>void;
}) {
  return <section className="riders-garage riders-garage-hero mb-1" aria-label="Riders garajı">
    <div className="riders-garage-grid" aria-hidden="true"/>
    <ChainEdge/>
    <div className="riders-garage-body">
      <MotorcycleWatermark/>
      <div className="min-w-0">
        <p className="riders-micro-label"><Flag size={13} aria-hidden="true"/> RIDERS GARAJ</p>
        <h2 className="riders-garage-title">Yol <span>bizim.</span></h2>
        <p className="mt-2 max-w-full break-words text-sm text-[#d1dff4]">Selam, {name}.</p>
      </div>
      <button type="button" ref={ridRef} className="riders-rid-button riders-vinvin-surface" title="Vınvın · Sürüş asistanı"
        aria-label="Vınvın sürüş asistanı" aria-haspopup="dialog" aria-expanded={ridOpen} onClick={onRid}>
        <VinvinSquirrel size={40} className="riders-vinvin-squirrel"/>
        <span className="inline-flex items-center gap-0.5">Vınvın <Mic size={10} aria-hidden="true" data-vinvin-mic=""/></span>
      </button>
      <BrandLogo className="riders-garage-logo rounded-2xl"/>
    </div>
    <div className="riders-garage-footer">
      <span className="riders-online" role="status"><span aria-hidden="true" data-connected={online===true}/>{online===null?'Bağlanıyor…':online?'Bağlı':'Bağlantı yok'}</span>
      <div className="riders-garage-actions">
      <button type="button" aria-label="Kortejler" disabled={disabled} className="riders-garage-action" onClick={onGroups}>
        <Route size={19} aria-hidden="true"/> Kortejler <ArrowUpRight size={16} aria-hidden="true"/>
      </button>
      <PilotNewChatButton onClick={onNewChat}/>
      </div>
    </div>
    {!!recent.length&&<nav className="riders-quick-chat" aria-label="Son görüşülen sürücüler">
      <span className="riders-quick-chat-label">Son görüşülenler</span>
      <div>{recent.map(rider=><button key={rider.id} type="button" title={rider.name}
        aria-label={rider.name+' sohbetini aç'} onClick={()=>onRecent?.(rider)}>
          {Array.from(rider.name.trim())[0]?.toLocaleUpperCase('tr-TR')||'·'}
      </button>)}</div>
    </nav>}
  </section>;
}
