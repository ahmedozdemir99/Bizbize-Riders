import {contactCodeFromHash,pilotAndroidContactIntent} from './services/pilotContactLink';
import {useHiddenPilotContacts} from './hooks/useHiddenPilotContacts';
import {RidersEngraving} from './components/RidersMotifs';
import {PilotDriverIdentity,PilotDriverProfile} from './components/PilotDriverProfile';
import {cameraFacing,cameraLabel,cameraSwitchNotice,oppositeCamera,switchPilotCamera,type CameraFacing} from './services/pilotCamera';
import {PilotCallStage} from './components/PilotCallStage';
import {usePilotChatViewport} from './hooks/usePilotChatViewport';
import {beginNativeCallAudio} from './services/nativeCallAudio';
import {PilotPairAndroid} from './components/PilotPairAndroid';
import {PilotRidButton} from './components/RidFrog';
import {ridContactMatches,ridVoiceExamples,type RidCommand,type RidCommandResult} from './services/ridAppCommands';
import {PilotSwipeQuote} from './components/PilotSwipeQuote';
import {PilotKask} from './components/PilotKask';
import {PilotMotoGif} from './components/PilotMotoPicker';
import {encodeMotoGif,parseMotoGif} from './services/pilotMotoGif';
import { PilotBottomNav,type RiderView } from './components/PilotBottomNav';
import { PilotGoogleMapLink, PilotSharedLiveLocation } from './components/PilotLocationMapPreview';
import {PilotMessageTools,PilotQuote,PilotReplyDraft} from './components/PilotDirectMessageExtras';
import {usePilotReadReceipts} from './hooks/usePilotReadReceipts';
import type {DirectReaction} from '../shared/directReactions';
import { PilotInbox } from './components/PilotInbox';
import { RidersPicker } from './components/RidersPicker';
import { PilotGarage } from './components/PilotGarage';
import { PilotAttachment } from './components/PilotAttachment';
import { PilotStaticLocation } from './components/PilotStaticLocation';
import { PilotChatComposer } from './components/PilotChatComposer';
import { attachmentLabel,fileLimit,fileTypes,uploadAttachment } from './services/pilotAttachment';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, MoreVertical, Settings, History, LogOut, Phone, PhoneOff, Video, Copy, Mic, MicOff, VideoOff,Wind,Trash2 } from 'lucide-react';
import { PilotRouteWeather } from './components/PilotRouteWeather';
import { PilotRideTools } from './components/PilotRideTools';
import { decodePilotLocation, encodePilotLocation, type PilotLocation } from './services/pilotLocation';
import { PilotBackupArchive } from './components/PilotBackupArchive';
import { PilotRideGroups,type PilotGroupRidHandle } from './components/PilotRideGroups';
import { PilotCallHistory } from './components/PilotCallHistory';
import { BrandLogo } from './components/BrandLogo';
import { api, callPath, isDesktopWeb, isInstalled, isLiveInvite, otherRider, peerQuery, PilotError, readPilotSession, takePilotInvite, writePilotSession, type Call, type Message, type Rider, type Session, type Signal } from './services/pilot';
import { disablePilotPush, enablePilotPush, readPilotPushEnabled, testPilotPush } from './services/pilotPush';
import {createPilotTurnLookup} from './services/pilotTurn';
import { isRidersAndroid, isRidersAndroidBuild, ridersAndroid, type AndroidIntent } from './services/androidPush';

const stamp = new Intl.DateTimeFormat('tr-TR', { hour:'2-digit', minute:'2-digit' });
type Connected = { pc: RTCPeerConnection; local: MediaStream; candidates: RTCIceCandidateInit[]; signalIds: Set<string>; call: Call | null; connectedAt?: number; };
type Intent = AndroidIntent;
type LiveRow = PilotLocation & {id:string;senderId:string;recipientId:string;updatedAt:string;expiresAt:string;accuracy?:number|null};

function errorLabel(error: unknown, fallback: string) {
  if (error instanceof PilotError) {
    if (error.status === 401 || error.status === 403) return 'Davet kodu veya oturum doğrulanamadı.';
    if (error.status === 429) return 'Çok fazla işlem yapıldı. Biraz bekleyip tekrar dene.';
    if (error.status === 409) return 'Bu işlem artık geçerli değil. Tekrar dene.';
    return fallback;
  }
  if (error instanceof DOMException && error.name === 'NotAllowedError') return 'Mikrofon veya kamera izni verilmedi.';
  return fallback;
}

