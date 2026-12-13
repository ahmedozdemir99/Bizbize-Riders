import {Check,CheckCheck,MoreHorizontal,Reply,SmilePlus,Trash2,X} from 'lucide-react';
import {DIRECT_REACTIONS,DIRECT_REACTION_LABELS,type DirectReaction} from '../../shared/directReactions';
import type {Message,Session} from '../services/pilot';
import {attachmentLabel} from '../services/pilotAttachment';
import {PilotAttachment} from './PilotAttachment';
import {decodePilotLocation} from '../services/pilotLocation';
import {PilotLocationMapPreview,validPilotPreviewPoint} from './PilotLocationMapPreview';

export function pilotQuoteLabel(text:string){
 if(text.startsWith('[Riders konumu] '))return 'Konum';
 if(text.startsWith('[Riders eki] '))return 'Ek dosya';
 if(text.startsWith('[Riders GIF v1] '))return 'GIF';
 return text.slice(0,160);
}
export function PilotQuote({quote,selfId,peerName,session}:{quote:NonNullable<Message['replyTo']>;selfId:string;peerName:string;session?:Session}){
 return <blockquote className="riders-message-quote mb-2 min-w-0 px-2 py-1.5 text-xs">
   <p className="truncate font-semibold text-[#c0e8ff]">{quote.senderId===selfId?'Sen':peerName}</p>
   {quote.attachment&&session
     ? <div className="mt-1"><PilotAttachment id={quote.id} label={quote.attachment.label} mediaType={quote.attachment.mime} session={session} kind="quote"/></div>
     : quote.location&&validPilotPreviewPoint(quote.location)
       ? <div className="mt-1"><PilotLocationMapPreview location={quote.location} compact showLink={false}/></div>
       : <p className="line-clamp-2 break-words text-[#d3deef]">{quote.text}</p>}
 </blockquote>;
}
export function PilotReplyDraft({message,selfId,peerName,onCancel,session}:{message:Message;selfId:string;peerName:string;onCancel:()=>void;session?:Session}){
 const attached=attachmentLabel(message.text),location=decodePilotLocation(message.text);
 return <div className="riders-quote-draft flex items-center gap-2 px-3 py-2">
   <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#c0e8ff]">{message.senderId===selfId?'Kendi mesajını yanıtlıyorsun':peerName+' kişisini yanıtlıyorsun'}</p>
   {attached&&session
     ? <div className="mt-1"><PilotAttachment id={message.id} label={attached} session={session} kind="quote"/></div>
     : location
       ? <div className="mt-1"><PilotLocationMapPreview location={location} compact showLink={false}/></div>
       : <p className="truncate text-xs text-[#d3deef]">{pilotQuoteLabel(message.text)}</p>}</div>
   <button type="button" onClick={onCancel} aria-label="Yanıtı kaldır" className="grid size-8 shrink-0 place-items-center rounded-lg border border-[#566987]"><X size={15}/></button>
 </div>;
}
export function PilotMessageTools({message,mine,clock,onReply,onReact,onHide}:{message:Message;mine:boolean;clock:string;onReply:()=>void;onHide:()=>void;onReact:(emoji:DirectReaction|null)=>void}){
 const ownReaction=message.reactions?.find(r=>r.mine)?.emoji;
 const counts=DIRECT_REACTIONS.map(emoji=>({emoji,count:message.reactions?.filter(r=>r.emoji===emoji).length||0})).filter(r=>r.count);
 const close=(node:HTMLElement)=>{const panel=node.closest('details');if(panel)panel.open=false;};
 return <div className="mt-0.5">
   <div className="riders-message-meta flex min-h-8 flex-wrap items-center gap-1">
     {!!counts.length&&<div className="flex min-w-0 flex-wrap gap-1" aria-label="Mesaj tepkileri">{counts.map(({emoji,count})=><button
       type="button" key={emoji} aria-label={DIRECT_REACTION_LABELS[emoji]+' tepkisi, '+count} aria-pressed={ownReaction===emoji}
       onClick={()=>onReact(ownReaction===emoji?null:emoji)} className="riders-message-reaction min-h-7 rounded-full px-1.5 text-xs">{emoji}{count>1&&<span className="ml-1">{count}</span>}</button>)}</div>}
     <time dateTime={message.createdAt} className="ml-auto whitespace-nowrap text-[10px] tabular-nums text-[#ccd6e8]">{clock}</time>
     {mine&&(message.read?<CheckCheck size={14} role="img" aria-label="Okundu" className="shrink-0 text-[#9bdfff]"/>:
       <Check size={14} role="img" aria-label="Gönderildi" className="shrink-0 text-[#ccd6e8]"/>)}
   </div>
   <details className="riders-message-menu group" name="riders-direct-message-menu">
     <summary aria-label="Mesaj seçenekleri" title="Mesaj seçenekleri"
       className="grid size-8 cursor-pointer list-none place-items-center rounded-full text-[#d9e7f8] hover:bg-white/10 focus-visible:outline-2 [&::-webkit-details-marker]:hidden"><MoreHorizontal size={17} aria-hidden="true"/></summary>
     <div className="riders-message-menu-panel min-w-0 space-y-2 rounded-xl px-2 pb-2 pt-1">
       <div className="flex flex-wrap items-center gap-1">
         <button type="button" aria-label="Mesajı yanıtla" onClick={event=>{close(event.currentTarget);onReply();}}
           className="riders-message-menu-action"><Reply size={15} aria-hidden="true"/> Alıntıla</button>
         <button type="button" aria-label="Mesajı sil" onClick={event=>{close(event.currentTarget);onHide();}}
           className="riders-message-menu-action text-[#ffc3d3]"><Trash2 size={15} aria-hidden="true"/> Benden sil</button>
       </div>
       <div className="flex flex-wrap items-center gap-0.5" aria-label="Tepki ver">
         <SmilePlus size={13} aria-hidden="true" className="mx-1 text-[#a9bbd8]"/>
         {DIRECT_REACTIONS.map(emoji=><button key={emoji} type="button" aria-label={DIRECT_REACTION_LABELS[emoji]} aria-pressed={ownReaction===emoji}
           className="grid size-9 place-items-center rounded-lg text-base hover:bg-[#293d5c] aria-pressed:bg-[#394b68]" onClick={event=>{
             close(event.currentTarget);onReact(ownReaction===emoji?null:emoji);
           }}>{emoji}</button>)}
       </div>
     </div>
   </details>
 </div>;
}
