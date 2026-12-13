import type {Database} from './db';
import {first} from './db';
export async function issuePairCode(db:Database,userId:string,sourceHash:string,codeHash:string) {
 return first(db.query(
  "insert into riders.device_pairing(user_id, source_hash, code_hash, expires_at) "+
  "select user_id, token_hash, $3, least(expires_at,now()+interval '5 minutes') from riders.sessions where token_hash=$2 and user_id=$1 and expires_at>now() "+
  "on conflict(user_id) do update set source_hash=excluded.source_hash,code_hash=excluded.code_hash,expires_at=excluded.expires_at returning expires_at as \"expiresAt\"",
  [userId,sourceHash,codeHash]));
}
export async function redeemPairCode(db:Database,codeHash:string,newTokenHash:string) {
 return first(db.query(
  "with consumed as (delete from riders.device_pairing p using riders.sessions s,riders.users u "+
  "where p.code_hash=$1 and p.expires_at>now() and p.source_hash=s.token_hash and p.user_id=s.user_id "+
  "and s.expires_at>now() and u.id=p.user_id and (u.purge_after is null or u.purge_after>now()) returning p.user_id), "+
  "created as (insert into riders.sessions(token_hash,user_id) select $2,user_id from consumed returning user_id) "+
  "select u.id,u.name from created c join riders.users u on u.id=c.user_id",
  [codeHash,newTokenHash]));
}