function IncomingCallScreen({ call, caller, onAccept, onReject }: {
  call: Call;
  caller: string;
  onAccept: () => void;
  onReject: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  const video = call.kind === 'video';
  return (
    <dialog ref={dialog} aria-labelledby="incoming-call-name" aria-describedby="incoming-call-kind"
      onCancel={event => event.preventDefault()}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-y-auto border-0 bg-[#101827] text-zinc-100 backdrop:bg-[#101827]"
      style={{backgroundImage:'radial-gradient(ellipse at 50% 22%, #35243d 0%, #1b2940 45%, #090e1a 72%)'}}>
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col items-center justify-between gap-10 px-5 text-center"
        style={{paddingTop:'max(32px, env(safe-area-inset-top, 0px))',paddingBottom:'max(32px, env(safe-area-inset-bottom, 0px))'}}>
        <div className="flex flex-col items-center gap-3">
          <BrandLogo className="h-12 w-12 rounded-2xl" />
          <p className="text-xs font-semibold uppercase tracking-widest text-[#d4e0f3]">BizBize Riders</p>
        </div>
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-4">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border border-[#a8d6ff]/40 bg-[#391e37]/70 text-[#ffc0d3] shadow-xl shadow-[#68435e]/40" aria-hidden="true">
            {video ? <Video size={40} /> : <Phone size={40} />}
          </div>
          <p id="incoming-call-kind" className="text-base font-medium text-[#ffc0d3]">{video ? 'Gelen görüntülü arama' : 'Gelen sesli arama'}</p>
          <h2 id="incoming-call-name" className="w-full break-words text-3xl font-bold sm:text-4xl">{caller}</h2>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:gap-5">
          <button type="button" onClick={onReject} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl bg-red-700 px-3 py-3 font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
            <PhoneOff size={26} aria-hidden="true" />Reddet
          </button>
          <button type="button" onClick={onAccept} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl bg-green-700 px-3 py-3 font-semibold text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
            {video ? <Video size={26} aria-hidden="true" /> : <Phone size={26} aria-hidden="true" />}Cevapla
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default function Pilot({lockedCallOnly=false}:{lockedCallOnly?:boolean}={}) {
  const lockInvite=useRef<AndroidIntent|null>(null);
  const [lockedCaller,setLockedCaller]=useState('BizBize Riders');
  const [session,setSession] = useState(readPilotSession);
  const [contactCode,setContactCode]=useState(()=>lockedCallOnly?'':contactCodeFromHash(window.location.hash));
  const openedContact=useRef('');
  const [peers,setPeers] = useState<Rider[]>([]);
  const [recentRiders,setRecentRiders]=useState<Rider[]>([]);
  const {hidden,saveHidden}=useHiddenPilotContacts(session?.user.id);
  const visiblePeers=peers.filter(rider=>!hidden.includes(rider.id));
  const visibleRecent=recentRiders.filter(rider=>!hidden.includes(rider.id));
  const [peerId,setPeerId] = useState('');
  const [messages,setMessages] = useState<Message[]>([]);
  const chatReadVersion=useRef(0);
  const [draft,setDraft] = useState('');
  const [kaskOpen,setKaskOpen] = useState(false);
  const kaskTrigger=useRef<HTMLButtonElement>(null);
  const ridReturn=useRef<HTMLButtonElement|null>(null);
  const ridGroup=useRef<PilotGroupRidHandle>(null);
  function openRid(target?:HTMLButtonElement){ridReturn.current=target??kaskTrigger.current;setKaskOpen(true);}
  function closeRid(){setKaskOpen(false);const returnTo=ridReturn.current;requestAnimationFrame(()=>{if(returnTo?.isConnected)returnTo.focus();});}
  const [rideSummaryDraft,setRideSummaryDraft]=useState('');
  const [replyDraft,setReplyDraft]=useState<{peer:string;message:Message}|null>(null);
  const messageList=useRef<HTMLDivElement>(null);
  const [locationPreview,setLocationPreview]=useState<{target:string;location:PilotLocation}|null>(null);
  const [locating,setLocating]=useState(false);
  const [livePeer,setLivePeer]=useState<{peerId:string;rows:LiveRow[]}|null>(null);
  const [userName,setUserName] = useState('');
  const [accessCode,setAccessCode] = useState('');
  const [pairMode,setPairMode]=useState(false);
  const [pairCode,setPairCode]=useState('');
  const [linkLoaded,setLinkLoaded] = useState(false);
  const [inviteMode,setInviteMode] = useState(false);
  const openAndroidSignup=isRidersAndroidBuild()&&!inviteMode&&!linkLoaded;
  const [busy,setBusy] = useState('');
  const [notice,setNotice] = useState('');
  const [online,setOnline] = useState<boolean | null>(null);
  const [profileOpen,setProfileOpen]=useState(false);
  const [pushOpen,setPushOpen] = useState(false);
  const [pushEnabled,setPushEnabled]=useState<boolean|null>(null);
  useEffect(()=>{
    if(!pushOpen||!session)return;
    let current=true;
    setPushEnabled(null);
    const refresh=()=>{void readPilotPushEnabled().then(value=>{if(current)setPushEnabled(value);});};
    refresh();
    const onVisible=()=>{if(!document.hidden)refresh();};
    document.addEventListener('visibilitychange',onVisible);
    return()=>{current=false;document.removeEventListener('visibilitychange',onVisible);};
  },[pushOpen,session]);
  const [historyOpen,setHistoryOpen] = useState(false);
  const [groupsOpen,setGroupsOpen]=useState(false);
  const [pickerOpen,setPickerOpen]=useState(false);
  const [routeOpen,setRouteOpen]=useState(false);
  const routeTrigger=useRef<HTMLButtonElement>(null);
  const [homeView,setHomeView]=useState<'garage'|'chats'|'cockpit'>('garage');
  const [incoming,setIncoming] = useState<Call | null>(null);
  useEffect(()=>{if(incoming){setGroupsOpen(false);setHistoryOpen(false);setPickerOpen(false);}},[incoming]);
  const [active,setActive] = useState<Call | null>(null);
  const [connecting,setConnecting] = useState(false);
  const [connectingKind,setConnectingKind]=useState<Call['kind']|null>(null);
  const captureAttempt=useRef(0);
  const [media,setMedia] = useState<{local?:MediaStream;remote?:MediaStream}>({});
  const [callStatus,setCallStatus] = useState('');
  const [muted,setMuted]=useState(false);
  const [cameraOff,setCameraOff]=useState(false);
  const rtc = useRef<Connected | null>(null);
  const [facing,setFacing]=useState<CameraFacing>('user');
  const [cameraBusy,setCameraBusy]=useState(false);
  const [cameraNote,setCameraNote]=useState('');
  const cameraJob=useRef<Connected|null>(null);
  const [turn]=useState(()=>createPilotTurnLookup(targetSession=>api('/turn',targetSession,'POST')));
  useEffect(()=>{
    if(session&&(peerId||incoming))turn.prefetch(session);
  },[session,peerId,incoming?.id,turn]);
  useEffect(()=>()=>turn.clear(session),[session,turn]);

  const peerRef = useRef(peerId); peerRef.current = peerId;
  const seenCall = useRef(new Set<string>());
  const pending = useRef<Intent[]>([]);
  const peer = peers.find(rider => rider.id === peerId);
  const callAudio=useRef<ReturnType<typeof beginNativeCallAudio>|null>(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const remoteMedia = useRef<HTMLVideoElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const uninstalledIphone = !isDesktopWeb()&&!isInstalled();
  const uninstalledAndroid = /Android/i.test(navigator.userAgent)&&!isRidersAndroid()&&!isInstalled();
  const testPushReceipt = useRef(0);
  const localMedia = useRef<HTMLVideoElement>(null);
  const chatViewport=usePilotChatViewport(!!session&&!!peer&&!lockedCallOnly);
  const stickToEnd=useRef(true);
  const lastChat=useRef('');
  const newest=messages.at(-1)?.id;

  function clearRtc(expected?: Connected) {
    if (expected && rtc.current !== expected) return;
    const live = rtc.current;
    rtc.current = null;cameraJob.current=null;
    live?.pc.close();
    live?.local.getTracks().forEach(track=>track.stop());
    callAudio.current?.stop();callAudio.current=null;
    if (mounted.current) { setMedia({});setActive(null);setCallStatus('');setConnecting(false);setConnectingKind(null);setMuted(false);setCameraOff(false);setFacing('user');setCameraBusy(false);setCameraNote(''); }
  }

  useEffect(() => {
    mounted.current=true;
    return () => { mounted.current=false; clearRtc(); };
  },[]);
  useEffect(()=>{
    if(lockedCallOnly)return;
    const getInvite=()=>{
      const code=takePilotInvite();
      if(!session&&code){setAccessCode(code);setLinkLoaded(true);}
    };
    getInvite();
    window.addEventListener('hashchange',getInvite);
    return()=>window.removeEventListener('hashchange',getInvite);
  },[session]);
  useEffect(()=>{
    if(lockedCallOnly)return;
    const detect=()=>{const code=contactCodeFromHash(window.location.hash);if(code)setContactCode(code);};
    window.addEventListener('hashchange',detect);
    let active=true;
    const read=()=>{void ridersAndroid.contactLink().then(result=>{if(active&&result.code&&/^[a-f0-9]{32}$/.test(result.code))setContactCode(result.code);}).catch(()=>{});};
    const listener=isRidersAndroid()?ridersAndroid.addListener('intent',read).then(handle=>{read();return handle;}).catch(()=>null):null;
    return()=>{active=false;window.removeEventListener('hashchange',detect);void listener?.then(handle=>handle?.remove());};
  },[lockedCallOnly]);
  useEffect(()=>{
    if(!session||!contactCode||peer||incoming||groupsOpen||historyOpen||openedContact.current===contactCode)return;
    openedContact.current=contactCode;setPickerOpen(true);
  },[session,contactCode,peer,incoming,groupsOpen,historyOpen]);
  function consumeContact(){
    setContactCode('');openedContact.current='';
    if(contactCodeFromHash(window.location.hash))history.replaceState(history.state,'','/');
  }
  useEffect(()=>{ if(localMedia.current)localMedia.current.srcObject=media.local??null; },[media.local]);
  useEffect(()=>{ if(remoteMedia.current){remoteMedia.current.srcObject=media.remote??null; void remoteMedia.current.play().catch(()=>{});} },[media.remote,media.local]);
  useEffect(()=>{
    const scroller=messageList.current;if(!scroller)return;
    if(lastChat.current!==peerId){lastChat.current=peerId;stickToEnd.current=true;}
    if(stickToEnd.current)scroller.scrollTop=scroller.scrollHeight;
  },[newest,peerId]);
  useEffect(()=>{
    const scroller=messageList.current;if(!scroller||typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(()=>{if(stickToEnd.current)scroller.scrollTop=scroller.scrollHeight;});
    observer.observe(scroller);
    if(scroller.firstElementChild)observer.observe(scroller.firstElementChild);
    return()=>observer.disconnect();
  },[peerId]);

  async function authSubmit(event: FormEvent) {
    event.preventDefault();
    if(busyRef.current||uninstalledIphone)return;
    setNotice('');busyRef.current=true;setBusy('auth');
    try {
      const result=await api<Session>(openAndroidSignup?'/session/android-signup':'/session',null,'POST',{name:userName.trim(),...(!openAndroidSignup?{accessCode:accessCode.trim()}:{})});
      if(typeof result.token!=='string'||typeof result.user?.id!=='string')throw new Error('Session invalid');
      writePilotSession(result);setSession(result);setAccessCode('');setLinkLoaded(false);
    } catch(error){
      if(error instanceof PilotError && error.code==='invalid_or_expired_invite')setNotice('Davet kodu geçersiz veya süresi dolmuş. Yeni bir davet iste.');
      else if(error instanceof PilotError && error.code==='invite_used_or_unavailable')setNotice('Bu davet kullanılmış veya artık geçerli değil. Yeni bir davet iste.');
      else if(error instanceof PilotError&&error.code==='signup_name_unavailable')setNotice('Bu ad kullanılıyor. Ayırt edici bir ad seç veya mevcut hesabını bağla.');
      else if(error instanceof PilotError&&error.code==='signup_rate_limited')setNotice('Kayıt sınırına ulaşıldı. Daha sonra tekrar dene.');
      else if(error instanceof PilotError&&error.code==='signup_capacity')setNotice('Şu anda yeni hesap açmak için yer yok. Mevcut hesaplar çalışmaya devam eder.');
      else if(error instanceof PilotError&&error.code==='invalid_name')setNotice('Adın 2–40 karakter olmalı.');
      else setNotice(errorLabel(error,'Giriş yapılamadı. İnternet bağlantını kontrol et.'));
    }
    finally{busyRef.current=false;setBusy('');}
  }

  async function linkAndroid(event:FormEvent) {
    event.preventDefault();
    if(busyRef.current||!isRidersAndroidBuild())return;
    setNotice('');busyRef.current=true;setBusy('pair');
    try{
      const result=await api<Session>('/device-pair/redeem',null,'POST',{code:pairCode.trim()});
      if(typeof result.token!=='string'||typeof result.user?.id!=='string')throw Error('Invalid pair session');
      writePilotSession(result);setSession(result);setPairCode('');setPairMode(false);
    }catch(error){
      if(error instanceof PilotError&&error.status===429)setNotice('Çok fazla deneme oldu. Biraz sonra tekrar dene.');
      else if(error instanceof PilotError&&[400,401].includes(error.status))setNotice('Bu kod geçersiz, kullanılmış veya süresi dolmuş. Açık web oturumundan yeni kod al.');
      else setNotice('Hesap bağlanamadı. İnternet bağlantını kontrol et.');
    }finally{busyRef.current=false;setBusy('');}
  }

  async function copyInvite() {
    if(!accessCode)return;
    try {
      await navigator.clipboard.writeText(accessCode.trim());
      setNotice('Davet kodu kopyalandı.');
    } catch {
      const input=codeField.current;
      if(input){
        input.type='text';input.focus();input.select();
        const hide=()=>{input.type='password';};
        input.addEventListener('blur',hide,{once:true});
      }
      setNotice('Kodu seçtim. Telefonun kopyalama seçeneğini kullan.');
    }
  }
  async function conversation(id: string) {
    if(!session)return;
    const version=chatReadVersion.current;
    const result=await api<{messages:Message[]}>('/messages'+peerQuery(id),session);
    if(peerRef.current===id&&version===chatReadVersion.current) setMessages(result.messages);
    void api<{locations:LiveRow[]}>('/live-location'+peerQuery(id),session).then(data=>{
      if(peerRef.current===id)setLivePeer({peerId:id,rows:data.locations});
    }).catch(()=>{});

  }
  async function clearConversation(){
    if(!session||!peer||busyRef.current)return;
    const target=peer.id;
    if(!window.confirm(peer.name+' ile olan mevcut sohbet geçmişini yalnızca kendi hesabından temizlemek istiyor musun? Karşı tarafın mesajları korunur.'))return;
    busyRef.current=true;setBusy('clear');setNotice('');
    chatReadVersion.current++;
    try {
      await api('/messages/clear',session,'POST',{peerId:target});
      chatReadVersion.current++;
      if(peerRef.current===target){
        setMessages([]);setReplyDraft(null);setNotice('Sohbet geçmişi yalnızca senin hesabında temizlendi.');
        void conversation(target).catch(()=>{});
      }
    }catch(error){if(peerRef.current===target)setNotice(errorLabel(error,'Sohbet temizlenemedi. Mesajların korunuyor.'));}
    finally{busyRef.current=false;setBusy('');}
  }
  async function sendText(text:string,target:string,clearDraft=false,replyTo?:string) {
    if(!session||!target||!text||busyRef.current)return false;
    setNotice('');busyRef.current=true;setBusy('send');
    try {
      const {message}=await api<{message:Message}>('/messages',session,'POST',{peerId:target,text,...(replyTo?{replyTo}:{})});
      if(peerRef.current===target){setMessages(list=>list.some(m=>m.id===message.id)?list:[...list,message]);if(clearDraft){setDraft('');setReplyDraft(null);}}
      return true;
    }catch(error){setNotice(errorLabel(error,'Mesaj gönderilemedi. Yazdığın metin korunuyor.'));return false;}
    finally{busyRef.current=false;setBusy('');}
  }
  function send(event:FormEvent) {
    event.preventDefault();
    void sendText(draft.trim(),peerId,true,replyDraft?.peer===peerId?replyDraft.message.id:undefined);
  }
  async function hideMessage(messageId:string){
    if(!session||!peerId||busyRef.current)return;
    if(!window.confirm('Bu mesaj yalnızca senin hesabından silinsin mi? Karşı taraftaki kopya korunur.'))return;
    const target=peerId;
    busyRef.current=true;setBusy('hide');setNotice('');
    try{
      await api('/messages/'+encodeURIComponent(messageId),session,'DELETE');
      chatReadVersion.current++;
      if(peerRef.current===target){
        setMessages(list=>list.filter(m=>m.id!==messageId).map(m=>m.replyTo?.id===messageId?{...m,replyTo:undefined}:m));
        setReplyDraft(current=>current?.message.id===messageId?null:current);
        void conversation(target).catch(()=>{});
      }
    }catch(error){if(peerRef.current===target)setNotice(errorLabel(error,'Mesaj silinemedi. Tekrar dene.'));}
    finally{busyRef.current=false;setBusy('');}
  }
  async function reactTo(messageId:string,emoji:DirectReaction|null){
    if(!session||!peerId)return;
    const peer=peerId;
    try{
      await api('/messages/'+encodeURIComponent(messageId)+'/reaction',session,'POST',{emoji});
      if(peerRef.current===peer)await conversation(peer);
    }catch{if(peerRef.current===peer)setNotice('Tepki kaydedilemedi. Biraz sonra tekrar dene.');}
  }
  function locate() {
    if(locating||!peerId)return;
    if(!navigator.geolocation){setNotice('Bu tarayıcı konum paylaşımını desteklemiyor.');return;}
    const target=peerId;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setLocating(false);
      if(peerRef.current===target)setLocationPreview({target,location:{latitude:coords.latitude,longitude:coords.longitude}});
    },()=>{setLocating(false);if(peerRef.current===target)setNotice('Konum alınamadı. Telefonun konum iznini kontrol et.');},
    {enableHighAccuracy:true,timeout:15_000,maximumAge:30_000});
  }

  function catchOp(error:unknown,fallback:string) { setNotice(errorLabel(error,fallback)); }
  async function pushAction(action:'enable'|'disable'|'test') {
    if(!session||busyRef.current)return;
    setNotice('');busyRef.current=true;setBusy('push');
    try {
      if(action==='enable'){await enablePilotPush(session);setPushEnabled(true);setNotice('Bildirimler bu telefonda açıldı.');}
      else if(action==='disable'){await disablePilotPush(session);setPushEnabled(false);setNotice('Bildirimler bu telefonda kapandı.');}
      else {
        const sentAt=Date.now();
        const result=await testPilotPush(session);
        if(testPushReceipt.current<sentAt)setNotice(result.accepted?'Deneme gönderildi. Telefonunun bildirimlerine bak.':'Deneme bildirimi gönderilemedi.');
      }
    }catch(error){
      if(action!=='test')setPushEnabled(await readPilotPushEnabled());
      const diagnoses:Record<string,string>={
        push_subscription_expired:'Bu telefonun bildirim kaydı eskimiş. “Bildirimleri aç”a yeniden dokun.',
        push_provider_auth:'Bildirim servisi sunucu kimliğini kabul etmedi. (B02)',
        push_provider_format:'Bildirim servisi gönderilen biçimi kabul etmedi. (B03)',
        push_delivery_failed:'Bildirim sunucusu teslim isteğini tamamlayamadı. (B04)',
        subscription_not_found:'Bu telefon sunucuya kayıtlı değil. Önce “Bildirimleri aç”a dokun.',
        subscription_unavailable:'Bu bildirim kaydı başka bir oturumla eşleşiyor. “Bildirimleri kapat”, ardından “Bildirimleri aç”ı seç.',
        invalid_subscription:'Telefonun bildirim kaydı doğrulanamadı. (B05)',
        authentication_required:'Oturum doğrulanamadı. Site verisini silmeden önce bize haber ver.',
        push_not_configured:'Bildirim servisi hazır değil. (B06)',
        service_unavailable:'Bildirim sunucusu şu an yanıt vermedi. (B07)',
        rate_limited:'Peş peşe çok deneme yapıldı. Bir dakika sonra yeniden dene.'
      };
      setNotice(error instanceof PilotError ? diagnoses[error.code]||('Bildirim işlemi başarısız. (B'+error.status+')')
        : error instanceof Error ? error.message : 'Bildirim işlemi tamamlanamadı.');
    }
    finally{busyRef.current=false;setBusy('');}
  }

  async function callPeer(kind:Call['kind'],invite?:Call,explicitTarget?:string) {
    if(!session || rtc.current || busyRef.current)return;
    const target=invite?otherRider(invite,session.user.id):(explicitTarget??peerId);
    if(!target||target===session.user.id)return;
    let live:Connected|undefined;
    let pendingMedia:MediaStream|undefined;
    const attempt=++captureAttempt.current;
    busyRef.current=true;setBusy('call');setConnecting(true);setConnectingKind(kind);setNotice('');setCallStatus('Bağlanıyor…');
    try {
      if(invite && !isLiveInvite(invite))throw new PilotError(409,'expired');
      if(!navigator.mediaDevices?.getUserMedia)throw new Error('No media');
      // Start optional relay lookup without waiting to prompt for microphone/camera.
      const config=turn.config(session);
      const route=callAudio.current=beginNativeCallAudio(kind==='video');
      await route.ready;
      if(captureAttempt.current!==attempt)return;
      if(!mounted.current||(invite&&!isLiveInvite(invite)))throw new PilotError(409,'expired');
      // The browser applies only supported ideal capture constraints. Local preview stays muted.
      const local=pendingMedia=await navigator.mediaDevices.getUserMedia({audio:{
        echoCancellation:{ideal:true},noiseSuppression:{ideal:true},autoGainControl:{ideal:true},channelCount:{ideal:1}
      },video:kind==='video'?{facingMode:{ideal:'user'}}:false});
      const rtcOptions=await config;
      if(captureAttempt.current!==attempt){local.getTracks().forEach(track=>track.stop());return;}
      if(!mounted.current||(invite&&!isLiveInvite(invite)))throw new PilotError(409,'expired');
      const pc=new RTCPeerConnection(rtcOptions);
      live={pc,local,candidates:[],signalIds:new Set(),call:invite??null};rtc.current=live;
      const own=live;
      pc.onconnectionstatechange=()=>{
        if(rtc.current!==own)return;
        if(pc.connectionState==='connected')setCallStatus('Görüşme sürüyor');
        else if(pc.connectionState==='failed') {setNotice('Ses bağlantısı kurulamadı. Farklı bir ağla tekrar dene.');void hangUp();}
        else if(pc.connectionState==='disconnected')setCallStatus('Bağlantı yeniden kuruluyor…');
      };
      pc.ontrack=event=>{ if(rtc.current===own)setMedia(prior=>({...prior,remote:event.streams[0]??new MediaStream([event.track])})); };
      pc.onicecandidate=event=>{
        if(!event.candidate||rtc.current!==own)return;
        const candidate=event.candidate.toJSON();
        if(!own.call){own.candidates.push(candidate);return;}
        void api(callPath(own.call.id)+'/signals',session,'POST',{candidate}).catch(()=>{});
      };
      for(const track of local.getTracks())pc.addTrack(track,local);
      setFacing(cameraFacing(local.getVideoTracks()[0]));setMedia({local});
      if(invite) {
        setIncoming(null);
        await pc.setRemoteDescription(invite.offer);
        await pc.setLocalDescription(await pc.createAnswer());
        if(captureAttempt.current!==attempt)return;
        const result=await api<{call:Call}>(callPath(invite.id),session,'PATCH',{status:'connected',answer:pc.localDescription?.toJSON()});
        if(captureAttempt.current!==attempt){void api(callPath(result.call.id),session,'PATCH',{status:'ended'}).catch(()=>{});return;}
        live.call=result.call;
        if(isRidersAndroid())void ridersAndroid.dismiss({callId:invite.id}).catch(()=>{});
        if(lockedCallOnly)void ridersAndroid.lockedConnected({callId:invite.id}).catch(()=>{});
      } else {
        await pc.setLocalDescription(await pc.createOffer());
        if(captureAttempt.current!==attempt)return;
        const result=await api<{call:Call}>('/calls',session,'POST',{peerId:target,kind,offer:pc.localDescription?.toJSON()});
        if(captureAttempt.current!==attempt){void api(callPath(result.call.id),session,'PATCH',{status:'ended'}).catch(()=>{});return;}
        live.call=result.call;setCallStatus('Aranıyor…');
        for(const candidate of live.candidates)void api(callPath(result.call.id)+'/signals',session,'POST',{candidate}).catch(()=>{});
        live.candidates=[];
      }
      if(rtc.current===live)setActive(live.call);
    }catch(error){
      if(live?.call)void api(callPath(live.call.id),session,'PATCH',{status:invite?'rejected':'ended'}).catch(()=>{});
      if(!live)pendingMedia?.getTracks().forEach(track=>track.stop());
      if(captureAttempt.current!==attempt)return;
      clearRtc(live);
      if(error instanceof DOMException&&error.name==='NotAllowedError')setNotice(kind==='video'?'Görüntülü arama için mikrofon ve kamera iznini kontrol et.':'Sesli arama için Riders’ın mikrofon iznini kontrol et.');
      else if(error instanceof DOMException&&error.name==='NotReadableError')setNotice('Mikrofon veya kamera başka bir uygulamada kullanılıyor olabilir. Kapatıp tekrar dene.');
      else if(error instanceof DOMException&&error.name==='NotFoundError')setNotice('Bu cihazda erişilebilir bir mikrofon veya kamera bulunamadı.');
      else catchOp(error,'Arama başlatılamadı. İnternet bağlantını kontrol edip tekrar dene.');
    }finally{busyRef.current=false;setBusy('');setConnecting(false);setConnectingKind(null);}
  }

  async function flipCamera(){
    const own=rtc.current;
    if(!own||cameraJob.current||cameraOff||!own.local.getVideoTracks().length)return;
    cameraJob.current=own;setCameraBusy(true);setCameraNote('');
    const next=oppositeCamera(facing);
    try{
      const result=await switchPilotCamera(own.local,next,()=>[own.pc],()=>rtc.current===own);
      if(rtc.current!==own)return;
      if(result==='switched')setFacing(next);
      setMedia(previous=>({...previous,local:new MediaStream(own.local.getTracks())}));
      setCameraNote(cameraSwitchNotice(result));
    }finally{
      if(cameraJob.current===own){cameraJob.current=null;setCameraBusy(false);}
    }
  }

  async function hangUp() {
    if(!session)return;
    captureAttempt.current++;
    const call=rtc.current?.call;
    clearRtc();
    if(call) {
      if(isRidersAndroid())void ridersAndroid.dismiss({callId:call.id}).catch(()=>{});
      try{await api(callPath(call.id),session,'PATCH',{status:'ended'});}
      catch(error){catchOp(error,'Arama bu telefonda kapandı. Sunucuya ulaşılamadı.');}
    }
  }
  async function reject(call:Call) {
    if(!session)return;
    seenCall.current.add(call.id);setIncoming(null);
    if(isRidersAndroid())void ridersAndroid.dismiss({callId:call.id}).catch(()=>{});
    try{await api(callPath(call.id),session,'PATCH',{status:'rejected'});}
    catch(error){catchOp(error,'Arama reddedilemedi.');}
  }

  async function signOut() {
    if(!session || busyRef.current || !confirm('Bu telefonda oturum kapanacak. Yeniden katılmak için yeni bir davet gerekir. Çıkılsın mı?'))return;
    busyRef.current=true;setBusy('logout');
    await hangUp();
    await disablePilotPush(session).catch(()=>{});
    if(isRidersAndroid())await ridersAndroid.callerNames({riders:[]}).catch(()=>{});
    await api('/session',session,'DELETE').catch(()=>{});
    writePilotSession(null);setSession(null);setIncoming(null);setPeers([]);setRecentRiders([]);setPeerId('');setMessages([]);setDraft('');setRideSummaryDraft('');setNotice('');setPushOpen(false);setProfileOpen(false);setKaskOpen(false);pending.current=[];
    busyRef.current=false;setBusy('');
  }

  useEffect(()=>{
    if(!session){
      if(lockedCallOnly){
        setNotice('Riders oturumunu doğrulamak için uygulamayı kilidi açtıktan sonra aç.');
        if(isRidersAndroid())void ridersAndroid.lockedAction().catch(()=>{});
      }
      return;
    }
    let stopped=false,timer:ReturnType<typeof setTimeout>|undefined;
    let refreshing=false, queuedWake=false, nextPeers=0;
    async function refresh() {
      if(stopped||refreshing)return;
      refreshing=true;
      try {
        if((lockedCallOnly&&!lockInvite.current)||(document.hidden && !rtc.current&&!lockedCallOnly))return;
        const me=session!;
        const target=peerRef.current;
        const response=await api<{calls:Call[]}>('/calls',me);
        if(stopped)return;
        setOnline(true);
        const invites=response.calls.filter(call=>(!lockedCallOnly||call.id===lockInvite.current?.callId)&&
          call.calleeId===me.user.id && isLiveInvite(call) && !seenCall.current.has(call.id));
        const rest:Intent[]=[];
        for(const intent of pending.current) {
          if(!intent.callId){if(intent.chatId)rest.push(intent);continue;}
          const invite=invites.find(call=>call.id===intent.callId);
          if(!invite){
            if(intent.action==='accept'||intent.action==='reject')
              setNotice('Arama artık açık değil. Son Aramalar’dan tekrar arayabilirsin.');
            continue;
          }
          if(intent.action==='reject'){
            if(lockedCallOnly){void reject(invite).then(()=>void ridersAndroid.lockedClose().catch(()=>{}));}
            else void reject(invite);
          }
          else if(intent.action==='accept'){
            if(busyRef.current&&!rtc.current){rest.push(intent);continue;}
            void callPeer(invite.kind,invite);
          }
          else setIncoming(invite);
        }
        pending.current=rest;
        setIncoming(prior=> rtc.current||busyRef.current?null : prior&&invites.some(c=>c.id===prior.id)?prior:invites.find(c=>!seenCall.current.has(c.id))??null);
        const own=rtc.current;
        if(own?.call){
          const found=response.calls.find(c=>c.id===own.call?.id);
          if(found){
            if(!['ringing','connected'].includes(found.status)||(found.status==='ringing'&&!isLiveInvite(found))){
              const noAnswer=own.call.status==='ringing'&&own.call.callerId===me.user.id&&
                Date.now()-Date.parse(own.call.createdAt)>=45_000;
              clearRtc(own);setNotice(found.status==='rejected'?'Arama reddedildi.':noAnswer?'Arama cevaplanmadı.':'Arama sona erdi.');
              if(lockedCallOnly)void ridersAndroid.lockedClose().catch(()=>{});
            }else{
              own.call=found;setActive(found);
              if(found.status==='connected'){
                if(own.pc.connectionState==='connected')own.connectedAt=undefined;
                else own.connectedAt??=Date.now();
                if(own.connectedAt!==undefined && Date.now()-own.connectedAt>22_000){
                  void hangUp();setNotice('Ses bağlantısı kurulamadı. Farklı bir ağla tekrar dene.');return;
                }
              }
              if(found.answer&&found.callerId===me.user.id&&!own.pc.remoteDescription){
                await own.pc.setRemoteDescription(found.answer);setCallStatus('Bağlanıyor…');
              }
              if(own.pc.remoteDescription && own.pc.connectionState!=='connected'){
                const {signals}=await api<{signals:Signal[]}>(callPath(found.id)+'/signals',me);
                for(const signal of signals)if(signal.senderId!==me.user.id&&!own.signalIds.has(signal.id)&&rtc.current===own){
                  own.signalIds.add(signal.id);await own.pc.addIceCandidate(signal.candidate).catch(()=>{});
                }
              }
            }
          }
        }
        if(!lockedCallOnly&&Date.now()>=nextPeers){
          const listed=await api<{peers:Rider[]}>('/peers',me);
          if(stopped)return;
          setPeers(listed.peers);nextPeers=Date.now()+24_000;
          if(isRidersAndroid())void ridersAndroid.callerNames({riders:listed.peers}).catch(()=>{});
          const notifications=pending.current;
          for(let i=notifications.length-1;i>=0;i--){
            const notification=notifications[i];
            if(!notification.chatId)continue;
            const rider=listed.peers.find(r=>`dm_${[r.id,me.user.id].sort().join('_')}`===notification.chatId);
            if(rider){setReplyDraft(null);setPeerId(rider.id);setMessages([]);}
            notifications.splice(i,1);
          }
        }
        if(target && !stopped && !document.hidden && !rtc.current) await conversation(target);
      }catch(error){if(!stopped){setOnline(false);if(error instanceof PilotError && error.status===401)setNotice('Oturum süresi doldu. Çıkış yapıp yeniden gir.');}}
      finally {
        refreshing=false;
        if (!stopped && (!document.hidden || rtc.current)) {
          // Push handles background alerts; poll only while visible or in a call.
          const interval=rtc.current?(rtc.current.pc.connectionState==='connected'?3500:1200):(peerRef.current?5500:7000);
          const delay=queuedWake?0:pending.current.some(p=>p.action==='accept')?500:interval;
          queuedWake=false;
          timer=setTimeout(refresh,delay);
        }
      }
    }
    const wake=()=>{clearTimeout(timer);if(refreshing){queuedWake=true;return;}void refresh();};
    const collect=(intent:Intent)=>{
      if(intent.history){navigate('calls');return;}
      if(intent.callId||intent.chatId){
        if(intent.expiresAt&&intent.expiresAt<=Date.now()){setNotice('Arama süresi doldu. Son Aramalar’dan tekrar arayabilirsin.');return;}
        if(!pending.current.some(item=>item.callId===intent.callId&&item.chatId===intent.chatId&&item.action===intent.action)){
          pending.current.push(intent);if(intent.chatId)nextPeers=0;
        }
        wake();
      }
    };
    if(lockedCallOnly){
      if(isRidersAndroid())void ridersAndroid.lockedAction().then(intent=>{
        if(stopped)return;
        if(!intent.callId||!['accept','reject'].includes(intent.action||'')){setNotice('Bu arama artık açık değil.');return;}
        lockInvite.current=intent;setLockedCaller(intent.caller||'BizBize Riders');collect(intent);
      }).catch(()=>{if(!stopped)setNotice('Arama açılamadı.');});
      else setNotice('Bu ekran yalnızca Android arama uyarısından açılır.');
      document.addEventListener('visibilitychange',wake);
      return()=>{stopped=true;clearTimeout(timer);document.removeEventListener('visibilitychange',wake);};
    }
    const url = new URL(window.location.href);
    if(url.searchParams.has('call')||url.searchParams.has('chat')){
      collect({ callId:url.searchParams.get('call')||undefined,chatId:url.searchParams.get('chat')||undefined,action:url.searchParams.get('action')==='reject'?'reject':'open' });
      for(const key of ['call','chat','action','groupCall'])url.searchParams.delete(key);
      history.replaceState(null,'',url);
    }
    const onSW=(event:MessageEvent)=>{
      if(event.data?.type==='NOTIFICATION_INTENT')collect(event.data);
      if(event.data?.type==='RIDERS_TEST_PUSH_RECEIVED'&&event.source===navigator.serviceWorker.controller){
        testPushReceipt.current=Date.now();
        setNotice('Deneme bildirimi bu telefona ulaştı.');
      }
    };
    const readNative=()=>{void ridersAndroid.pending().then(collect).catch(()=>{});wake();};
    const onNative=(intent:Intent)=>{if(intent.callId||intent.chatId||intent.history)collect(intent);else readNative();};
    navigator.serviceWorker?.addEventListener('message',onSW);
    document.addEventListener('visibilitychange',wake);
    const native=isRidersAndroid()?ridersAndroid.addListener('intent',onNative).catch(()=>null):null;
    const resumed=native?ridersAndroid.addListener('resumed',readNative).catch(()=>null):null;
    if(native)void native.then(()=>{if(!stopped)readNative();});
    wake();
    return()=>{stopped=true;clearTimeout(timer);navigator.serviceWorker?.removeEventListener('message',onSW);document.removeEventListener('visibilitychange',wake);void native?.then(listener=>listener?.remove());void resumed?.then(listener=>listener?.remove());};
  },[session]);

  useEffect(()=>{
    if(!session||!peerId)return;
    conversation(peerId).catch(()=>{});
  },[peerId,session]);

  const select=(id:string)=>{
    setPickerOpen(false);setReplyDraft(null);setLocationPreview(null);setMessages([]);setPeerId(id);
    const prepared=id?rideSummaryDraft:'';
    setDraft(prepared);
    if(prepared){
      setRideSummaryDraft('');
      setNotice('Sürüş özeti mesaj kutusuna hazırlandı. Gönder’e dokunarak paylaşabilirsin.');
    }else setNotice('');
  };
  function openRider(entry:Rider){
    setPeers(items=>items.some(item=>item.id===entry.id)?items:[...items,{id:entry.id,name:entry.name}]);
    select(entry.id);
  }
  function redialFromHistory(entry:Rider,kind:Call['kind']){
    if(!session||entry.id===session.user.id||busyRef.current||rtc.current||incoming)return;
    setHistoryOpen(false);
    openRider(entry);
    // The row supplies the target; React hasn't applied the selected-chat state yet.
    void callPeer(kind,undefined,entry.id);
  }
  const ringingCall=incoming&&!active&&!connecting?incoming:null;
  const showPanel=connecting||active;
  const showingCall=active??incoming;
  const peerLocation=(livePeer?.peerId===peerId?livePeer.rows:[]).find(item=>item.senderId===peerId&&Date.parse(item.expiresAt)>Date.now());

  useEffect(()=>{if(incoming)setKaskOpen(false);},[incoming?.id]);
  usePilotReadReceipts(session,peerId,messageList,messages,!!peer&&!pushOpen&&!historyOpen&&!groupsOpen&&!showPanel&&!ringingCall);
  function navigate(view:RiderView|'garage'){
    setPushOpen(false);setRouteOpen(false);
    if(view==='calls'){setGroupsOpen(false);setHistoryOpen(true);return;}
    if(view==='groups'){setHistoryOpen(false);setGroupsOpen(true);return;}
    setHistoryOpen(false);setGroupsOpen(false);setHomeView(view);
  }
  function executeRidCommand(command:RidCommand):RidCommandResult{
    const close=(notice:string)=>{setNotice(notice);return {notice,close:true};};
    if(!session||showPanel||ringingCall||busyRef.current)return {notice:'Devam eden işlem tamamlanınca bu komutu tekrar dene.'};
    if(command.kind==='help')return {notice:'Şunları deneyebilirsin: '+ridVoiceExamples.join(' · ')+'. “Veli’yi ara” ilgili sohbeti hazırlar; aramak için düğmeye sen dokunursun.'};
    if(command.kind==='blocked')return {notice:'Vınvın gönderme, silme, konum paylaşma veya arama işlemi yapmaz. İlgili düğmeyi sen kullanmalısın.'};
    const grp=groupsOpen?ridGroup.current:null;
    if(command.kind==='map'||command.kind==='road'||(command.kind==='draft'&&!command.name&&groupsOpen)){
      if(command.kind==='map'&&grp?.openMap())return close('');
      if(command.kind==='road'&&grp?.addAlert(command.id))return close('');
      if(command.kind==='draft'&&grp?.addDraft(command.text))return close('');
      if(command.kind==='map'&&!groupsOpen){
        if(peer&&draft.trim())return {notice:'Önce açık sohbetteki taslağı tamamla; kaybolmaması için ekranı değiştirmedim.'};
        if(peer)select('');
        setPickerOpen(false);navigate('groups');return close('Harita için bir kortej seç.');
      }
      return {notice:'Bir kortej seçip tekrar dene. Kortejde bekleyen bir işlem varsa önce onu tamamla.'};
    }
    if(command.kind==='draft'&&!command.name){
      if(!peer)return {notice:'Önce bir sohbet aç veya “Veli için mesaj yaz: Yola çıktım” gibi sürücünün adını söyle.'};
      const combined=draft.trim()?draft.trimEnd()+' '+command.text:command.text;
      if(combined.length>4000)return {notice:'Taslağa eklemek için mesajı biraz kısalt.'};
      setDraft(combined);return close('Mesaj taslakta. Gönder’e dokunmadan paylaşılmaz.');
    }
    if(command.kind==='contact'||command.kind==='draft'){
      const name=command.name??'';
      const matches=ridContactMatches([...new Map([...visibleRecent,...visiblePeers].map(entry=>[entry.id,entry])).values()],name);
      if(matches.length!==1)return {notice:matches.length?'Birden fazla sürücü eşleşiyor. Tam adını söyle.':'Bu adla bir sürücü bulamadım. Sohbetteki tam adı söyle.'};
      const rider=matches[0];
      if((peer&&peer.id!==rider.id&&draft.trim())||grp?.pending())return {notice:'Önce açık sohbetteki taslağı tamamla; kaybolmaması için ekranı değiştirmedim.'};
      setHistoryOpen(false);setGroupsOpen(false);setPushOpen(false);setRouteOpen(false);
      if(peer?.id!==rider.id)openRider(rider);
      if(command.kind==='draft'){
        const existing=peer?.id===rider.id?draft:rideSummaryDraft;
        const combined=existing.trim()?existing.trimEnd()+' '+command.text:command.text;
        if(combined.length>4000)return {notice:'Taslağa eklemek için mesajı biraz kısalt.'};
        setDraft(combined);return close('Mesaj taslakta. Gönder’e dokunmadan paylaşılmaz.');
      }
      if(command.call)return close(rider.name+' ile '+(command.call==='video'?'görüntülü':'sesli')+' arama için sohbeti açtım. Arama düğmesine sen dokunursun.');
      return close('');
    }
    if(command.kind==='screen'){
      if((peer&&draft.trim())||grp?.pending())return {notice:'Önce açık sohbetteki taslağı tamamla; kaybolmaması için ekranı değiştirmedim.'};
      if(peer)select('');
      setPickerOpen(false);
      if(command.screen==='settings'||command.screen==='forecast'||command.screen==='picker'){
        navigate('garage');
        if(command.screen==='settings')setPushOpen(true);
        if(command.screen==='forecast')setRouteOpen(true);
        if(command.screen==='picker')setPickerOpen(true);
      }else navigate(command.screen);
      return close('');
    }
    return {notice:'Komutu işlemedim. “Komutlar” yazarak örneklere bakabilirsin.'};
  }
  if(lockedCallOnly)return <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-[#101827] px-6 py-12 text-center text-white" aria-label="Kilitli arama ekranı">
    <BrandLogo className="h-14 w-14 rounded-2xl" />
    <h1 className="break-words text-3xl font-bold">{lockedCaller}</h1>
    <p role="status" aria-live="polite" className="text-[#c5d2e6]">{notice||callStatus||(lockInvite.current?.action==='reject'?'Arama reddediliyor…':'Arama açılıyor…')}</p>
    {media.local&&<div className={showingCall?.kind==='video'?'grid w-full max-w-lg grid-cols-2 overflow-hidden rounded-xl bg-black':'h-px w-px overflow-hidden'}>
      <video ref={remoteMedia} autoPlay playsInline aria-label="Karşı taraf"/>
      <video ref={localMedia} autoPlay muted playsInline aria-label="Kameran"/>
    </div>}
    <div className="flex flex-wrap justify-center gap-3">
      {media.local&&<button type="button" aria-pressed={muted} className="min-h-14 rounded-xl border border-[#7487a6] px-5"
        onClick={()=>{const next=!muted;media.local?.getAudioTracks().forEach(track=>{track.enabled=!next;});setMuted(next);}}>
        {muted?'Mikrofonu aç':'Sessize al'}
      </button>}
      {showingCall?.kind==='video'&&media.local&&!cameraOff&&<button type="button" disabled={cameraBusy} onClick={()=>void flipCamera()}
        className="min-h-14 rounded-xl border border-[#7487a6] px-5 disabled:opacity-60">{cameraBusy?'Kamera değişiyor…':cameraLabel(facing)}</button>}
      <button type="button" className="min-h-14 rounded-xl bg-[#b62542] px-6 font-bold"
        onClick={()=>{const end=hangUp();void Promise.race([end,new Promise(resolve=>setTimeout(resolve,900))])
          .finally(()=>void ridersAndroid.lockedClose().catch(()=>{}));}}>
        {showPanel?'Aramayı kapat':'Kapat'}
      </button>
    </div>
    {cameraNote&&<p role="status">{cameraNote}</p>}
  </main>;
  const fixedGarage=!!session&&!peer&&homeView==='garage'&&!pushOpen&&!routeOpen;
  const callPeerName=showingCall&&session ? peers.find(item=>item.id===otherRider(showingCall,session.user.id))?.name : peer?.name;
  return <main ref={chatViewport} className={'riders-pilot-skin riders-safe-shell overflow-x-hidden text-zinc-100 '+(peer?'riders-chat-viewport':'riders-page-viewport')+(fixedGarage?' riders-home-viewport':'')}>
    <div className={`mx-auto flex max-w-2xl flex-col ${peer?'riders-chat-frame':'w-full flex-1 p-3 sm:p-6'} ${session&&!peer?'riders-dock-space':''} ${fixedGarage?'riders-home-content':''}`}>
      {!peer&&<header className="riders-pilot-header flex items-center gap-2 rounded-2xl border border-[#303c53] px-3 py-2.5 sm:gap-3 sm:px-4">
        <RidersEngraving kind="flame"/>
        {session?<button type="button" aria-label="Garaja dön" className="shrink-0 rounded-xl" onClick={()=>navigate('garage')}><BrandLogo className="h-11 w-11 rounded-xl"/></button>:<BrandLogo className="h-11 w-11 shrink-0 rounded-xl"/>}
        <div className="min-w-0 flex-1"><h1 className="riders-head-title text-xl uppercase leading-tight tracking-wide sm:text-2xl">BizBize Riders</h1><p className="riders-head-subtitle text-xs text-[#c5d2e6]">{session ? 'Sürücü iletişimi ve kortejler' : 'Özel sürücü alanı'}</p></div>
        {session&&<div className="riders-head-controls">
          <button ref={routeTrigger} type="button" className="riders-route-shortcut" title="Güzergâh hava tahmini" aria-label="Güzergâh hava tahmini" aria-expanded={routeOpen} aria-controls={routeOpen?'riders-route-forecast':undefined} onClick={()=>{setPushOpen(false);setRouteOpen(v=>!v);}}><Wind size={19} aria-hidden="true"/></button>
          <button type="button" aria-label="Arama geçmişi" className="riders-header-history p-2 rounded-lg border border-[#566987]" onClick={()=>setHistoryOpen(true)}><History size={19}/></button><button type="button" aria-label="Ayarlar" aria-expanded={pushOpen} className="p-2 rounded-lg border border-[#566987]" onClick={()=>{setRouteOpen(false);setPushOpen(!pushOpen);setNotice('');}}><Settings size={19}/></button><button type="button" aria-label="Çıkış yap" disabled={!!busy} className="p-2 rounded-lg border border-[#566987]" onClick={()=>void signOut()}><LogOut size={19}/></button></div>}
      </header>}
      {session&&kaskOpen&&!incoming&&<PilotKask open={kaskOpen} onClose={closeRid} onCommand={executeRidCommand}
        gemini={{
          status:signal=>api('/rid/gemini',session,'GET',undefined,signal),
          ask:(prompt,signal,previous)=>api('/rid/gemini',session,'POST',{prompt,consent:true,...(previous?{previous}:{})},signal),
        }}/>}
      {session&&!peer&&<PilotRouteWeather key={session.user.id} id="riders-route-forecast" open={routeOpen} onClose={()=>{setRouteOpen(false);routeTrigger.current?.focus();}}/>}
      {session&&profileOpen&&!incoming&&!showPanel&&<PilotDriverProfile session={session} onClose={()=>setProfileOpen(false)}/>}
      {session&&pickerOpen&&!peer&&!incoming&&<RidersPicker session={session} peers={peers} onClose={()=>setPickerOpen(false)} onSelect={select} onRid={openRid} onAdded={entry=>{if(!hidden.includes(entry.id)||saveHidden(hidden.filter(id=>id!==entry.id)))openRider(entry);}} hidden={hidden} saveHidden={saveHidden} initialCode={contactCode} onConsumed={consumeContact}/>}
      {session&&groupsOpen&&!incoming&&<PilotRideGroups session={session} peers={visiblePeers} onClose={()=>setGroupsOpen(false)} onRid={openRid} ridHandle={ridGroup}/>}
      {session&&historyOpen&&<PilotCallHistory session={session} onClose={()=>setHistoryOpen(false)} onRid={openRid} onRedial={redialFromHistory} hidden={hidden} redialDisabled={!!busy||!!showPanel||!!ringingCall}/>}
      {notice&&<p className="mx-1 mt-3 rounded-xl border border-[#8e4165] bg-[#101827] p-3 text-sm text-[#edf3ff]" role="status">{notice}</p>}
      {!session?(pairMode&&isRidersAndroidBuild()?<form className="my-12 space-y-4 rounded-2xl border border-[#303c53] bg-[#101827] p-5 shadow-lg sm:p-8" onSubmit={linkAndroid}>
        <h2 className="text-2xl">Mevcut hesabımı bağla</h2>
        <p className="text-sm text-[#c5d2e6]">Web’de açık Riders hesabında Ayarlar → Bu hesabı Android’e bağla bölümünden kod oluştur.</p>
        <label className="block text-sm">Eşleştirme kodu<input className="biker-input mt-1 w-full rounded-xl p-3 text-base" type="password" required minLength={32} maxLength={64} autoComplete="off" autoCapitalize="none" spellCheck={false} value={pairCode} onChange={e=>setPairCode(e.target.value)}/></label>
        <button className="biker-btn min-h-11 w-full rounded-xl bg-[#a52e57] px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={!!busy||!pairCode.trim()}>{busy==='pair'?'Bağlanıyor…':'Hesabı bağla'}</button>
        <button type="button" disabled={!!busy} className="min-h-11 w-full rounded-xl border border-[#566987]" onClick={()=>{setPairMode(false);setPairCode('');setNotice('');}}>Geri dön</button>
      </form>:<form className="my-12 space-y-4 rounded-2xl border border-[#303c53] bg-[#101827] p-5 shadow-lg sm:p-8" onSubmit={authSubmit}>
        <h2 className="text-2xl">{contactCode?'Riders kişi daveti':'Sürüşe katıl'}</h2>
        {contactCode&&<div className="space-y-2 rounded-lg border border-[#566987] p-3 text-sm">
          {isRidersAndroidBuild()?<p>Adını yaz. Hesabın açılınca gelen kişi davetini onaylayabilirsin.</p>:
          <><p>Bu bağlantı hesap kodu değil. Android uygulaması yüklüyse daveti orada aç.</p>
          <a href={pilotAndroidContactIntent(contactCode)} className="inline-block rounded-lg bg-[#32486f] px-3 py-3 font-semibold text-white">Riders uygulamasında aç</a></>}
        </div>}
        <p className="text-sm text-[#c5d2e6]">{openAndroidSignup?'Adını yazıp kendi Riders hesabını oluştur. Davet kodu gerekmez.':linkLoaded?'Davet kodun hazır.':'Adını ve sana verilen özel davet kodunu yaz.'}</p>
        {uninstalledIphone&&<p className="rounded-lg border border-[#8e4165] bg-[#391e37]/30 p-3 text-sm text-[#edf3ff]">Kodu kopyala. Safari’de Paylaş → Ana Ekrana Ekle; simgeden açıp kodu yapıştır.</p>}
        {uninstalledAndroid&&<p className="text-sm text-[#c5d2e6]">Kısayol için Chrome’da ⋮ → Ana ekrana ekle.</p>}
        <label className="block text-sm">Adın<input className="biker-input mt-1 w-full rounded-xl p-3 text-base" required minLength={2} maxLength={40} autoComplete="nickname" value={userName} onChange={e=>setUserName(e.target.value)}/></label>
        {!openAndroidSignup&&<label className="block text-sm">Davet kodu<input ref={codeField} className="biker-input mt-1 w-full rounded-xl p-3 text-base" type="password" required maxLength={160} autoComplete="off" autoCapitalize="none" spellCheck={false} value={accessCode} onChange={e=>{setAccessCode(e.target.value);if(linkLoaded)setInviteMode(true);setLinkLoaded(false);}}/></label>}
        {uninstalledIphone&&accessCode&&<button type="button" className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#566987] p-3" onClick={()=>void copyInvite()}><Copy size={18}/> Davet kodunu kopyala</button>}
        <button className="biker-btn w-full rounded-xl bg-[#a52e57] px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={!!busy||uninstalledIphone}> {busy==='auth'?'Bağlanıyor…':uninstalledIphone?'Ana ekrandan aç':openAndroidSignup?'Hesap oluştur':'Katıl'}</button>
        {isRidersAndroidBuild()&&<>
          <button type="button" disabled={!!busy} className="min-h-11 w-full rounded-xl border border-[#a98bc0] bg-[#223453] font-semibold" onClick={()=>{setPairMode(true);setNotice('');}}>Mevcut hesabımı bağla</button>
          <button type="button" disabled={!!busy} className="mx-auto block min-h-11 px-3 text-sm text-[#c5d2e6] underline" onClick={()=>{setInviteMode(openAndroidSignup);setLinkLoaded(false);setAccessCode('');setNotice('');}}>{openAndroidSignup?'Davet kodum var':'Kodsuz kayıt ol'}</button>
          <p className="text-center text-xs text-[#c5d2e6]">BizBize Riders Android {import.meta.env.VITE_RIDERS_ANDROID_VERSION||''}</p>
        </>}
      </form>):<>
        <div className="h-3 shrink-0" aria-hidden="true"/>
        {!peer&&homeView==='garage'&&<PilotGarage name={session.user.name} online={online} disabled={!!showPanel} onGroups={()=>setGroupsOpen(true)} onNewChat={()=>setPickerOpen(true)} recent={visibleRecent} onRecent={openRider} ridRef={kaskTrigger} ridOpen={kaskOpen} onRid={()=>openRid()}/>}
        {pushOpen&&<section aria-label="Ayarlar" className="mb-3 rounded-xl border border-[#303c53] bg-[#101827] p-3">
          <h2 className="mb-2 text-lg">Ayarlar</h2>
          <p className="mb-2 text-sm text-[#c5d2e6]">Bildirimler</p>
          {!isDesktopWeb()&&!isInstalled()&&<p className="mb-3 text-sm text-[#d4e0f3]">iPhone: Safari’de Paylaş → Ana Ekrana Ekle. Uygulamayı simgesinden aç.</p>}
          <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-[#303c53] px-3 py-2">
            <span className="min-w-0 text-sm text-[#d4e0f3]" role="status">{pushEnabled===null?'Bildirimler kontrol ediliyor…':pushEnabled?'Bildirimler açık':'Bildirimler kapalı'}</span>
            <button type="button" role="switch" aria-label="Bildirimler" aria-checked={pushEnabled===true}
              disabled={!!busy||pushEnabled===null} onClick={()=>void pushAction(pushEnabled?'disable':'enable')}
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-[#687c9c] px-3 text-sm font-semibold disabled:opacity-50">
              <span aria-hidden="true" className={'relative h-5 w-9 rounded-full '+(pushEnabled?'bg-[#a52e57]':'bg-[#516581]')}>
                <span className={'absolute top-0.5 size-4 rounded-full bg-white '+(pushEnabled?'right-0.5':'left-0.5')}/>
              </span><span>{pushEnabled?'Açık':'Kapalı'}</span>
            </button>
          </div>
          {pushEnabled&&<details className="mt-2 rounded-xl border border-[#303c53] px-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-[#d4e0f3]">Bildirim araçları</summary>
            <div className={'grid gap-2 pb-3 '+(isRidersAndroid()?'grid-cols-2':'grid-cols-1')}>
              <button type="button" disabled={!!busy} className="min-h-11 rounded-lg border border-[#566987] px-2 py-2 text-center text-sm" onClick={()=>void pushAction('test')}>Deneme gönder</button>
              {isRidersAndroid()&&<button type="button" disabled={!!busy} className="min-h-11 rounded-lg border border-[#566987] px-2 py-2 text-center text-sm"
                onClick={()=>void ridersAndroid.requestCallScreen().catch(()=>setNotice('Kilit ekranı ayarı açılamadı.'))}>Kilit ekranı ayarı</button>}
            </div>
          </details>}
          <button type="button" className="riders-bay-control mt-3" onClick={()=>setProfileOpen(true)}>Sürücü profilim</button>
          <div className="mt-3"><PilotBackupArchive conversation={peer?{self:session.user,peer,messages}:undefined}/></div>
          {!peer&&!isRidersAndroid()&&<PilotPairAndroid key={session.user.id} session={session}/>}
        </section>}
        {ringingCall&&<IncomingCallScreen call={ringingCall} caller={callPeerName||'Sürücü'}
          onAccept={()=>void callPeer(ringingCall.kind,ringingCall)} onReject={()=>void reject(ringingCall)} />}
        {showPanel&&<PilotCallStage caller={callPeerName||'Sürücü'} status={callStatus} video={showingCall?.kind==='video'||connectingKind==='video'}
          media={media} muted={muted} facing={facing} cameraBusy={cameraBusy} cameraNote={cameraNote} onFlip={()=>void flipCamera()} cameraOff={cameraOff} onEnd={()=>void hangUp()}
          onMute={()=>{const next=!muted;media.local?.getAudioTracks().forEach(track=>{track.enabled=!next;});setMuted(next);}}
          onCamera={()=>{if(cameraJob.current)return;const next=!cameraOff;media.local?.getVideoTracks().forEach(track=>{track.enabled=!next;});setCameraOff(next);}}/>}
        {!peer&&<PilotInbox key={session.user.id} session={session} visible={homeView==='chats'} onBack={()=>navigate('garage')} onNewChat={()=>setPickerOpen(true)} onSelect={openRider} onRecent={setRecentRiders} hidden={hidden} onRid={openRid} ridDisabled={!!showPanel||!!ringingCall}/>}
        {peer&&<section className="riders-chat-surface flex flex-1 flex-col overflow-hidden rounded-2xl border border-[#303c53] bg-[#101827]">
          <header className="riders-chat-head">
            <button type="button" className="riders-chat-head-button" aria-label="Sürücülere dön" onClick={()=>select('')}><ArrowLeft size={20}/></button>
            <PilotDriverIdentity key={peer.id} session={session} rider={peer} look="riders-chat-avatar">{status=><div className="min-w-0 flex-1">
              <h2 className="truncate text-lg">{peer.name}</h2>{status&&<p className="truncate text-xs text-[#bcd1ed]" title={status}>{status}</p>}
            </div>}</PilotDriverIdentity>
            <button type="button" className="riders-chat-head-button" disabled={!!busy||!!showPanel} aria-label="Görüntülü ara" onClick={()=>void callPeer('video')}><Video size={19}/></button>
            <button type="button" className="riders-chat-head-button" disabled={!!busy||!!showPanel} aria-label="Sesli ara" onClick={()=>void callPeer('audio')}><Phone size={19}/></button>
            <PilotRidButton onOpen={openRid} disabled={!!showPanel||!!ringingCall}/>
            <details className="riders-chat-options">
              <summary className="riders-chat-head-button" aria-label="Sohbet menüsü"><MoreVertical size={20}/></summary>
              <div className="riders-chat-flyout">
                <button type="button" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');setHistoryOpen(true);}}><History size={17}/> Arama geçmişi</button>
                <button type="button" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');setPushOpen(!pushOpen);}}><Settings size={17}/> Ayarlar</button>
                <button type="button" disabled={!!busy} className="text-[#f1afc2]" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');void clearConversation();}}><Trash2 size={17}/> Sohbeti temizle</button>
              </div>
            </details>
          </header>
          {peerLocation&&<PilotSharedLiveLocation location={peerLocation} senderName={peer.name}
            updatedAt={peerLocation.updatedAt} expiresAt={peerLocation.expiresAt} accuracy={peerLocation.accuracy}/>}
          <div ref={messageList} className="riders-chat-log min-h-0 flex-1 overflow-y-auto px-3 py-3" role="log" aria-label="Sohbet mesajları"
            onScroll={event=>{const el=event.currentTarget;stickToEnd.current=el.scrollHeight-el.clientHeight-el.scrollTop<72;}}>
            <div className="space-y-2">
            {messages.length===0&&<p className="px-2 py-4 text-center text-sm text-[#c5d2e6]">Sohbeti bir mesajla başlat.</p>}
            {messages.map(message=>{
              const mine=message.senderId===session.user.id;
              const location=decodePilotLocation(message.text),attached=attachmentLabel(message.text),motoGif=parseMotoGif(message.text);
              const reply=()=>setReplyDraft({peer:peer.id,message});
              return <div key={message.id} className={`flex ${mine?'justify-end':'justify-start'}`}>
                <PilotSwipeQuote data-read-message-id={mine?undefined:message.id} data-mine={mine} onQuote={reply} disabled={!!busy}
                  className="riders-message-bubble max-w-[85%] px-2.5 pb-0.5 pt-2">
                  {message.replyTo&&<PilotQuote session={session} quote={message.replyTo} selfId={session.user.id} peerName={peer.name}/>}
                  {location?<PilotStaticLocation location={location}/>:attached?<PilotAttachment id={message.id} label={attached} session={session}/>:motoGif?<PilotMotoGif id={motoGif}/>:<p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>}
                  <PilotMessageTools message={message} mine={mine} clock={Number.isFinite(Date.parse(message.createdAt))?stamp.format(new Date(message.createdAt)):''}
                    onHide={()=>void hideMessage(message.id)} onReact={emoji=>void reactTo(message.id,emoji)} onReply={reply}/>
                </PilotSwipeQuote>
              </div>;
            })}
            </div>
          </div>
          {locationPreview?.target===peerId&&<div className="shrink-0 border-t border-[#303c53] px-3 py-2">
            <p className="mb-2 text-xs">Konumun {peer.name} ile paylaşılacak. Canlı takip açılmaz.</p>
            <PilotGoogleMapLink location={locationPreview.location} compact/>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={()=>setLocationPreview(null)} className="min-h-11 rounded-lg border border-[#566987] px-2 text-sm">Vazgeç</button>
              <button type="button" disabled={!!busy} onClick={()=>{const preview=locationPreview;void sendText(encodePilotLocation(preview.location),preview.target,false,replyDraft?.peer===preview.target?replyDraft.message.id:undefined).then(sent=>{if(sent){setLocationPreview(null);setReplyDraft(null);}});}} className="min-h-11 rounded-lg bg-[#a52e57] px-2 text-sm">Konumu gönder</button>
            </div>
          </div>}
          {replyDraft?.peer===peerId&&<div key={replyDraft.message.id} className="riders-reply-entrance shrink-0"><PilotReplyDraft session={session} message={replyDraft.message} selfId={session.user.id} peerName={peer.name} onCancel={()=>setReplyDraft(null)}/></div>}
          <PilotChatComposer key={peer.id} draft={draft} onDraft={setDraft} onSubmit={send} busy={!!busy} toolsDisabled={!!showPanel||!!ringingCall}
            onMotoGif={async id=>{
              const target=peer.id;
              const sent=await sendText(encodeMotoGif(id),target,false,replyDraft?.peer===target?replyDraft.message.id:undefined);
              if(sent&&peerRef.current===target)setReplyDraft(null);
              return sent;
            }}
            locating={locating} onStaticLocation={locate} maxBytes={fileLimit} accept={fileTypes}
            onLiveStart={async (point,durationMinutes)=>(await api<{location:LiveRow}>('/live-location',session,'POST',{peerId:peer.id,...point,durationMinutes})).location}
            onLiveUpdate={async (id,point)=>{await api('/live-location/'+encodeURIComponent(id),session,'PATCH',point);}}
            onLiveStop={async id=>{await api('/live-location/'+encodeURIComponent(id),session,'DELETE');}}
            onFile={async file=>{
              const target=peer.id;
              const message=await uploadAttachment(file,target,session);
              if(peerRef.current===target)setMessages(list=>list.some(m=>m.id===message.id)?list:[...list,message]);
            }}/>
        </section>}
        <div className="mt-3" hidden={!!peer||homeView==='chats'}>
          <PilotRideTools onRid={openRid} ridDisabled={!!showPanel||!!ringingCall} userId={session?.user.id} compact={homeView==='garage'} onDraft={text=>{
            setRideSummaryDraft(text);
            setNotice('Sürüş özeti hazır. Taslak olarak açmak için bir sürücü seç.');
          }}/>
        </div>
        {!peer&&<PilotBottomNav view={groupsOpen?'groups':historyOpen?'calls':homeView==='garage'?undefined:homeView} onChange={navigate}/>}
      </>}
    </div>
  </main>;
}
