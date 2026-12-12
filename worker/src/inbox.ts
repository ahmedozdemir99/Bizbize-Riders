import {directMessageVisible,type Database} from './db';

export async function directInbox(db:Database,uid:string) {
  return db.query(`select peer.id,peer.name,
    case when msg.body like '[Riders konumu] %' then 'Konum'
         when msg.body like '[Riders eki] %' then 'Ek dosya'
         when msg.body like '[Riders GIF v1] %' then 'GIF'
         when msg.body ~ '(^|[^[:alnum:]])r1[.][0-9]{10}[.]' then 'Davet kodu'
         else left(regexp_replace(msg.body,'[[:space:]]+',' ','g'),96) end as preview,
    (msg.sender_id=$1) as mine,
    to_char(msg.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
    exists(select 1 from riders.messages pending
      where pending.sender_id=peer.id and pending.recipient_id=$1 and not pending.read_by_recipient and ${directMessageVisible('pending','$1')}) as unread
    from riders.users actor join riders.users peer
      on actor.smoke_group is not distinct from peer.smoke_group and peer.id<>actor.id
    join lateral(
      select m.id,m.sender_id,m.body,m.created_at from riders.messages m
        where ((m.sender_id=actor.id and m.recipient_id=peer.id) or (m.sender_id=peer.id and m.recipient_id=actor.id))
          and ${directMessageVisible('m','$1')}
        order by m.created_at desc,m.id desc limit 1
    ) msg on true
    where actor.id=$1 and (peer.purge_after is null or peer.purge_after>now())
    order by msg.created_at desc,msg.id desc limit 100`,[uid]);
}

export async function recentRiders(db:Database,uid:string) {
 return db.query(`with events as (
    select case when sender_id=$1 then recipient_id else sender_id end as peer_id,created_at
      from riders.messages m where $1 in(m.sender_id,m.recipient_id) and ${directMessageVisible('m','$1')}
    union all
    select case when caller_id=$1 then callee_id else caller_id end,created_at
      from riders.calls where $1 in(caller_id,callee_id) and status in ('connected','ended')
  ), last_seen as (
    select peer_id,max(created_at) as last_at from events group by peer_id
  )
  select p.id,p.name from last_seen s
  join riders.users u on u.id=$1
  join riders.users p on p.id=s.peer_id and p.smoke_group is not distinct from u.smoke_group
  where p.id<>u.id and (p.purge_after is null or p.purge_after>now())
  order by s.last_at desc,p.id limit 5`,[uid]);
}
