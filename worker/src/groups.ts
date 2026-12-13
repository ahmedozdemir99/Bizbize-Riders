import {canContact} from './contacts';
import {convoyMediaMarker} from '../../shared/convoyMedia';
import {convoyVoiceMarker} from '../../shared/convoyVoice';
import {meetupRequest} from './meetups';
import {first,rateLimit,type Database,type Row} from './db';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validName=(name:string)=>name.length>=2&&name.length<=60&&!/[\u0000-\u001f\u007f]/.test(name);
const time=`to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const quote=`case when q.id is null then null else jsonb_build_object(
  'id',q.id,'senderId',q.sender_id,'senderName',quote_sender.name,'text',left(q.body,160)
) end as "replyTo"`;

type Result=[number,Row];
export async function groupRequest(db:Database,uid:string,path:string,method:string,read:()=>Promise<Row>):Promise<Result|null> {
  if(path==='/v1/ride-groups'){
    if(method==='GET'){
      const groups=await db.query(`select g.id,g.name,g.owner_id=$1 as owner,
        (select count(*)::int from riders.ride_group_members x where x.group_id=g.id) as "memberCount"
        from riders.ride_group_members gm join riders.ride_groups g on g.id=gm.group_id
        where gm.user_id=$1 and g.archived_at is null order by g.created_at desc,g.id limit 70`,[uid]);
      const invites=await db.query(`select g.id,g.name,u.name as "ownerName"
        from riders.ride_group_invites i join riders.ride_groups g on g.id=i.group_id
        join riders.users u on u.id=g.owner_id where i.user_id=$1 and i.expires_at>now() and g.archived_at is null
        order by i.expires_at desc,g.id limit 50`,[uid]);
      const archived=await db.query(`select id,name from riders.ride_groups where owner_id=$1 and archived_at is not null
        order by archived_at desc,id limit 50`,[uid]);
      return [200,{groups,invites,archived}];
    }
    if(method==='POST'){
      const body=await read();
      const name=typeof body.name==='string'?body.name.trim():'';
      if(!validName(name))return [400,{error:'invalid_group_name'}];
      if(!await rateLimit(db,'ride-group-create:'+uid,4))return [429,{error:'rate_limited'}];
      const id=crypto.randomUUID();
      const row=await first(db.query('select riders.create_ride_group($1,$2,$3) as id',[id,uid,name]));
      return row?.id?[201,{group:{id,name,owner:true,memberCount:1}}]:[409,{error:'group_limit'}];
    }
    return null;
  }
  if(path==='/v1/ride-groups/bulk-remove'&&method==='POST'){
    const body=await read();
    const ids=[body.archiveIds,body.leaveIds];
    if(ids.some(list=>!Array.isArray(list)||list.length>70||list.some(id=>typeof id!=='string'||!uuid.test(id)))||
      !ids.flat().length||ids.flat().length>70||new Set(ids.flat().map(id=>id.toLowerCase())).size!==ids.flat().length)
      return [400,{error:'invalid_group_selection'}];
    if(!await rateLimit(db,'ride-group-bulk:'+uid,5))return [429,{error:'rate_limited'}];
    const result=await db.query(`with archived as (
      update riders.ride_groups set archived_at=now() where id=any($2::uuid[]) and owner_id=$1 and archived_at is null returning id
    ), removed_invites as (
      delete from riders.ride_group_invites i using archived where i.group_id=archived.id
    ), left_groups as (
      delete from riders.ride_group_members m using riders.ride_groups g where m.group_id=g.id and m.user_id=$1
        and g.id=any($3::uuid[]) and g.owner_id<>$1 and g.archived_at is null returning m.group_id as id
    ) select id,'archived' as action from archived union all select id,'left' from left_groups`,[uid,...ids]);
    return [200,{changed:result}];
  }
  // Separate from the legacy archival endpoint so cached older clients never change to destructive semantics.
  if(path==='/v1/ride-groups/delete-or-leave'&&method==='POST'){
    const body=await read();
    const ids=[body.deleteIds,body.leaveIds];
    if(body.confirmDelete!==true||ids.some(list=>!Array.isArray(list)||list.length>70||list.some(id=>typeof id!=='string'||!uuid.test(id)))||
      !ids.flat().length||ids.flat().length>70||new Set(ids.flat().map(id=>id.toLowerCase())).size!==ids.flat().length)
      return [400,{error:'invalid_group_selection'}];
    if(!await rateLimit(db,'ride-group-delete-bulk:'+uid,5))return [429,{error:'rate_limited'}];
    const result=await db.query(`with deleted as (
      delete from riders.ride_groups where owner_id=$1 and id=any($2::uuid[]) returning id
    ), left_groups as (
      delete from riders.ride_group_members m using riders.ride_groups g where m.group_id=g.id and m.user_id=$1
        and g.id=any($3::uuid[]) and g.owner_id<>$1 and g.archived_at is null returning m.group_id as id
    ) select id,'deleted' as action from deleted union all select id,'left' from left_groups`,[uid,...ids]);
    return [200,{changed:result}];
  }
  const route=path.match(/^\/v1\/ride-groups\/([^/]+)\/(invite|answer|messages|message-hide|roster|rename|archive|restore|delete|leave|remove|meetup|meetup-rsvp)$/);
  if(!route)return null;
  const [,groupId,action]=route;
  if(!uuid.test(groupId))return [404,{error:'group_not_available'}];
  if(action==='meetup'||action==='meetup-rsvp')return meetupRequest(db,uid,groupId,action,method,read);
  const unavailable:Result=[404,{error:'group_not_available'}];
  if(action==='delete'&&method==='POST'){
    const body=await read();
    if(body.confirmDelete!==true)return [400,{error:'group_delete_confirmation_required'}];
    if(!await rateLimit(db,'ride-group-delete:'+uid,8))return [429,{error:'rate_limited'}];
    // All group data has cascading foreign keys. The single guarded deletion covers active and archived groups.
    const changed=await first(db.query('delete from riders.ride_groups where id=$1 and owner_id=$2 returning id',[groupId,uid]));
    return changed?[200,{ok:true}]:unavailable;
  }
  if(action==='roster'&&method==='GET'){
    const rows=await db.query(`select u.id,u.name,u.id=g.owner_id as owner
      from riders.ride_groups g join riders.ride_group_members member on member.group_id=g.id
      join riders.users u on u.id=member.user_id
      where g.id=$1 and g.archived_at is null
        and exists(select 1 from riders.ride_group_members a where a.group_id=g.id and a.user_id=$2)
      order by (u.id=g.owner_id) desc,lower(u.name),u.id limit 24`,[groupId,uid]);
    return rows.length?[200,{members:rows}]:unavailable;
  }
  if(['rename','archive','restore','leave','remove'].includes(action)&&method==='POST'){
    const body=await read();
    if(!await rateLimit(db,'ride-group-manage:'+uid,20))return [429,{error:'rate_limited'}];
    if(action==='rename'){
      const name=typeof body.name==='string'?body.name.trim():'';
      if(!validName(name))return [400,{error:'invalid_group_name'}];
      const changed=await first(db.query(`update riders.ride_groups set name=$3
        where id=$1 and owner_id=$2 and archived_at is null returning id`,[groupId,uid,name]));
      return changed?[200,{ok:true,name}]:unavailable;
    }
    if(action==='archive'){
      const changed=await first(db.query(`with archived as (
        update riders.ride_groups set archived_at=now() where id=$1 and owner_id=$2 and archived_at is null returning id
      ), removed_invites as (
        delete from riders.ride_group_invites i using archived where i.group_id=archived.id
      ) select id from archived`,[groupId,uid]));
      return changed?[200,{ok:true}]:unavailable;
    }
    if(action==='restore'){
      const restored=await first(db.query('select riders.restore_ride_group($1,$2) as ok',[groupId,uid]));
      return restored?.ok?[200,{ok:true}]:unavailable;
    }
    if(action==='leave'){
      const changed=await first(db.query(`delete from riders.ride_group_members m using riders.ride_groups g
        where m.group_id=g.id and g.id=$1 and m.user_id=$2 and g.owner_id<>$2 and g.archived_at is null returning m.user_id`,[groupId,uid]));
      return changed?[200,{ok:true}]:unavailable;
    }
    const target=typeof body.peerId==='string'?body.peerId:'';
    if(!uuid.test(target)||target.toLowerCase()===uid)return [400,{error:'invalid_peer'}];
    const changed=await first(db.query(`delete from riders.ride_group_members m using riders.ride_groups g
      where m.group_id=g.id and g.id=$1 and g.owner_id=$2 and m.user_id=$3 and m.user_id<>g.owner_id
        and g.archived_at is null returning m.user_id`,[groupId,uid,target]));
    return changed?[200,{ok:true}]:unavailable;
  }
  if(action==='invite'&&method==='POST'){
    const body=await read();const target=typeof body.peerId==='string'?body.peerId:'';
    if(!uuid.test(target)||target===uid)return [400,{error:'invalid_peer'}];
    if(!await rateLimit(db,'ride-group-invite:'+uid,12))return [429,{error:'rate_limited'}];
    if(!await canContact(db,uid,target.toLowerCase()))return [404,{error:'group_invite_unavailable'}];
    const row=await first(db.query('select riders.invite_ride_group($1,$2,$3) as ok',[groupId,uid,target]));
    return row?.ok?[201,{ok:true}]:[404,{error:'group_invite_unavailable'}];
  }
  if(action==='answer'&&method==='POST'){
    const body=await read();
    if(typeof body.accept!=='boolean')return [400,{error:'invalid_invite_answer'}];
    if(!await rateLimit(db,'ride-group-answer:'+uid,12))return [429,{error:'rate_limited'}];
    const row=await first(db.query('select riders.answer_ride_group_invite($1,$2,$3) as ok',[groupId,uid,body.accept]));
    return row?.ok?[200,{ok:true}]:[404,{error:'group_invite_unavailable'}];
  }
  if(action==='message-hide'&&method==='POST'){
    const body=await read();
    if(typeof body.messageId!=='string'||!uuid.test(body.messageId))return [400,{error:'invalid_message_id'}];
    if(!await rateLimit(db,'ride-group-hide:'+uid,30))return [429,{error:'rate_limited'}];
    // The locked membership and group are the boundary even if the caller
    // knows another group's message ID. A repeat of the same hide is harmless.
    const row=await first(db.query(`with permitted as (
      select m.id from riders.ride_group_messages m
      join riders.ride_groups g on g.id=m.group_id and g.archived_at is null
      join riders.ride_group_members member on member.group_id=g.id and member.user_id=$2
      where m.id=$3 and g.id=$1 and m.created_at>=member.joined_at for share of g,member,m
    ), hidden as (
      insert into riders.ride_group_message_hides(message_id,user_id)
      select id,$2 from permitted on conflict do nothing
    ) select id from permitted`,[groupId,uid,body.messageId]));
    return row?[200,{ok:true}]:[404,{error:'group_message_not_available'}];
  }
  if(action==='messages'&&method==='GET'){
    const member=await first(db.query('select 1 from riders.ride_group_members m join riders.ride_groups g on g.id=m.group_id where g.id=$1 and m.user_id=$2 and g.archived_at is null',[groupId,uid]));
    if(!member)return [404,{error:'group_not_available'}];
    const rows=await db.query(`select m.id,m.sender_id as "senderId",u.name as "senderName",m.body as text,${time} as "createdAt",${quote}
      from riders.ride_group_messages m join riders.ride_groups g on g.id=m.group_id and g.archived_at is null
      join riders.ride_group_members member on member.group_id=g.id and member.user_id=$2 and m.created_at>=member.joined_at
      left join riders.users u on u.id=m.sender_id
      left join riders.ride_group_messages q on q.id=m.reply_to and q.group_id=m.group_id and q.created_at>=member.joined_at
        and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=q.id and h.user_id=$2)
      left join riders.users quote_sender on quote_sender.id=q.sender_id
      where m.group_id=$1 and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=m.id and h.user_id=$2)
      order by m.created_at desc,m.id desc limit 100`,[groupId,uid]);
    return [200,{messages:rows.reverse()}];
  }
  if(action==='messages'&&method==='POST'){
    const body=await read();
    const text=typeof body.text==='string'?body.text.trim():'';
    const replyTo=body.replyTo??null;
    if(!text||text===convoyVoiceMarker||text===convoyMediaMarker||text.length>4000||text.includes('\u0000'))return [400,{error:'invalid_message'}];
    if(replyTo!==null&&(typeof replyTo!=='string'||!uuid.test(replyTo)))return [400,{error:'invalid_group_reply'}];
    if(!await rateLimit(db,'ride-group-message:'+uid,30))return [429,{error:'rate_limited'}];
    const row=await first(db.query(`with authorized as (
      select g.id,member.joined_at from riders.ride_groups g join riders.ride_group_members member on member.group_id=g.id
      where g.id=$2 and g.archived_at is null and member.user_id=$3 for share of g,member
    ), visible_quote as (
      select original.* from riders.ride_group_messages original join authorized a on a.id=original.group_id
      where original.id=$5::uuid and original.created_at>=a.joined_at
        and not exists(select 1 from riders.ride_group_message_hides h where h.message_id=original.id and h.user_id=$3)
      for key share of original
    ), sent as (
      insert into riders.ride_group_messages(id,group_id,sender_id,body,reply_to)
      select $1,authorized.id,$3,$4,$5 from authorized where $5::uuid is null or exists(select 1 from visible_quote)
      returning *)
      select m.id,m.sender_id as "senderId",u.name as "senderName",m.body as text,${time} as "createdAt",${quote}
      from sent m join riders.users u on u.id=m.sender_id
      left join visible_quote q on q.id=m.reply_to left join riders.users quote_sender on quote_sender.id=q.sender_id`,
      [crypto.randomUUID(),groupId,uid,text,replyTo]));
    return row?[201,{message:row}]:replyTo!==null?[404,{error:'group_reply_not_available'}]:[404,{error:'group_not_available'}];
  }
  return null;
}
