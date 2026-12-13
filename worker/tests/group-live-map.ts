import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {groupLiveMapRequest,convoyPlate} from '../src/groupLiveMap';
import type {Database} from '../src/db';

assert.equal(convoyPlate('61abc123'),'61 ABC 123');
assert.equal(convoyPlate(''),null);
assert.equal(convoyPlate('82 ABC 001'),undefined);
assert.equal(convoyPlate('61 ÇBC 999'),undefined);
const pg=new PGlite();
try {
  for(const file of ['schema.sql','migrations/001_invites.sql','migrations/002_private_groups.sql','migrations/003_group_management.sql','migrations/015_group_live_map.sql']){
    await pg.exec(await readFile(new URL('../'+file,import.meta.url),'utf8'));
  }
  const db:Database={async query(sql,values=[]){return (await pg.query(sql,values)).rows as any[];}};
  const [owner,member,outsider,convoy,other]=Array.from({length:5},()=>crypto.randomUUID());
  await db.query('insert into riders.users(id,name) values($1,$2),($3,$4),($5,$6)',[owner,'Test owner',member,'Test member',outsider,'Test outsider']);
  await db.query('insert into riders.ride_groups(id,owner_id,name) values($1,$2,$3),($4,$5,$6)',
    [convoy,owner,'Test convoy',other,outsider,'Other convoy']);
  await db.query('insert into riders.ride_group_members(group_id,user_id) values($1,$2),($1,$3),($4,$5)',[convoy,owner,member,other,outsider]);
  const hit=async (who:string,method:string,body:Record<string,unknown>={},group=convoy)=>
    (await groupLiveMapRequest(db,who,'/v1/ride-groups/'+group+'/live-map',method,async()=>body))!;
  const count=async()=>Number((await db.query('select count(*) as n from riders.ride_group_live_locations where group_id=$1',[convoy]))[0].n);
  const snapshot=(who=owner)=>hit(who,'GET');
  assert.deepEqual(await snapshot(),[200,{locations:[],share:null}]);
  assert.equal((await snapshot(outsider))[0],404);
  assert.equal((await hit(outsider,'POST',{durationMinutes:15}))[0],404);
  assert.equal((await hit(member,'POST',{durationMinutes:500}))[0],400);
  assert.equal((await hit(member,'POST',{durationMinutes:15,plate:'record user phone'}))[0],400);
  const [start,started]=await hit(member,'POST',{durationMinutes:15,plate:'61abc123'});
  assert.equal(start,201);
  assert.equal(started.share.plate,'61 ABC 123');
  assert.equal(Date.parse(started.share.expiresAt)>Date.now(),true);
  assert.deepEqual(await snapshot(),[200,{locations:[],share:null}]);
  const fix={shareId:started.share.id,latitude:41.25,longitude:39.75,accuracy:12,capturedAt:Date.now()-1500};
  assert.equal((await hit(owner,'PATCH',fix))[0],409,'owner may not impersonate another rider');
  assert.equal((await hit(member,'PATCH',{...fix,latitude:92}))[0],400);
  assert.equal((await hit(member,'PATCH',{...fix,accuracy:10000}))[0],400);
  assert.equal((await hit(member,'PATCH',{...fix,capturedAt:Date.now()+60000}))[0],409);
  assert.equal((await hit(member,'PATCH',{...fix,capturedAt:Date.now()-90000}))[0],409);
  assert.deepEqual(await hit(member,'PATCH',fix),[200,{ok:true}]);
  const [,map]=await snapshot();
  assert.deepEqual(map.locations,[{userId:member,name:'Test member',plate:'61 ABC 123',latitude:41.25,longitude:39.75,accuracy:12,
    capturedAt:new Date(fix.capturedAt).toISOString(),expiresAt:started.share.expiresAt}]);
  assert.equal(map.share,null,'a viewer never receives another person’s share token');
  assert.equal((await hit(member,'PATCH',{...fix,latitude:42,capturedAt:fix.capturedAt-1}))[0],409);
  assert.deepEqual((await hit(outsider,'GET',{},other))[1],{locations:[],share:null},'separate groups cannot see the fix');
  await db.query("update riders.ride_group_live_locations set captured_at=now()-interval '121 seconds' where group_id=$1",[convoy]);
  assert.deepEqual((await snapshot())[1].locations,[]);
  assert.equal((await snapshot(member))[1].share.id,started.share.id,'stale pin hidden but consent visible');
  const [,renewed]=await hit(member,'POST',{durationMinutes:60});
  assert.notEqual(renewed.share.id,started.share.id);
  assert.equal(renewed.share.plate,null);
  assert.equal((await hit(member,'PATCH',{...fix,capturedAt:Date.now()}))[0],409,'old generation cannot write to restart');
  assert.equal((await hit(member,'PATCH',{...fix,shareId:renewed.share.id,capturedAt:Date.now()}))[0],200);
  assert.equal(await count(),1,'latest row only');
  assert.equal((await hit(owner,'DELETE'))[0],200);
  assert.equal(await count(),1,'deleting only own share');
  assert.equal((await hit(member,'DELETE'))[0],200);
  assert.equal(await count(),0);
  assert.equal((await hit(member,'POST',{durationMinutes:480}))[0],201);
  await db.query("update riders.ride_group_live_locations set started_at=now()-interval '30 minutes',expires_at=now()-interval '1 second' where group_id=$1",[convoy]);
  assert.deepEqual(await snapshot(member),[200,{locations:[],share:null}]);
  await db.query('delete from riders.ride_group_live_locations where expires_at<=now()');
  assert.equal(await count(),0);
  assert.equal((await hit(member,'POST',{durationMinutes:15}))[0],201);
  await db.query('delete from riders.ride_group_members where group_id=$1 and user_id=$2',[convoy,member]);
  assert.equal(await count(),0,'removal cascades to location');
  assert.equal((await snapshot(member))[0],404);
  await db.query('insert into riders.ride_group_members(group_id,user_id) values($1,$2)',[convoy,member]);
  assert.deepEqual(await snapshot(member),[200,{locations:[],share:null}],'membership restart requires opt-in again');
  assert.equal((await hit(owner,'POST',{durationMinutes:15}))[0],201);
  await db.query('update riders.ride_groups set archived_at=now() where id=$1',[convoy]);
  assert.equal(await count(),0,'archive immediately wipes locations');
  assert.equal((await snapshot())[0],404);
  assert.equal((await hit(owner,'POST',{durationMinutes:15}))[0],404);
  await db.query('update riders.ride_groups set archived_at=null where id=$1',[convoy]);
  assert.deepEqual(await snapshot(),[200,{locations:[],share:null}],'restored archive does not restore sharing');
  assert.equal((await hit(owner,'POST',{durationMinutes:15}))[0],201);
  await db.query('delete from riders.ride_groups where id=$1',[convoy]);
  assert.equal(await count(),0,'group deletion cascades to locations');
  console.log('PASS: convoy map privacy, opt-in, validation, latest-only updates, freshness, expiry, and revocation');
}finally{await pg.close();}
