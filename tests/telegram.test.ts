import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {blankTask} from '../src/lib/model';
import {challenge,confirm,digest,pollChallenge} from '../src/telegram/challenges';
import {taskAction,buttons,handleUpdate} from '../src/telegram/bot';
import {chunks,TelegramError} from '../src/telegram/api';
import {deliver} from '../src/telegram/delivery';
test('Telegram linking, account reuse, expiry and owner-checked idempotent actions',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID();
 const tg=String(Math.floor(Math.random()*1e12)+1e12),foreign=String(BigInt(tg)+1n);
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  const c=await challenge(db,owner);
  let confirmId='';
  await handleUpdate(db,{message:{chat:{id:tg,type:'private'},from:{id:tg,first_name:'Test'},text:'/start '+c.start}},async(_method,params)=>{confirmId=(params.reply_markup as any).inline_keyboard[0][0].callback_data.slice(8);return {};});
  await assert.rejects(confirm(db,confirmId,foreign),{status:400});
  assert.equal((await pollChallenge(db,c.browser)).confirmed,false);
  await confirm(db,confirmId,tg);assert.equal((await pollChallenge(db,c.browser)).confirmed,true);
  await assert.rejects(pollChallenge(db,c.browser),{status:410});
  const login=await challenge(db);await db.query('UPDATE telegram_challenges SET telegram_id=$2,chat_id=$2,display_name=$3 WHERE start_hash=$1',[digest(login.start),tg,'Test']);
  const loginId=(await db.query<{id:string}>('SELECT id FROM telegram_challenges WHERE start_hash=$1',[digest(login.start)])).rows[0].id;
  await confirm(db,loginId,tg);assert.ok((await pollChallenge(db,login.browser)).token);
  assert.equal((await db.query<{owner_id:string}>('SELECT owner_id FROM telegram_links WHERE telegram_id=$1',[tg])).rows[0].owner_id,owner);
  const takeover=await challenge(db,other);await db.query('UPDATE telegram_challenges SET telegram_id=$2,chat_id=$2,display_name=$3 WHERE start_hash=$1',[digest(takeover.start),tg,'Test']);
  const takeoverId=(await db.query<{id:string}>('SELECT id FROM telegram_challenges WHERE start_hash=$1',[digest(takeover.start)])).rows[0].id;
  await assert.rejects(confirm(db,takeoverId,tg),{status:409});
  const expired=await challenge(db);await db.query("UPDATE telegram_challenges SET expires_at=now()-interval '1 second' WHERE start_hash=$1",[digest(expired.start)]);await assert.rejects(pollChallenge(db,expired.browser),{status:410});
  const task=await save(db,owner,'tasks',{...blankTask(),title:'Private'});
  const markup=await buttons(db,owner,task.id,task.version),key=markup.inline_keyboard[0][0].callback_data!.slice(5);
  await assert.rejects(taskAction(db,foreign,key),{status:403});
  assert.equal(await taskAction(db,tg,key),'Выполнено');assert.equal(await taskAction(db,tg,key),'Действие уже выполнено');
  const snoozed=await save(db,owner,'tasks',{...blankTask(),title:'Snooze',date:'2026-12-01'}),keyboard=await buttons(db,owner,snoozed.id,snoozed.version),snoozeKey=keyboard.inline_keyboard[1][0].callback_data!.slice(5);
  await taskAction(db,tg,snoozeKey);await taskAction(db,tg,snoozeKey);
  assert.equal((await db.query('SELECT id FROM scheduled_jobs WHERE logical_key=$1',['snooze:'+snoozeKey])).rows.length,1);
  assert.equal((await db.query<{doc:{date:string}}>('SELECT doc FROM tasks WHERE id=$1',[snoozed.id])).rows[0].doc.date,'2026-12-01');
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
test('Telegram message splitting preserves Unicode and limits',()=>{const text='abc😀'.repeat(3000),parts=chunks(text);assert.equal(parts.join(''),text);assert.ok(parts.every(p=>p.length<=3500&&!/[\uD800-\uDBFF]$/.test(p)));});
test('durable delivery, no duplicate on retry, blocked bot and ambiguous response',{skip:!process.env.TEST_DATABASE_URL},async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID();
 try{
  await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[owner,owner+'@test.invalid','unused']);
  await db.query('INSERT INTO telegram_links(owner_id,telegram_id,chat_id,display_name) VALUES($1,$2,$2,$3)',[owner,String(Math.floor(Math.random()*1e12)+2e12),'Test']);
  const task=await save(db,owner,'tasks',{...blankTask(),title:'Delivery'});
  async function job(){const id=randomUUID();await db.query("INSERT INTO scheduled_jobs(id,owner_id,logical_key,source_kind,source_id,source_version,due_at,status) VALUES($1,$2,$5,'tasks',$3,$4,now()-interval '1 second','waiting_telegram')",[id,owner,task.id,task.version,id]);return id;}
  const first=await job();let sends=0;const call=async()=>{sends++;return {message_id:10};};await deliver(db,call);await deliver(db,call);assert.equal(sends,1);
  assert.equal((await db.query<{status:string}>('SELECT status FROM scheduled_jobs WHERE id=$1',[first])).rows[0].status,'sent');
  const uncertain=await job();await deliver(db,async()=>{throw new TelegramError(0);});await deliver(db,call);assert.equal(sends,1);
  assert.equal((await db.query<{status:string}>('SELECT status FROM scheduled_jobs WHERE id=$1',[uncertain])).rows[0].status,'ambiguous');
  await job();await deliver(db,async()=>{throw new TelegramError(403);});assert.equal((await db.query<{status:string}>('SELECT status FROM telegram_links WHERE owner_id=$1',[owner])).rows[0].status,'blocked');
 }finally{await db.query('DELETE FROM users WHERE id=$1',[owner]);await db.close();}
});
