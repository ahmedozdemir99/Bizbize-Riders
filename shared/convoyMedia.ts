export const convoyMediaMarker='[Riders kortej özel eki]';
export const convoyMediaLabel='📎 Dosya';
export const convoyMediaBytes=10_000_000;
export const convoyMediaChunk=1_000_000;

export const convoyMimeByExt={
  jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',
  mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',wav:'audio/wav',ogg:'audio/ogg',opus:'audio/ogg',
  webm:'video/webm',mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',
  pdf:'application/pdf',txt:'text/plain',doc:'application/msword',xls:'application/vnd.ms-excel',ppt:'application/vnd.ms-powerpoint',
  docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt:'application/vnd.oasis.opendocument.text',ods:'application/vnd.oasis.opendocument.spreadsheet',
  odp:'application/vnd.oasis.opendocument.presentation',
} as const;
export const convoyMediaAccept=Object.keys(convoyMimeByExt).map(ext=>'.'+ext).join(',');
export function convoyMediaMime(name:string,supplied:unknown) {
  const ext=name.split('.').at(-1)?.toLowerCase() as keyof typeof convoyMimeByExt|undefined;
  if(!ext||!Object.hasOwn(convoyMimeByExt,ext))return null;
  const expected=convoyMimeByExt[ext];
  const mime=typeof supplied==='string'?supplied.trim().toLowerCase().split(';',1)[0]:'';
  if(!mime||mime==='application/octet-stream'||mime===expected)return expected;
  if(ext==='webm'&&mime==='audio/webm')return 'audio/webm';
  if((ext==='m4a'||ext==='mp4')&&['video/mp4','audio/mp4','audio/x-m4a'].includes(mime))return ext==='m4a'||mime==='audio/mp4'?'audio/mp4':'video/mp4';
  if((ext==='ogg'||ext==='opus')&&mime==='application/ogg')return 'audio/ogg';
  if(ext==='wav'&&['audio/x-wav','audio/wave','audio/vnd.wave'].includes(mime))return 'audio/wav';
  return null;
}
