import {Check,CheckCheck,Reply,SmilePlus,Trash2,X} from 'lucide-react';
import {DIRECT_REACTIONS,DIRECT_REACTION_LABELS,type DirectReaction} from '../../shared/directReactions';
import type {Message} from '../services/pilot';

export function pilotQuoteLabel(text:string){
 if(text.startsWith('[Riders konumu] '))return 'Konum';
 if(text.startsWith('[Riders eki] '))return 'Ek dosya';
 if(text.startsWith('[Riders GIF v1] '))return 'GIF';
 return text.slice(0,160);
}
export function PilotQuote({quote,selfId,peerName}:{quote:NonNullable<Message['replyTo']>;selfId:string;peerName:string}){
 return <blockquote className="mb-2 min-w-0 border-l-2 border-[#ff9bbd] bg-black/20 px-2 py-1 text-xs">
   <p className="truncate font-semibold text-[#c0e8ff]">{quote.senderId===selfId?'Sen':peerName}</p>
   <p className="line-clamp-2 break-words text-[#d3deef]">{quote.text}</p>
 </blockquote>;
}
export function PilotReplyDraft({message,selfId,peerName,onCancel}:{message:Message;selfId:string;peerName:string;onCancel:()=>void}){
 return <div className="flex items-center gap-2 border-t border-[#303c53] px-3 py-2">
   <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#c0e8ff]">{message.senderId===selfId?'Kendi mesajını yanıtlıyorsun':peerName+' kişisini yanıtlıyorsun'}</p>
   <p className="truncate text-xs text-[#d3deef]">{pilotQuoteLabel(message.text)}</p></div>
   <button type="button" onClick={onCancel} aria-label="Yanıtı kaldır" className="grid size-8 shrink-0 place-items-center rounded-lg border border-[#566987]"><X size={15}/></button>
 </div>;
}
export function PilotMessageTools({message,mine,clock,onReply,onReact,onHide}:{message:Message;mine:boolean;clock:string;onReply:()=>void;onHide:()=>void;onReact:(emoji:DirectReaction|null)=>void}){
 const ownReaction=message.reactions?.find(r=>r.mine)?.emoji;
 const counts=DIRECT_REACTIONS.map(emoji=>({emoji,count:message.reactions?.filter(r=>r.emoji===emoji).length||0})).filter(r=>r.count);
 return <div className="mt-1 space-y-1">
   {!!counts.length&&<div className="flex flex-wrap gap-1" aria-label="Mesaj tepkileri">{counts.map(({emoji,count})=><button
     type="button" key={emoji} aria-label={DIRECT_REACTION_LABELS[emoji]+' tepkisi, '+count} aria-pressed={ownReaction===emoji}
     onClick={()=>onReact(ownReaction===emoji?null:emoji)} className="min-h-8 rounded-full border border-[#4d7497] px-2 text-xs">{emoji} {count}</button>)}</div>}
   <div className="flex min-h-7 flex-wrap items-center gap-1">
     <button type="button" aria-label="Mesajı yanıtla" title="Alıntıla ve yanıtla" onClick={onReply} className="grid size-7 place-items-center rounded-md text-[#c0dcf5] hover:bg-black/25"><Reply size={15}/></button>
     <details className="min-w-0">
       <summary aria-label="Tepki ver" title="Tepki ver" className="grid size-7 cursor-pointer list-none place-items-center rounded-md text-[#c0dcf5] hover:bg-black/25"><SmilePlus size={15}/></summary>
       <div className="mt-1 flex flex-wrap gap-1 rounded-lg border border-[#4a6381] bg-[#0d192d] p-1">
       {DIRECT_REACTIONS.map(emoji=><button key={emoji} type="button" aria-label={DIRECT_REACTION_LABELS[emoji]} aria-pressed={ownReaction===emoji}
         className="grid size-8 place-items-center rounded-lg hover:bg-[#293d5c]" onClick={event=>{
           const details=event.currentTarget.closest('details'); if(details)details.open=false; onReact(ownReaction===emoji?null:emoji);
         }}>{emoji}</button>)}</div>
     </details>
     <button type="button" aria-label="Mesajı sil" title="Benden sil" onClick={onHide} className="grid size-8 place-items-center rounded-md text-[#f8b5cc] hover:bg-black/25"><Trash2 size={15}/></button>
     <time dateTime={message.createdAt} className="ml-auto text-[11px] text-[#c5d2e6]">{clock}</time>
     {mine&&(message.read?<CheckCheck size={17} role="img" aria-label="Okundu" className="text-[#9bdfff]"/>:
       <Check size={16} role="img" aria-label="Gönderildi" className="text-[#d3deef]"/>)}
   </div>
 </div>;
}
