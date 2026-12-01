import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {blankTask} from '../src/lib/model';
import {prepareWidget,sendWidget,widgetQuery,widgetState,packState,widgetHTML,type Widget} from '../src/telegram/widgets';
test('widget HTML fits Telegram limits and state fits UTF-8 limits',async()=>{
 const html=await widgetHTML();assert.ok(Buffer.byteLength(html)<=32768);assert.ok(deflateSync(html,{level:9}).length<=4096);
 const packed=packState({h:'Покупки'.repeat(20),r:[1,2,3].map(()=>({t:'😀'.repeat(100),c:false,b:[['Отметить','item:'+'x'.repeat(16),true]]}))});assert.ok(Buffer.byteLength(packed)<=1024);assert.doesNotMatch(packed,/[\uD800-\uDBFF]"/);
});
test('widget task and checklist actions validate sender and message and remain idempotent',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),tg=String(Math.floor(Math.random()*1e12)+4e12);
 try{
  await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[owner,owner+'@test.invalid','unused']);
  await db.query('INSERT INTO telegram_links(owner_id,telegram_id,chat_id,display_name) VALUES($1,$2,$2,$3)',[owner,tg,'Test']);
  const list=await save(db,owner,'checklists',{title:'Покупки',reminder:''});const item=await save(db,owner,'items',{title:'<script>Покупка</script>',done:false,checklistId:list.id});
  const sent:any[]=[];const call=async(method:string,params:Record<string,unknown>)=>{sent.push({method,params});return {message_id:100};};
  await sendWidget(db,call,owner,tg,'checklist',list.id,'Покупки');assert.equal(sent[0].method,'sendWidget');assert.equal(sent[0].params.allow_queries,true);
  const initial=JSON.parse(sent[0].params.chat_data);assert.equal(initial.r[0].t,'<script>Покупка</script>');assert.ok(!sent[0].params.html.includes('<script>Покупка</script>'));
  const query={id:'query1',from:{id:tg},chat:{id:tg,type:'private'},message_id:100,type:{type:'data'},data:initial.r[0].b[0][1]};
  await widgetQuery(db,{...query,from:{id:String(BigInt(tg)+1n)}},call);
  assert.equal((await db.query<{doc:{done:boolean}}>('SELECT doc FROM items WHERE id=$1',[item.id])).rows[0].doc.done,false);
  await widgetQuery(db,query,call);await widgetQuery(db,{...query,id:'duplicate'},call);
  const changed=(await db.query<{doc:{done:boolean};version:number}>('SELECT doc,version FROM items WHERE id=$1',[item.id])).rows[0];assert.equal(changed.doc.done,true);assert.equal(changed.version,2);
  assert.equal(sent.at(-2).method,'answerWidgetQuery');assert.equal(sent.at(-1).method,'editMessageWidgetData');
  const task=await save(db,owner,'tasks',{...blankTask(),title:'Задача'}),prepared=await prepareWidget(db,owner,tg,'task',task.id);await db.query('UPDATE telegram_widgets SET message_id=101 WHERE id=$1',[prepared.widget.id]);
  const state=JSON.parse(prepared.chat_data);await widgetQuery(db,{...query,id:'done',message_id:101,data:state.r[0].b[0][1]},call);
  assert.equal((await db.query<{doc:{done:boolean}}>('SELECT doc FROM tasks WHERE id=$1',[task.id])).rows[0].doc.done,true);
  assert.equal((await widgetState(db,prepared.widget)).r[0].c,true);
  await db.query('DELETE FROM checklists WHERE id=$1',[list.id]);const w=(await db.query<Widget>('SELECT * FROM telegram_widgets WHERE message_id=100 AND owner_id=$1',[owner])).rows[0];assert.match((await widgetState(db,w)).note!,/удалён/);
 }finally{await db.query('DELETE FROM users WHERE id=$1',[owner]);await db.close();}
});
