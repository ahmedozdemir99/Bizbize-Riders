import type {Invite} from './invites';
export type Row=Record<string,any>;
export interface Database { query(sql:string, values?:unknown[]):Promise<Row[]>; }

const messageCols='id, sender_id as "senderId", recipient_id as "recipientId", body as text, to_char(created_at at time zone \'UTC\', \'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\') as "createdAt"';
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
export async function rateLimit(db:Database,key:string,perMinute:number) {
  const entry=await first(db.query(`insert into riders.rate_limits(rate_key,minute,count)
  values($1,date_trunc('minute',now()),1)
  on conflict(rate_key) do update set
    count=case when riders.rate_limits.minute=excluded.minute then riders.rate_limits.count+1 else 1 end,
    minute=excluded.minute
  where riders.rate_limits.minute<>excluded.minute or riders.rate_limits.count<$2
  returning count`,[key,perMinute]));
  return !!entry;
}
export async function peers(db:Database,uid:string) {
  return db.query(`select peer.id,peer.name from riders.users peer join riders.users caller
    on caller.smoke_group is not distinct from peer.smoke_group where caller.id=$1 and peer.id<>$1
    and (peer.purge_after is null or peer.purge_after>now()) order by lower(peer.name),peer.id limit 199`,[uid]);
}
export async function messages(db:Database,uid:string,peer:string) {
  const rows=await db.query(`select ${messageCols} from riders.messages
    where (sender_id=$1 and recipient_id=$2) or (sender_id=$2 and recipient_id=$1)
    order by created_at desc,id desc limit 100`,[uid,peer]);
  return rows.reverse();
}
export async function message(db:Database,uid:string,peer:string,body:string) {
  return first(db.query(`insert into riders.messages(id,sender_id,recipient_id,body)
    select $1,$2,$3,$4 where exists(
      select 1 from riders.users peer join riders.users caller on caller.smoke_group is not distinct from peer.smoke_group
      where caller.id=$2 and peer.id=$3 and (peer.purge_after is null or peer.purge_after>now())
        and (caller.purge_after is null or caller.purge_after>now()))
    returning ${messageCols}`,[crypto.randomUUID(),uid,peer,body]));
}
export async function calls(db:Database,uid:string,peer:string|null) {
  return db.query(`select ${callCols} from riders.calls
   where (caller_id=$1 and ($2::uuid is null or callee_id=$2))
      or (callee_id=$1 and ($2::uuid is null or caller_id=$2))
   order by created_at desc,id desc limit 30`,[uid,peer]);
}
// History is distinct from live signaling; return only the signed-in participant's metadata.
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
  where (c.caller_id=$1 or c.callee_id=$1) and (
    c.status in ('ended','rejected')
    or (c.status='ringing' and c.expires_at<=now())
    or (c.status='connected' and c.updated_at<=now()-interval '6 hours')
  )
  order by c.created_at desc,c.id desc limit 50`,[uid]);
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
