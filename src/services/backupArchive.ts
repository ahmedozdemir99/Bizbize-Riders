import {parseBackup} from './backup';
import type {MessageType} from '../types';
import type {Message as PilotMessage, Rider} from './pilot';

export const maxBackupFileBytes = 12 * 1024 * 1024;
export const archivedType: Record<MessageType, string> = {
  text: 'Mesaj', image: 'Fotoğraf', video: 'Video', audio: 'Ses kaydı', file: 'Dosya', location: 'Konum',
};
export type ArchiveEntry = {
  sender: string;
  time: number | null;
  type: MessageType;
  text: string;
  attachment: string;
  deleted: boolean;
};
export type ArchivedChat = {id: string; title: string; kind: 'Özel sohbet' | 'Kortej'; entries: ArchiveEntry[]};
const plain = (value: unknown, limit: number) => typeof value === 'string' ? value.slice(0,limit).replaceAll('\0','') : '';
const validTime = (time: number) => Number.isFinite(new Date(time).getTime());
export function prepareBackupArchive(source: string): ArchivedChat[] {
  const backup = parseBackup(source);
  if (backup.messages.length > 50000) throw new Error('Bu yedek 50.000 kayıttan büyük. Daha küçük bir dosya seç.');
  const chats = new Map<string, ArchivedChat>();
  const get = (id: string, dm: boolean, name?: string) => {
    let chat = chats.get(id);
    if (!chat) {
      if (chats.size >= 5000) throw new Error('Bu yedekte çok fazla sohbet var. Daha küçük bir dosya seç.');
      chat = {id, kind: dm?'Özel sohbet':'Kortej', title:name||(dm?'Adsız özel sohbet':'Adsız kortej'), entries:[]};
      chats.set(id,chat);
    }
    return chat;
  };
  for (const [id,group] of Object.entries(backup.customGroups)) {
    if (!id.startsWith('dm_')) get(id,false,plain(group.info.name,160));
  }
  for (const [id,contact] of Object.entries(backup.dmContacts)) {
    if (id.startsWith('dm_')) get(id,true,plain(contact.name,160));
  }
  for (const m of backup.messages) {
    const dm = m.group_id.startsWith('dm_');
    const chat = get(m.group_id,dm,m.group_id==='global'?'Ortak Kortej':undefined);
    const deleted = m.deleted===true;
    chat.entries.push({
      sender:plain(m.sender_name,120) || 'Bilinmeyen sürücü',
      time:validTime(m.time) ? m.time : null,
      type:m.type,
      // v2 location payloads may contain coordinates; never display the raw payload.
      text:deleted || m.type!=='text' ? '' : plain(m.text,4000),
      attachment:!deleted && m.type==='file' ? archivedFilename(m.filename) : '',
      deleted,
    });
  }
  for (const chat of chats.values()) chat.entries.sort((a,b)=>(b.time??0)-(a.time??0));
  return [...chats.values()].sort((a,b)=>
    ((b.entries[0]?.time??0)-(a.entries[0]?.time??0)) || a.title.localeCompare(b.title,'tr'));
}
function archivedFilename(value: unknown) {
  const text=plain(value,240);
  if (/^(?:https?:|data:|blob:|javascript:)/i.test(text.trim())) return '';
  return text.split(/[\\/]/).pop() || '';
}

export function createVisibleConversationBackup(self: Rider, peer: Rider, messages: readonly PilotMessage[]) {
  const date = new Date();
  const groupId = 'dm_' + [self.id,peer.id].sort().join('_');
  const pair = (message: PilotMessage) =>
    (message.senderId===self.id && message.recipientId===peer.id) ||
    (message.senderId===peer.id && message.recipientId===self.id);
  return {
    filename:'BizBizeRiders_Gorunen-Sohbet_'+date.toISOString().slice(0,10)+'.json',
    data:{
      app:'BizBize Riders',version:2,username:self.name,deviceId:self.id,exportDate:date.toISOString(),
      customGroups:{},dmContacts:{[groupId]:{id:peer.id,name:peer.name}},
      messages:messages.filter(pair).slice(-100).flatMap(m=>{
        const time=Date.parse(m.createdAt);
        if (!validTime(time)) return [];
        return [{
          id:m.id,group_id:groupId,sender_id:m.senderId,recipient_id:m.recipientId,
          sender_name:m.senderId===self.id ? self.name : peer.name,type:'text' as const,
          text:plain(m.text,4000),time,created_at:m.createdAt,
        }];
      }),
    },
  };
}
