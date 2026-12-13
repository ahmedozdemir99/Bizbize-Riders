import {createRoot} from 'react-dom/client';
import {PilotQuote,PilotReplyDraft} from '../../src/components/PilotDirectMessageExtras';
import type {DirectReply,Session} from '../../src/services/pilot';
import '../../src/index.css';

const session:Session={token:'synthetic-only',user:{id:'self',name:'Ada'}};
const photo:DirectReply={id:'private-photo',senderId:'peer',text:'Ek dosya',attachment:{label:'Kask.png',mime:'image/png'}};
const pdf:DirectReply={id:'private-pdf',senderId:'peer',text:'Ek dosya',attachment:{label:'Rota.pdf',mime:'application/pdf'}};
const location:DirectReply={id:'static-location',senderId:'peer',text:'Konum',location:{latitude:41.01,longitude:39.72}};
const draft={id:'private-photo',senderId:'peer',recipientId:'self',text:'[Riders eki] Kask.png',createdAt:'2026-12-13T10:00:00.000Z'};
createRoot(document.getElementById('root')!).render(<main className="max-w-full p-3">
  <section aria-label="Received quote"><PilotQuote quote={photo} selfId="self" peerName="Deniz" session={session}/></section>
  <section aria-label="Draft quote"><PilotReplyDraft message={draft} selfId="self" peerName="Deniz" session={session} onCancel={()=>{}}/></section>
  <section aria-label="Document quote"><PilotQuote quote={pdf} selfId="self" peerName="Deniz" session={session}/></section>
  <section aria-label="Map quote"><PilotQuote quote={location} selfId="self" peerName="Deniz" session={session}/></section>
</main>);
