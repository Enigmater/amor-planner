import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {scheduleOwner} from '../src/server/scheduler';
import {blankTask} from '../src/lib/model';
import {buttons,taskAction} from '../src/telegram/bot';
test('snooze suppresses alerts until chosen time and preserves later alerts',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),tg=String(Math.floor(Math.random()*1e12)+3e12);
 try{
  await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[owner,owner+'@test.invalid','unused']);
  await db.query('INSERT INTO telegram_links(owner_id,telegram_id,chat_id,display_name) VALUES($1,$2,$2,$3)',[owner,tg,'Test']);
  const doc=blankTask();doc.title='Snooze test';doc.date='2027-01-01';doc.settings.offsets=['at'];doc.settings.after=true;doc.settings.afterEvery='hour';
  const task=await save(db,owner,'tasks',doc);
  await scheduleOwner(db,owner,new Date('2027-01-01T01:55:00Z'));
  const later=randomUUID();
  await db.query("INSERT INTO scheduled_jobs(id,owner_id,logical_key,source_kind,source_id,source_version,due_at) VALUES($1,$2,$3,'tasks',$4,$5,'2027-01-02T08:00:00Z')",[later,owner,'extra:'+later,task.id,task.version]);
  const keyboard=await buttons(db,owner,task.id,task.version),key=keyboard.inline_keyboard[1][2].callback_data!.slice(5);
  await taskAction(db,tg,key,new Date('2027-01-01T02:00:00Z'));
  await scheduleOwner(db,owner,new Date('2027-01-01T02:30:00Z'));
  const premature=await db.query("SELECT id FROM scheduled_jobs WHERE owner_id=$1 AND status IN ('pending','waiting_telegram') AND due_at<'2027-01-02T02:00:00Z'",[owner]);
  assert.equal(premature.rows.length,0);
  assert.equal((await db.query<{status:string}>('SELECT status FROM scheduled_jobs WHERE id=$1',[later])).rows[0].status,'pending');
 }finally{await db.query('DELETE FROM users WHERE id=$1',[owner]);await db.close();}
});
