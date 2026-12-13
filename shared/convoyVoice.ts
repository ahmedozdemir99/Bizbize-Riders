export const convoyVoiceMarker='[Riders kortej sesli mesajı]';
export const convoyVoiceLabel='🎙 Sesli mesaj';
export const convoyVoiceBytes=512*1024;
export const convoyVoiceMaxMs=30_000;
export const convoyVoiceTypes=['audio/webm','audio/mp4','audio/ogg'] as const;
export type ConvoyVoiceMime=typeof convoyVoiceTypes[number];
export function convoyVoiceMime(value:unknown):ConvoyVoiceMime|null {
  const mime=typeof value==='string'?value.trim().toLowerCase().split(';',1)[0]:'';
  return (convoyVoiceTypes as readonly string[]).includes(mime)?mime as ConvoyVoiceMime:null;
}
