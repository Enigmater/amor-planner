import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {scheduleOwner,summaryContent} from '../src/server/scheduler';
import {shiftDate,toInstant} from '../src/server/time';
import {blankTask,blankSummary} from '../src/lib/model';
test('calendar anchor, leap year, timezone, gap and fold',()=>{
 assert.equal(shiftDate('2028-01-31',1,'month'),'2028-02-29');
 assert.equal(shiftDate('2028-01-31',2,'month'),'2028-03-31');
 assert.equal(shiftDate('2028-02-29',1,'year'),'2029-02-28');
 assert.equal(toInstant('2026-11-26','09:00','Asia/Barnaul').toISOString(),'2026-11-26T02:00:00.000Z');
 assert.equal(toInstant('2026-03-08','02:30','America/New_York').toISOString(),'2026-03-08T07:00:00.000Z');
 assert.equal(toInstant('2026-11-01','01:30','America/New_York').toISOString(),'2026-11-01T05:30:00.000Z');
});
test('recurrences, durable queue, actual summary, cancellation and owner isolation',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL);const owner=randomUUID(),other=randomUUID();
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  const recurring={...blankTask(),title:'Monthly',date:'2028-01-31',time:'09:00'};recurring.settings.repeat='month';recurring.settings.offsets=['month','at'];
  const first=await save(db,owner,'tasks',recurring);
  await scheduleOwner(db,owner,new Date('2028-01-01T00:00:00Z'),'2028-03-31');
  await scheduleOwner(db,owner,new Date('2028-01-01T00:00:00Z'),'2028-03-31');
  const dates=(await db.query<{doc:{date:string;done:boolean}}>('SELECT doc FROM tasks WHERE owner_id=$1 ORDER BY doc->>\'date\'',[owner])).rows;
  assert.deepEqual(dates.map(r=>r.doc.date),['2028-01-31','2028-02-29','2028-03-31']);
  assert.ok(dates.every(r=>!r.doc.done));
  assert.equal((await db.query('SELECT id FROM tasks WHERE owner_id=$1',[other])).rows.length,0);
  const jobCount=(await db.query('SELECT id FROM scheduled_jobs WHERE owner_id=$1',[owner])).rows.length;
  await scheduleOwner(db,owner,new Date('2028-01-01T00:00:00Z'),'2028-03-31');
  assert.equal((await db.query('SELECT id FROM scheduled_jobs WHERE owner_id=$1',[owner])).rows.length,jobCount);
  // The original due moment is preplanned, then processed without Telegram.
  await scheduleOwner(db,owner,new Date('2028-01-31T02:00:00Z'),'2028-03-31');
  assert.ok((await db.query("SELECT id FROM scheduled_jobs WHERE owner_id=$1 AND status='waiting_telegram'",[owner])).rows.length);
  await save(db,owner,'tasks',{...recurring,done:true},first.id,first.version);
  assert.equal((await db.query("SELECT id FROM scheduled_jobs WHERE source_id=$1 AND status IN ('pending','waiting_telegram')",[first.id])).rows.length,0);
  const relative={...blankTask(),title:'After completion',date:'2020-01-01'};relative.settings.repeat='day';relative.settings.mode='completion';
  const relativeRow=await save(db,owner,'tasks',relative);
  await save(db,owner,'tasks',{...relative,done:true},relativeRow.id,relativeRow.version);
  assert.equal((await db.query("SELECT id FROM tasks WHERE owner_id=$1 AND doc->>'title'='After completion'",[owner])).rows.length,2);
  await save(db,owner,'tasks',{...relative,done:false},relativeRow.id,relativeRow.version+1);
  await save(db,owner,'tasks',{...relative,done:true},relativeRow.id,relativeRow.version+2);
  assert.equal((await db.query("SELECT id FROM tasks WHERE owner_id=$1 AND doc->>'title'='After completion'",[owner])).rows.length,2);
  const list=await save(db,owner,'checklists',{title:'Purchases',reminder:''});
  await save(db,owner,'items',{title:'Open item',done:false,checklistId:list.id});await save(db,owner,'items',{title:'Done item',done:true,checklistId:list.id});
  const summary={...blankSummary(),source:'checklist' as const,checklistId:list.id,schedule:'daily' as const,time:'09:00'};
  const s=await save(db,owner,'summaries',summary);
  await scheduleOwner(db,owner,new Date('2028-02-01T01:00:00Z'),'2028-03-31');
  await scheduleOwner(db,owner,new Date('2028-02-01T02:00:00Z'),'2028-03-31');
  const jobs=await db.query<{payload:{text:string}}>("SELECT payload FROM scheduled_jobs WHERE source_id=$1 AND status='waiting_telegram'",[s.id]);
  assert.match(jobs.rows[0].payload.text,/Open item/);assert.doesNotMatch(jobs.rows[0].payload.text,/Done item/);
  assert.equal((await summaryContent(db,other,summary,'2028-02-01')).invalid,true);
  await save(db,owner,'summaries',{...summary,enabled:false},s.id,s.version);
  assert.equal((await db.query("SELECT id FROM scheduled_jobs WHERE source_id=$1 AND status IN ('pending','waiting_telegram')",[s.id])).rows.length,0);
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
