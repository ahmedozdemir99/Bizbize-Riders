import {useEffect,useRef} from 'react';
import {ArrowLeft} from 'lucide-react';
import {PilotContactDirectory} from './PilotContactDirectory';
import type {Rider} from '../services/pilot';

export function RidersPicker({userId,peers,onClose,onSelect}:{userId:string;peers:Rider[];onClose:()=>void;onSelect:(id:string)=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
 return <dialog ref={ref} className="riders-picker" aria-labelledby="riders-picker-title"
  onCancel={ev=>{ev.preventDefault();onClose();}} onClick={ev=>{if(ev.target===ev.currentTarget)onClose();}}>
  <div className="min-w-0">
   <header className="riders-picker-head"><button type="button" className="riders-chat-head-button" aria-label="Sohbetlere dön" autoFocus onClick={onClose}><ArrowLeft size={20}/></button>
    <div><h2 id="riders-picker-title" className="text-lg">Sürücü seç</h2><p className="text-xs text-[#d3c7bc]">Yeni sohbet</p></div>
   </header>
   <PilotContactDirectory key={userId} userId={userId} peers={peers} onSelect={onSelect}/>
  </div>
 </dialog>;
}
