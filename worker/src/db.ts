import type {Invite} from './invites';
import {decodePilotLocation} from '../../src/services/pilotLocation';
export type Row=Record<string,any>;
export interface Database { query(sql:string, values?:unknown[]):Promise<Row[]>; }

const messageCols=`m.id,m.sender_id as "senderId",m.recipient_id as "recipientId",m.body as text,
  to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
  nullif(m.read_by_recipient,false) as read,
  case when q.body like '[Riders konumu] %' then left(q.body,80) end as "quoteLocationSource",
  case when q.id is not null then jsonb_build_object('id',q.id,'senderId',q.sender_id,'text',
    case when q.body like '[Riders konumu] %' then 'Konum'
      when q.body like '[Riders eki] %' then 'Ek dosya'
      when q.body like '[Riders GIF v1] %' then 'GIF'
      else left(q.body,160) end) ||
    case when qa.id is not null then jsonb_build_object('attachment',jsonb_build_object('label',qa.label,'mime',qa.media_type))
      else '{}'::jsonb end end as "replyTo"`;
// The authorization checks (ownership/peer) still apply independently of this visibility cutoff.
export const directMessageVisible=(alias:string,viewer:string)=>`not exists (
 select 1 from riders.direct_chat_clears cut where cut.user_id=${viewer}
  and cut.peer_id=case when ${alias}.sender_id=${viewer} then ${alias}.recipient_id else ${alias}.sender_id end
  and ${alias}.created_at<=cut.cleared_at) and not exists (
 select 1 from riders.direct_message_hides h where h.user_id=${viewer} and h.message_id=${alias}.id)`;
const quoteJoin=(viewer:string)=>`left join riders.messages q on q.id=m.reply_to and
  ((q.sender_id=m.sender_id and q.recipient_id=m.recipient_id) or
    (q.sender_id=m.recipient_id and q.recipient_id=m.sender_id)) and ${directMessageVisible('q',viewer)}
  left join riders.direct_attachments qa on qa.id=q.id`;
function presentMessage(row:Row){
  const {read,reactions,replyTo,quoteLocationSource,...base}=row;
  const location=typeof quoteLocationSource==='string'?decodePilotLocation(quoteLocationSource):null;
  return {...base,...(read?{read:true}:{}),...(reactions?.length?{reactions}:{}),
    ...(replyTo?{replyTo:location?{...replyTo,location}:replyTo}:{})};
}
const callCols=`id,caller_id as "callerId",callee_id as "calleeId",kind,
case when (status='ringing' and expires_at<=now()) or (status='connected' and updated_at<=now()-interval '6 hours') then 'ended' else status end as status,
offer,answer,to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"`;
const activeCall=`((status='ringing' and expires_at>now()) or (status='connected' and updated_at>now()-interval '6 hours'))`;

