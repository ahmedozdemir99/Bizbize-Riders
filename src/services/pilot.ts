import type {DirectReaction} from '../../shared/directReactions';
import type {PilotLocation} from './pilotLocation';
export type Rider = { id: string; name: string };
export type Session = { token: string; user: Rider };
export type DirectReply = { id:string; senderId:string; text:string; attachment?:{label:string;mime:string}; location?:PilotLocation };
export type Message = { id: string; senderId: string; recipientId: string; text: string; createdAt: string; read?: boolean; reactions?: {emoji:DirectReaction;mine:boolean}[]; replyTo?: DirectReply };
export type Call = { id: string; callerId: string; calleeId: string; kind: 'audio' | 'video'; status: string; offer: RTCSessionDescriptionInit; answer?: RTCSessionDescriptionInit; createdAt: string };
export type Signal = { id: string; senderId: string; candidate: RTCIceCandidateInit };

export const PILOT_URL = String(import.meta.env.VITE_RIDERS_API_URL || '').trim().replace(/\/+$/, '');
const SESSION_KEY = 'riders-pilot-session-v1';

export function readPilotSession(): Session | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    return saved?.url === PILOT_URL && typeof saved.session?.token === 'string' &&
      typeof saved.session.user?.id === 'string' && typeof saved.session.user?.name === 'string' ? saved.session : null;
  } catch { return null; }
}
export function writePilotSession(session: Session | null) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify({ url: PILOT_URL, session }));
  else localStorage.removeItem(SESSION_KEY);
}

export class PilotError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
export async function api<T>(path: string, session: Session | null, method = 'GET', body?: unknown, signal?:AbortSignal): Promise<T> {
  if (!PILOT_URL) throw new Error('Riders sunucusu tanımlanmamış.');
  const base = new URL(PILOT_URL);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost','127.0.0.1'].includes(base.hostname))) {
    throw new Error('Riders sunucusu bağlantısı güvenli değil.');
  }
  // Live source lookup and Gemini run in sequence. Don't cut off their
  // response at the normal short chat/poll deadline.
  const timeout=AbortSignal.timeout(path==='/rid/gemini'&&method==='POST'?26_000:10_000);
  const requestSignal=signal?(typeof AbortSignal.any==='function'?AbortSignal.any([signal,timeout]):signal):timeout;
  const res = await fetch(`${PILOT_URL}/v1${path}`, {
    method, credentials: 'omit', cache: 'no-store', redirect: 'error',
    signal: requestSignal,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(session ? { authorization: `Bearer ${session.token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new PilotError(res.status, typeof data.error === 'string' ? data.error : 'request_failed');
  return data as T;
}
export const peerQuery = (peerId: string) => '?peerId=' + encodeURIComponent(peerId);
export const callPath = (callId: string) => '/calls/' + encodeURIComponent(callId);
export const otherRider = (call: Call, self: string) => call.callerId === self ? call.calleeId : call.callerId;
export const isLiveInvite = (call: Call) => call.status === 'ringing' &&
  Number.isFinite(Date.parse(call.createdAt)) && Date.now() - Date.parse(call.createdAt) < 45_000;
export const isDesktopWeb = () => !/iPhone|iPad|iPod/i.test(navigator.userAgent);
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const INVITE_LINK = /^#davet=(r1\.[1-9][0-9]{9}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43})$/;
export function takePilotInvite(): string | null {
  const url = new URL(location.href);
  if (!/^#davet(?:=|$)/.test(url.hash)) return null;
  const code = INVITE_LINK.exec(url.hash)?.[1] ?? null;
  // Keep the code only in this view. Never persist it or leave it in the address bar.
  url.hash = '';
  history.replaceState(history.state, '', url);
  return code;
}
