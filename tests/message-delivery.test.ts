import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {blankSummary,blankTask} from '../src/lib/model';
import {deliver} from '../src/telegram/delivery';
test('checklist and summary deliveries include current owned items and explicit headings',{skip:!process.env.TEST_DATABASE_URL},async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID();
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  await db.query('INSERT INTO telegram_links(owner_id,telegram_id,chat_id,display_name) VALUES($1,$2,$2,$3)',[owner,String(Math.floor(Math.random()*1e12)+5e12),'Test']);
  const list=await save(db,owner,'checklists',{title:'Покупки',reminder:''});
  await save(db,owner,'items',{title:'Кофе',done:false,checklistId:list.id});await save(db,owner,'items',{title:'Молоко',done:true,checklistId:list.id});
  const foreign=await save(db,other,'checklists',{title:'Чужой',reminder:''});await save(db,other,'items',{title:'Секрет',done:false,checklistId:foreign.id});
  async function job(kind:string,id:string,version:number){const key=randomUUID();await db.query("INSERT INTO scheduled_jobs(id,owner_id,logical_key,source_kind,source_id,source_version,due_at,status) VALUES($1,$2,$3,$4,$5,$6,now()-interval '1 second','waiting_telegram')",[key,owner,'message-test:'+key,kind,id,version]);}
  const texts:string[]=[];const call=async(_method:string,p:Record<string,unknown>)=>{texts.push(String(p.text));return {message_id:texts.length};};
  await job('checklists',list.id,list.version);await deliver(db,call);
  assert.match(texts[0],/^🔔 Напоминание по чек-листу «Покупки»/);assert.match(texts[0],/⏳ Кофе/);assert.match(texts[0],/✅ Молоко/);assert.doesNotMatch(texts[0],/Секрет/);
  const summary=await save(db,owner,'summaries',{...blankSummary(),title:'Незавершённый чек-лист',source:'checklist',checklistId:list.id,schedule:'daily',time:'10:00',intro:'Вы планировали сделать'});
  await job('summaries',summary.id,summary.version);await deliver(db,call);
  assert.match(texts[1],/^📋 Сводка «Незавершённый чек-лист» \(Ежедневно в 10:00\)/);assert.match(texts[1],/• Кофе/);assert.doesNotMatch(texts[1],/Молоко|Секрет/);
  assert.ok(texts.every(t=>!t.includes('──')));
  const task=await save(db,owner,'tasks',{...blankTask(),title:'🛒 Купить <чай>'});await job('tasks',task.id,task.version);
  let sent:Record<string,any>={};await deliver(db,async(_method,p)=>{sent=p;return {message_id:3};});
  const entity=sent.entities[0];assert.equal(sent.text.slice(entity.offset,entity.offset+entity.length),'🛒 Купить <чай>');assert.match(entity.url,new RegExp(task.id));assert.equal(sent.link_preview_options.is_disabled,true);assert.ok(sent.reply_markup.inline_keyboard.flat().every((b:any)=>!b.url));
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
