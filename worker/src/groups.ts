import {first,rateLimit,type Database,type Row} from './db';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const time=`to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
type Result=[number,Row];
export async function groupRequest(db:Database,uid:string,path:string,method:string,read:()=>Promise<Row>):Promise<Result|null> {
  if(path==='/v1/ride-groups'){
    if(method==='GET'){
      const groups=await db.query(`select g.id,g.name,g.owner_id=$1 as owner,
        (select count(*)::int from riders.ride_group_members x where x.group_id=g.id) as "memberCount"
        from riders.ride_group_members gm join riders.ride_groups g on g.id=gm.group_id
        where gm.user_id=$1 order by g.created_at desc,g.id limit 70`,[uid]);
      const invites=await db.query(`select g.id,g.name,u.name as "ownerName"
        from riders.ride_group_invites i join riders.ride_groups g on g.id=i.group_id
        join riders.users u on u.id=g.owner_id where i.user_id=$1 and i.expires_at>now()
        order by i.expires_at desc,g.id limit 50`,[uid]);
      return [200,{groups,invites}];
    }
    if(method==='POST'){
      const body=await read();
      const name=typeof body.name==='string'?body.name.trim():'';
      if(name.length<2||name.length>60||/[\u0000-\u001f\u007f]/.test(name))return [400,{error:'invalid_group_name'}];
      if(!await rateLimit(db,'ride-group-create:'+uid,4))return [429,{error:'rate_limited'}];
      const id=crypto.randomUUID();
      const row=await first(db.query('select riders.create_ride_group($1,$2,$3) as id',[id,uid,name]));
      return row?.id?[201,{group:{id,name,owner:true,memberCount:1}}]:[409,{error:'group_limit'}];
    }
    return null;
  }
  const route=path.match(/^\/v1\/ride-groups\/([^/]+)\/(invite|answer|messages)$/);
  if(!route)return null;
  const [,groupId,action]=route;
  if(!uuid.test(groupId))return [404,{error:'group_not_available'}];
  if(action==='invite'&&method==='POST'){
    const body=await read();const target=typeof body.peerId==='string'?body.peerId:'';
    if(!uuid.test(target)||target===uid)return [400,{error:'invalid_peer'}];
    if(!await rateLimit(db,'ride-group-invite:'+uid,12))return [429,{error:'rate_limited'}];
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
  if(action==='messages'&&method==='GET'){
    const member=await first(db.query('select 1 from riders.ride_group_members where group_id=$1 and user_id=$2',[groupId,uid]));
    if(!member)return [404,{error:'group_not_available'}];
    const rows=await db.query(`select m.id,m.sender_id as "senderId",u.name as "senderName",m.body as text,${time} as "createdAt"
      from riders.ride_group_messages m left join riders.users u on u.id=m.sender_id
      where m.group_id=$1 and exists(select 1 from riders.ride_group_members where group_id=m.group_id and user_id=$2 and m.created_at>=joined_at)
      order by m.created_at desc,m.id desc limit 100`,[groupId,uid]);
    return [200,{messages:rows.reverse()}];
  }
  if(action==='messages'&&method==='POST'){
    const body=await read();
    const text=typeof body.text==='string'?body.text.trim():'';
    if(!text||text.length>4000||text.includes('\u0000'))return [400,{error:'invalid_message'}];
    if(!await rateLimit(db,'ride-group-message:'+uid,30))return [429,{error:'rate_limited'}];
    const row=await first(db.query(`with sent as (
      insert into riders.ride_group_messages(id,group_id,sender_id,body)
      select $1,$2,$3,$4 where exists(select 1 from riders.ride_group_members where group_id=$2 and user_id=$3)
      returning *)
      select m.id,m.sender_id as "senderId",u.name as "senderName",m.body as text,${time} as "createdAt"
      from sent m join riders.users u on u.id=m.sender_id`,[crypto.randomUUID(),groupId,uid,text]));
    return row?[201,{message:row}]:[404,{error:'group_not_available'}];
  }
  return null;
}