export const first=async (promise:Promise<Row[]>):Promise<Row|undefined>=>(await promise)[0];
export async function sessionOwner(db:Database,hash:string) {
  return first(db.query(`select u.id,u.name,u.smoke_group from riders.sessions s join riders.users u on u.id=s.user_id
  where s.token_hash=$1 and s.expires_at>now() and (u.purge_after is null or u.purge_after>now())`,[hash]));
}
export async function register(db:Database,name:string,hash:string,invite:Invite) {
  return first(db.query(`select id,name from riders.redeem_invite($1,$2,$3,$4,$5,$6)`,
    [crypto.randomUUID(),name,hash,invite.digest,invite.expiresAt,invite.smokeGroup]));
}
export async function rateLimit(db:Database,key:string,limit:number,window: "minute"|"hour" = "minute") {
  const entry=await first(db.query(`insert into riders.rate_limits(rate_key,minute,count)
  values($1,date_trunc($3::text,now()),1)
  on conflict(rate_key) do update set
    count=case when riders.rate_limits.minute=excluded.minute then riders.rate_limits.count+1 else 1 end,
    minute=excluded.minute
  where riders.rate_limits.minute<>excluded.minute or riders.rate_limits.count<$2
  returning count`,[key,limit,window]));
  return !!entry;
}
export async function peers(db:Database,uid:string) {
  return db.query(`select peer.id,peer.name from riders.users peer join riders.users caller
    on caller.smoke_group is not distinct from peer.smoke_group where caller.id=$1 and peer.id<>$1
    and (peer.purge_after is null or peer.purge_after>now()) order by lower(peer.name),peer.id limit 199`,[uid]);
}
export async function messages(db:Database,uid:string,peer:string) {
  const rows=await db.query(`with recent as (
      select v.* from riders.messages v where ((v.sender_id=$1 and v.recipient_id=$2) or (v.sender_id=$2 and v.recipient_id=$1))
        and ${directMessageVisible('v','$1')}
      order by created_at desc,id desc limit 100
    ) select ${messageCols},
    (select jsonb_agg(jsonb_build_object('emoji',r.emoji,'mine',r.user_id=$1) order by r.user_id)
      from riders.direct_reactions r where r.message_id=m.id and r.user_id in(m.sender_id,m.recipient_id)) as reactions
    from recent m ${quoteJoin('$1')}
    order by m.created_at,m.id`,[uid,peer]);
  return rows.map(presentMessage);
}
export async function message(db:Database,uid:string,peer:string,body:string,replyTo:string|null=null) {
  const saved=await first(db.query(`with sent as (
    insert into riders.messages(id,sender_id,recipient_id,body,reply_to)
    select $1,$2,$3,$4,$5 where exists(
      select 1 from riders.users peer join riders.users caller on caller.smoke_group is not distinct from peer.smoke_group
      where caller.id=$2 and peer.id=$3 and (peer.purge_after is null or peer.purge_after>now())
        and (caller.purge_after is null or caller.purge_after>now()))
    and ($5::uuid is null or exists(select 1 from riders.messages q where q.id=$5
      and ((q.sender_id=$2 and q.recipient_id=$3) or (q.sender_id=$3 and q.recipient_id=$2))
      and ${directMessageVisible('q','$2')}))
    returning *)
    select ${messageCols} from sent m ${quoteJoin('$2')}`,[crypto.randomUUID(),uid,peer,body,replyTo]));
  return saved?presentMessage(saved):undefined;
}
// Per-viewer hide: the underlying message and the other participant's history remain intact.
export async function hideDirectMessage(db:Database,uid:string,id:string) {
  return first(db.query(`with accessible as (
    select m.id from riders.messages m where m.id=$1 and $2 in(m.sender_id,m.recipient_id)
  ), hidden as (
    insert into riders.direct_message_hides(user_id,message_id)
    select $2,id from accessible on conflict do nothing
  ) select id from accessible`,[id,uid]));
}
export async function clearDirectChat(db:Database,uid:string,peer:string){
 return first(db.query(`insert into riders.direct_chat_clears(user_id,peer_id,cleared_at)
   select caller.id,p.id,statement_timestamp() from riders.users caller
   join riders.users p on p.smoke_group is not distinct from caller.smoke_group
   where caller.id=$1 and p.id=$2 and caller.id<>p.id and (p.purge_after is null or p.purge_after>now())
   on conflict(user_id,peer_id) do update set cleared_at=greatest(riders.direct_chat_clears.cleared_at,excluded.cleared_at)
   returning user_id`,[uid,peer]));
}
export async function markDirectRead(db:Database,uid:string,peer:string,ids:string[]) {
  await db.query(`update riders.messages m set read_by_recipient=true
    where m.recipient_id=$1 and m.sender_id=$2 and m.id=any($3::uuid[]) and not m.read_by_recipient
      and ${directMessageVisible('m','$1')}`,[uid,peer,ids]);
}
export async function setDirectReaction(db:Database,uid:string,id:string,emoji:string|null) {
  return first(db.query(`with accessible as (
      select m.id from riders.messages m where m.id=$1 and $2 in(m.sender_id,m.recipient_id) and ${directMessageVisible('m','$2')}
    ), removed as (
      delete from riders.direct_reactions r using accessible a where r.message_id=a.id and r.user_id=$2 and $3::text is null
    ), saved as (
      insert into riders.direct_reactions(message_id,user_id,emoji)
      select a.id,$2,$3 from accessible a where $3::text is not null
      on conflict(message_id,user_id) do update set emoji=excluded.emoji
    ) select id from accessible`,[id,uid,emoji]));
}
export async function calls(db:Database,uid:string,peer:string|null) {
  return db.query(`select ${callCols} from riders.calls
   where (caller_id=$1 and ($2::uuid is null or callee_id=$2))
      or (callee_id=$1 and ($2::uuid is null or caller_id=$2))
   order by created_at desc,id desc limit 30`,[uid,peer]);
}
// History is distinct from live signaling; list and hide only records eligible as history.
const historicalCall = `(
    c.status in ('ended','rejected')
    or (c.status='ringing' and c.expires_at<=now())
    or (c.status='connected' and c.updated_at<=now()-interval '6 hours')
  )`;
