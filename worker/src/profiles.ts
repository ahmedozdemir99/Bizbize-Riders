import type {Database,Row} from './db';

export const profileAvatarLimit=16384;
const base64=/^[A-Za-z0-9+/]+={0,2}$/;
export function profileInput(data:Row) {
 if(Object.keys(data).some(key=>key!=='status'&&key!=='avatar')||typeof data.status!=='string')return null;
 const status=data.status.normalize('NFC').trim();
 if(status.length>100||/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(status))return null;
 const avatar=data.avatar;
 if(avatar!==undefined&&avatar!==null){
   if(typeof avatar!=='string'||avatar.length>profileAvatarLimit||avatar.length%4!==0||!base64.test(avatar))return null;
   try{
     const raw=atob(avatar);
     if(raw.length<16||!raw.startsWith('\xff\xd8\xff')||!raw.endsWith('\xff\xd9'))return null;
   }catch{return null;}
 }
 return {status,avatar:avatar as string|null|undefined};
}
export async function readProfile(db:Database,userId:string,targetId:string){
 const [profile]=await db.query(`select target.id,target.name,coalesce(p.status,'') as status,p.avatar
   from riders.users viewer join riders.users target on target.smoke_group is not distinct from viewer.smoke_group
   left join riders.rider_profiles p on p.user_id=target.id
   where viewer.id=$1 and target.id=$2 and (target.purge_after is null or target.purge_after>now())`,[userId,targetId]);
 return profile;
}
export async function writeProfile(db:Database,userId:string,value:NonNullable<ReturnType<typeof profileInput>>){
 await db.query(`insert into riders.rider_profiles(user_id,status,avatar) values ($1,$2,$3)
   on conflict(user_id) do update set status=excluded.status,
   avatar=case when $4 then excluded.avatar else riders.rider_profiles.avatar end`,[userId,value.status,value.avatar??null,value.avatar!==undefined]);
 return readProfile(db,userId,userId);
}
