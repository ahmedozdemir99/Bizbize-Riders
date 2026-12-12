import type { Database } from './db';

export async function directInbox(db:Database,uid:string) {
  return db.query(`select peer.id,peer.name,
    case when msg.body like '[Riders konumu] %' then 'Konum'
         when msg.body like '[Riders eki] %' then 'Ek dosya'
         when msg.body ~ '(^|[^[:alnum:]])r1[.][0-9]{10}[.]' then 'Davet kodu'
         else left(regexp_replace(msg.body,'[[:space:]]+',' ','g'),96) end as preview,
    (msg.sender_id=$1) as mine,
    to_char(msg.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt",
    exists(select 1 from riders.messages pending
      where pending.sender_id=peer.id and pending.recipient_id=$1 and not pending.read_by_recipient) as unread
    from riders.users actor join riders.users peer
      on actor.smoke_group is not distinct from peer.smoke_group and peer.id<>actor.id
    join lateral(
      select m.id,m.sender_id,m.body,m.created_at from riders.messages m
        where (m.sender_id=actor.id and m.recipient_id=peer.id) or (m.sender_id=peer.id and m.recipient_id=actor.id)
        order by m.created_at desc,m.id desc limit 1
    ) msg on true
    where actor.id=$1 and (peer.purge_after is null or peer.purge_after>now())
    order by msg.created_at desc,msg.id desc limit 100`,[uid]);
}