export async function callHistory(db:Database,uid:string) {
  return db.query(`select c.id,peer.id as "peerId",peer.name as "peerName",c.kind,
    case when c.caller_id=$1 then 'outgoing' else 'incoming' end as direction,
    case
      when c.status='ringing' then 'missed'
      when c.status='rejected' then 'rejected'
      when c.status='ended' and c.answer is null then 'cancelled'
      else 'ended'
    end as status,
    to_char(c.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
  from riders.calls c
  join riders.users peer on peer.id=case when c.caller_id=$1 then c.callee_id else c.caller_id end
  where (c.caller_id=$1 or c.callee_id=$1) and ${historicalCall}
  and not exists (select 1 from riders.hidden_call_history h where h.user_id=$1 and h.call_id=c.id)
  order by c.created_at desc,c.id desc limit 50`,[uid]);
}

// Do not suppress an active call or a future call when clearing: capture only
// history-eligible entries at the start of this statement, not a date cutoff.
export async function hideCallHistory(db:Database,uid:string,id:string|null) {
  return first(db.query(`with eligible as materialized (
    select c.id from riders.calls c where (c.caller_id=$1 or c.callee_id=$1)
    and ($2::text is null or c.id=$2) and ${historicalCall}
  ), hidden as (
    insert into riders.hidden_call_history(user_id,call_id)
      select $1,id from eligible on conflict do nothing returning call_id
  ) select exists(select 1 from eligible) as found, (select count(*)::int from hidden) as removed`,[uid,id]));
}

export async function createCall(db:Database,uid:string,peer:string,kind:string,offer:Row) {
  return first(db.query(`select ${callCols} from riders.start_call($1,$2,$3,$4,$5)`,
    ['call_'+crypto.randomUUID(),uid,peer,kind,JSON.stringify(offer)]));
}
export async function updateCall(db:Database,uid:string,id:string,status:string,answer:Row|null) {
  return first(db.query(`update riders.calls set status=$3, answer=case when $3='connected' then $4::jsonb else answer end, updated_at=now()
   where id=$1 and ${activeCall} and (
      (status='ringing' and ((callee_id=$2 and $3 in ('connected','rejected')) or (caller_id=$2 and $3='ended')))
      or (status='connected' and $3='ended' and $2 in(caller_id,callee_id))
   ) returning ${callCols}`,[id,uid,status,answer===null?null:JSON.stringify(answer)]));
}
export async function signals(db:Database,uid:string,id:string) {
  const result=await first(db.query(`select coalesce(jsonb_agg(jsonb_build_object(
      'id',s.id::text,'senderId',s.sender_id,'candidate',s.candidate) order by s.id) filter(where s.id is not null),'[]'::jsonb) as signals
    from riders.calls c left join riders.signals s on s.call_id=c.id and s.sender_id<>$2
    where c.id=$1 and $2 in(c.caller_id,c.callee_id) group by c.id`,[id,uid]));
  return result?.signals;
}
export async function addSignal(db:Database,uid:string,id:string,candidate:Row) {
  return first(db.query(`insert into riders.signals(call_id,sender_id,candidate)
   select id,$2,$3::jsonb from riders.calls
   where id=$1 and $2 in(caller_id,callee_id) and ${activeCall}
   and (select count(*) from riders.signals s where s.call_id=$1 and s.sender_id=$2)<256
   returning id::text,sender_id as "senderId",candidate`,[id,uid,JSON.stringify(candidate)]));
}
