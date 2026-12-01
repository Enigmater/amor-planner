import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {blankTask} from '../src/lib/model';
import {buttons,handleUpdate} from '../src/telegram/bot';
import {applyTaskAction} from '../src/telegram/actions';
import {TelegramError} from '../src/telegram/api';

test('callbacks edit the message, link its title, remove buttons and replay safely after edit failure',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID(),tg=String(Math.floor(Math.random()*1e12)+6e12),foreign=String(BigInt(tg)+1n);
 const calls:{method:string;params:Record<string,any>}[]=[],call=async(method:string,params:Record<string,any>)=>{calls.push({method,params});return {};};
 try{
  for(const [id,telegram] of [[owner,tg],[other,foreign]]){await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);await db.query('INSERT INTO telegram_links(owner_id,telegram_id,chat_id,display_name) VALUES($1,$2,$2,$3)',[id,telegram,'Test']);}
  const task=await save(db,owner,'tasks',{...blankTask(),title:'🛒 Чай <кофе> & «молоко»',date:'2026-12-10'}),markup=await buttons(db,owner,task.id,task.version);
  assert.equal(markup.inline_keyboard.length,2);assert.ok(markup.inline_keyboard.flat().every(b=>!b.url));
  const callback=(data:string,keyboard=markup)=>({callback_query:{id:'query-test',from:{id:tg},data,message:{message_id:77,chat:{id:tg,type:'private'},text:'Старое сообщение\n────────────',reply_markup:keyboard}}});
  const snooze=markup.inline_keyboard[1][1].callback_data!;
  await assert.rejects(handleUpdate(db,callback(snooze),async(method,p)=>{if(method==='editMessageText')throw new TelegramError(0);return call(method,p);}),TelegramError);
  await handleUpdate(db,callback(snooze),call);
  const edit=calls.find(c=>c.method==='editMessageText')!.params;
  assert.equal(edit.message_id,77);assert.equal(edit.chat_id,tg);assert.deepEqual(edit.reply_markup,{inline_keyboard:[]});assert.match(edit.text,/⏳ Отложено на час\. Напомним/);assert.doesNotMatch(edit.text,/──/);
  assert.equal(edit.text.slice(edit.entities[0].offset,edit.entities[0].offset+edit.entities[0].length),'🛒 Чай <кофе> & «молоко»');assert.match(edit.entities[0].url,new RegExp(task.id));
  assert.equal(calls.at(-1)!.params.show_alert,false);
  await handleUpdate(db,callback(markup.inline_keyboard[0][0].callback_data!),call);
  assert.equal((await db.query<{count:number}>('SELECT count(*)::int AS count FROM scheduled_jobs WHERE logical_key=$1',['snooze:'+snooze.slice(5)])).rows[0].count,1);
  assert.equal((await db.query<{doc:{done:boolean}}>('SELECT doc FROM tasks WHERE id=$1',[task.id])).rows[0].doc.done,false);
  const doneTask=await save(db,owner,'tasks',{...blankTask(),title:'Завершить',date:'2026-12-11'}),doneButtons=await buttons(db,owner,doneTask.id,doneTask.version);calls.length=0;
  await handleUpdate(db,callback(doneButtons.inline_keyboard[0][0].callback_data!,doneButtons),call);
  assert.match(calls[0].params.text,/✅ Выполнено ·/);assert.deepEqual(calls[0].params.reply_markup.inline_keyboard,[]);
  const done=(await db.query<{doc:{done:boolean};version:number}>('SELECT doc,version FROM tasks WHERE id=$1',[doneTask.id])).rows[0];assert.equal(done.doc.done,true);
  await handleUpdate(db,callback(doneButtons.inline_keyboard[0][0].callback_data!,doneButtons),async(method,p)=>{if(method==='editMessageText')throw new TelegramError(400,0,'Bad Request: message is not modified');return call(method,p);});
  assert.equal((await db.query<{version:number}>('SELECT version FROM tasks WHERE id=$1',[doneTask.id])).rows[0].version,done.version);
  const stale=await save(db,owner,'tasks',{...blankTask(),title:'Старая кнопка'}),oldButtons=await buttons(db,owner,stale.id,stale.version);await save(db,owner,'tasks',{...blankTask(),title:'Изменено'},stale.id,stale.version);calls.length=0;
  await handleUpdate(db,callback(oldButtons.inline_keyboard[0][0].callback_data!,oldButtons),call);assert.ok(calls.every(c=>c.method!=='editMessageText'));assert.equal(calls.at(-1)!.params.show_alert,true);
  calls.length=0;const foreignUpdate=callback(snooze);foreignUpdate.callback_query.from.id=foreign;foreignUpdate.callback_query.message.chat.id=foreign;await handleUpdate(db,foreignUpdate,call);assert.ok(calls.every(c=>c.method!=='editMessageText'));
  const legacy=await save(db,owner,'tasks',{...blankTask(),title:'Ранее отправленное сообщение'}),legacyButtons=await buttons(db,owner,legacy.id,legacy.version);
  await db.query('UPDATE telegram_actions SET group_id=NULL WHERE task_id=$1',[legacy.id]);
  await handleUpdate(db,callback(legacyButtons.inline_keyboard[1][0].callback_data!,legacyButtons),call);
  await handleUpdate(db,callback(legacyButtons.inline_keyboard[1][1].callback_data!,legacyButtons),call);
  assert.equal((await db.query<{count:number}>("SELECT count(*)::int AS count FROM scheduled_jobs WHERE source_id=$1 AND logical_key LIKE 'snooze:%'",[legacy.id])).rows[0].count,1);
  const previouslyUsed=await buttons(db,owner,legacy.id,legacy.version),previousKey=previouslyUsed.inline_keyboard[1][0].callback_data!;
  await db.query('UPDATE telegram_actions SET used=true,result=NULL,group_id=NULL WHERE id=$1',[previousKey.slice(5)]);calls.length=0;
  await handleUpdate(db,callback(previousKey,previouslyUsed),call);assert.match(calls[0].params.text,/Действие уже выполнено/);assert.deepEqual(calls[0].params.reply_markup.inline_keyboard,[]);
  for(const [action,label] of [['15','на 15 минут'],['tomorrow','до завтра']]){
   const t=await save(db,owner,'tasks',{...blankTask(),title:label,date:'2026-12-10'}),b=await buttons(db,owner,t.id,t.version),token=b.inline_keyboard.flat().find(x=>x.text===(action==='15'?'Через 15 минут':'Завтра'))!.callback_data!.slice(5);
   const result=await applyTaskAction(db,tg,token,new Date('2026-11-30T08:00:00Z'));assert.ok(result.status.includes(label));assert.ok(result.status.includes(action==='15'?'30.11.2026, 15:15':'01.12.2026, 15:00'));
  }
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
