import { first,type Database } from './db';

export async function canContact(db:Database,user:string,peer:string){
  return (await first(db.query('select riders.can_contact($1,$2) as allowed',[user,peer])))?.allowed===true;
}
export async function useContactLink(db:Database,uid:string,digest:string){
  return first(db.query(`with taken as (
    delete from riders.contact_links l using riders.users a,riders.users b
    where l.digest=$2 and l.expires_at>now() and l.owner_id<>$1
      and a.id=$1 and b.id=l.owner_id and a.smoke_group is not distinct from b.smoke_group
      and (b.purge_after is null or b.purge_after>now())
    returning b.id,b.name
  ), saved as (
    insert into riders.contact_pairs(low_id,high_id)
    select least(id,$1::uuid),greatest(id,$1::uuid) from taken
    on conflict do nothing
  ) select id,name from taken`,[uid,digest]));
}
