import { Gauge,MessagesSquare,Phone,Route } from 'lucide-react';
export type RiderView='chats'|'groups'|'calls'|'cockpit';
const items=[
 {id:'chats',label:'Sohbetler',Icon:MessagesSquare},
 {id:'groups',label:'Kortejler',Icon:Route},
 {id:'cockpit',label:'Kokpit',Icon:Gauge},
 {id:'calls',label:'Aramalar',Icon:Phone},
] as const;
export function PilotBottomNav({view,onChange}:{view?:RiderView;onChange:(view:RiderView)=>void}){
 return <nav className="riders-bottom-dock" aria-label="Riders ana menüsü">
  {items.map(({id,label,Icon})=><button key={id} type="button" aria-current={view===id?'page':undefined}
     onClick={()=>onChange(id)} className="riders-dock-item"><span className="riders-dock-icon"><Icon size={19} aria-hidden="true"/></span><span>{label}</span></button>)}
 </nav>;
}
