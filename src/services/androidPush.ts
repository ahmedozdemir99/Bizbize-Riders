import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { NotificationIntent } from './notifications';

export type AndroidIntent = NotificationIntent & { action?: 'open' | 'reject' | 'accept'; expiresAt?: number; history?: boolean; caller?:string };
interface RidersAndroidPlugin {
  settings(): Promise<{ permission: 'granted' | 'denied'; configured: boolean; fullScreen: boolean; enabled?: boolean }>;
  requestPermission(): Promise<{ permission: 'granted' | 'denied' }>;
  requestCallScreen(): Promise<void>;
  openRoadMap(options:{latitude:number;longitude:number}):Promise<void>;
  listenVinvin(): Promise<{transcript:string;alternatives?:string[]}>;
  speakVinvin(options:{text:string}): Promise<void>;
  stopVinvinSpeech(): Promise<void>;
  token(): Promise<{ token: string }>;
  delivery(options: { enabled: boolean }): Promise<void>;
  dismiss(options: { callId: string }): Promise<void>;
  callerNames(options:{riders:{id:string;name:string}[]}):Promise<void>;
  lockedAction():Promise<AndroidIntent>;
  lockedConnected(options:{callId:string}):Promise<void>;
  lockedClose():Promise<void>;
  pending(): Promise<AndroidIntent>;
  contactLink(): Promise<{code?:string}>;
  shareContact(options:{code:string}):Promise<void>;
  addListener(event: 'intent', listener: (intent: AndroidIntent) => void): Promise<PluginListenerHandle>;
  addListener(event: 'resumed', listener: () => void): Promise<PluginListenerHandle>;
}
export const isRidersAndroid = () => Capacitor.getPlatform() === 'android' && Capacitor.isNativePlatform();
export const isRidersAndroidBuild = () => import.meta.env.MODE === 'android' || isRidersAndroid();
export const ridersAndroid = registerPlugin<RidersAndroidPlugin>('RidersAndroid');
