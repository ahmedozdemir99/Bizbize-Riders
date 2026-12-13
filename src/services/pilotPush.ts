import { api, isDesktopWeb, isInstalled, PilotError, type Session } from './pilot';
import { isRidersAndroid, ridersAndroid } from './androidPush';

export async function readPilotPushEnabled():Promise<boolean> {
  try {
    if(isRidersAndroid())return !!(await ridersAndroid.settings()).enabled;
    if(!('Notification' in window)||Notification.permission!=='granted'||!('serviceWorker' in navigator))return false;
    const registration=await navigator.serviceWorker.getRegistration();
    return !!await registration?.pushManager.getSubscription();
  } catch {return false;}
}
export async function enablePilotPush(session: Session) {
  if (isRidersAndroid()) {
    const native = await ridersAndroid.settings();
    if (!native.configured) throw new Error('Bu Android paketi bildirim için yapılandırılmamış.');
    const readiness = await api<{androidReady: boolean}>('/push', session);
    if (!readiness.androidReady) throw new Error('Android bildirim sunucusu henüz hazır değil.');
    const permission = await ridersAndroid.requestPermission();
    if (permission.permission !== 'granted') throw new Error('Android ayarlarında bildirim izni ver.');
    const { token } = await ridersAndroid.token();
    const reply = await api<{ subscribed?: boolean; ok?: boolean }>('/push', session, 'POST', { action:'android-subscribe', token });
    if (!reply.subscribed && !reply.ok) throw new Error('Android bildirimi kaydedilemedi.');
    await ridersAndroid.delivery({ enabled: true });
    return;
  }
  if (!isDesktopWeb() && !isInstalled()) throw new Error('Safari’de Paylaş → Ana Ekrana Ekle. Sonra uygulamayı simgesinden aç.');
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Bu tarayıcıda bildirim desteklenmiyor.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Tarayıcı ayarlarında bildirim izni ver.');
  const ready = await api<{ publicKey?: string }>('/push', session);
  if (!ready.publicKey) throw new Error('Web bildirim sunucusu henüz hazır değil.');
  const publicKey = ready.publicKey.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(publicKey.padEnd(Math.ceil(publicKey.length / 4) * 4, '='));
  const key = Uint8Array.from(raw, x => x.charCodeAt(0));
  if (key.length !== 65 || key[0] !== 4) throw new Error('Bildirim anahtarı doğrulanamadı.');
  await navigator.serviceWorker.register('/sw.js');
  const registration = await serviceWorkerReady();
  let existing = await registration.pushManager.getSubscription();
  if (existing) {
    const previous = new Uint8Array(existing.options.applicationServerKey || new ArrayBuffer(0));
    if (key.length !== previous.length || key.some((byte, i) => byte !== previous[i])) { await existing.unsubscribe(); existing = null; }
  }
  const subscription = existing ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  try {
    await api('/push', session, 'POST', { action: 'subscribe', subscription: subscription.toJSON() });
  } catch (error) {
    if (!existing) await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}
async function serviceWorkerReady() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Bildirim servisi başlatılamadı.')), 7_500);
    })]);
  } finally { clearTimeout(timer); }
}
export async function disablePilotPush(session: Session) {
  if (isRidersAndroid()) {
    await ridersAndroid.delivery({ enabled: false });
    const { token } = await ridersAndroid.token();
    await api('/push', session, 'POST', { action: 'android-unsubscribe', token });
  } else if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      try { await subscription.unsubscribe(); }
      finally { await api('/push', session, 'POST', { action: 'unsubscribe', endpoint: subscription.endpoint }); }
    }
  }
}
export async function testPilotPush(session: Session) {
  if (isRidersAndroid()) {
    const { token } = await ridersAndroid.token();
    return api<{ accepted: boolean }>('/push', session, 'POST', { action: 'android-test', token });
  }
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) throw new Error('Önce bildirimleri aç.');
  const test=()=>api<{accepted:boolean}>('/push',session,'POST',{action:'test',endpoint:subscription.endpoint});
  try{return await test();}
  catch(error){
    // Repair missing server-side registration without deleting site data or changing keys.
    if(error instanceof PilotError && error.code==='subscription_not_found' && Notification.permission==='granted'){
      await api('/push',session,'POST',{action:'subscribe',subscription:subscription.toJSON()});
      return await test();
    }
    if(error instanceof PilotError && error.code==='push_subscription_expired') await subscription.unsubscribe().catch(()=>{});
    throw error;
  }
}
