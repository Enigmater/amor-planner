import {orderedItems} from '../server/item-order';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {deflateSync} from 'node:zlib';
import type {Database,Queryable} from '../server/db';
import type {Docs} from '../lib/model';
import {HttpError} from '../server/errors';
import {localDateTime,addDays} from '../server/time';
import {buttons,taskAction} from './bot';
import {TelegramError,type TelegramCall} from './api';
export type Widget={id:string;owner_id:string;chat_id:string;message_id:string|null;kind:string;source_id:string|null;page:number};
type State={h:string;r:{t:string;m?:string;c:boolean;b:[string,string,boolean?][]}[];note?:string;prev?:boolean;next?:boolean};
export async function widgetHTML(){const html=await readFile(resolve(process.cwd(),'src/telegram/widget.html'),'utf8');if(Buffer.byteLength(html)>32768||deflateSync(html,{level:9}).length>4096)throw new Error('Widget exceeds Telegram limits');return html;}
export function packState(state:State){
 while(Buffer.byteLength(JSON.stringify(state))>1024){
  const row=[...state.r].sort((a,b)=>b.t.length-a.t.length)[0];
  if(row&&row.t.length>12){row.t=Array.from(row.t).slice(0,Math.max(10,Array.from(row.t).length-8)).join('')+'…';continue;}
  if(Array.from(state.h).length>12){state.h=Array.from(state.h).slice(0,Math.max(10,Array.from(state.h).length-8)).join('')+'…';continue;}
  throw new Error('Widget state exceeds Telegram limits');
 }
 return JSON.stringify(state);
}
export async function widgetState(db:Queryable,w:Widget):Promise<State>{
 const state:State={h:'Amor',r:[]};
 if(w.kind==='checklist'){
  const list=(await db.query<{doc:Docs['checklists']}>('SELECT doc FROM checklists WHERE owner_id=$1 AND id=$2',[w.owner_id,w.source_id])).rows[0];
  if(!list)return {...state,note:'Чек-лист удалён'};
  state.h=list.doc.title;
  const all=await orderedItems(db,w.owner_id,w.source_id!);
  const offset=Math.min(w.page,Math.max(0,Math.ceil(all.length/3)-1))*3;
  state.prev=offset>0;state.next=offset+3<all.length;state.note=`${all.filter(i=>i.doc.done).length} из ${all.length} выполнено`;
  for(const row of all.slice(offset,offset+3)){
   const token=randomBytes(12).toString('base64url');
   await db.query('INSERT INTO telegram_widget_actions(id,widget_id,owner_id,item_id,version,done) VALUES($1,$2,$3,$4,$5,$6)',[token,w.id,w.owner_id,row.id,row.version,!row.doc.done]);
   state.r.push({t:row.doc.title,c:row.doc.done,b:[[row.doc.done?'Вернуть':'Отметить','item:'+token,true]]});
  }
 }else{
  const zone=(await db.query<{timezone:string}>('SELECT timezone FROM users WHERE id=$1',[w.owner_id])).rows[0].timezone;
  const today=localDateTime(new Date(),zone).slice(0,10);
  let all=(await db.query<{id:string;doc:Docs['tasks'];version:number}>('SELECT id,doc,version FROM tasks WHERE owner_id=$1 ORDER BY created_at,id',[w.owner_id])).rows;
  if(w.kind==='task')all=all.filter(t=>t.id===w.source_id);
  else all=all.filter(t=>t.doc.date>=today&&t.doc.date<=(w.kind==='today'?today:addDays(today,6))).sort((a,b)=>(a.doc.date+a.doc.time).localeCompare(b.doc.date+b.doc.time));
  state.h=w.kind==='task'?'Запись Amor':w.kind==='today'?'Сегодня':'Ближайшие 7 дней';
  const offset=Math.min(w.page,Math.max(0,Math.ceil(all.length/3)-1))*3;state.prev=offset>0;state.next=offset+3<all.length;
  if(!all.length)state.note=w.kind==='task'?'Запись удалена':'На этот период дел нет';
  for(const row of all.slice(offset,offset+3)){
   let actions:[string,string,boolean?][]=[];
   if(!row.doc.done){const keyboard=await buttons(db,w.owner_id,row.id,row.version);actions=keyboard.inline_keyboard.slice(0,w.kind==='task'?2:1).flat().filter(b=>b.callback_data).map(b=>[b.text,b.callback_data!,b.text==='Выполнено']);}
   state.r.push({t:row.doc.title,m:[row.doc.date,row.doc.time].filter(Boolean).join(' · '),c:row.doc.done,b:actions});
  }
 }
 return state;
}
export async function prepareWidget(db:Queryable,owner:string,chat:string,kind:string,source?:string){
 const w:Widget={id:randomUUID(),owner_id:owner,chat_id:chat,message_id:null,kind,source_id:source||null,page:0};
 await db.query('INSERT INTO telegram_widgets(id,owner_id,chat_id,kind,source_id) VALUES($1,$2,$3,$4,$5)',[w.id,owner,chat,kind,source||null]);
 return {widget:w,html:await widgetHTML(),chat_data:packState(await widgetState(db,w))};
}
export async function sendWidget(db:Database,call:TelegramCall,owner:string,chat:string,kind:string,source?:string,caption='Amor'){
 const prepared=await prepareWidget(db,owner,chat,kind,source);
 const result=await call('sendWidget',{chat_id:chat,html:prepared.html,chat_data:prepared.chat_data,caption:caption.slice(0,1024),allow_queries:true});
 await db.query('UPDATE telegram_widgets SET message_id=$2 WHERE id=$1',[prepared.widget.id,result.message_id]);return result;
}
export async function widgetQuery(db:Database,q:any,call:TelegramCall){
 let widget:Widget|undefined,message='Обновлено';
 try{
  if(q.chat?.type!=='private'||String(q.chat.id)!==String(q.from?.id)||q.type?.type!=='data')throw new HttpError(403,'Доступно только владельцу в личном чате');
  widget=(await db.query<Widget>("SELECT w.* FROM telegram_widgets w JOIN telegram_links l ON l.owner_id=w.owner_id AND l.telegram_id=$1 AND l.status='active' WHERE w.chat_id=$1 AND w.message_id=$2",[String(q.from.id),q.message_id])).rows[0];
  if(!widget)throw new HttpError(404,'Виджет недоступен');
  if(typeof q.data!=='string'||Buffer.byteLength(q.data)>64)throw new HttpError(400,'Некорректное действие');
  if(q.data.startsWith('task:')){
   const action=(await db.query<{task_id:string}>('SELECT task_id FROM telegram_actions WHERE id=$1 AND owner_id=$2',[q.data.slice(5),widget.owner_id])).rows[0];
   if(!action||widget.kind==='checklist'||widget.kind==='task'&&action.task_id!==widget.source_id)throw new HttpError(403,'Действие недоступно');
   message=await taskAction(db,String(q.from.id),q.data.slice(5));
  }else if(q.data.startsWith('item:')){
   message=await db.transaction(async tx=>{
    await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[widget!.owner_id]);
    const action=(await tx.query<{item_id:string;version:number;done:boolean;used:boolean}>('SELECT * FROM telegram_widget_actions WHERE id=$1 AND widget_id=$2 AND owner_id=$3 FOR UPDATE',[q.data.slice(5),widget!.id,widget!.owner_id])).rows[0];
    if(!action)throw new HttpError(403,'Действие недоступно');if(action.used)return 'Уже сохранено';
    const row=(await tx.query<{doc:Docs['items'];version:number}>('SELECT doc,version FROM items WHERE id=$1 AND owner_id=$2 FOR UPDATE',[action.item_id,widget!.owner_id])).rows[0];
    if(!row||row.doc.checklistId!==widget!.source_id||row.version!==action.version)throw new HttpError(409,'Пункт изменён. Данные обновлены');
    await tx.query('UPDATE items SET doc=$3,version=version+1 WHERE id=$1 AND owner_id=$2',[action.item_id,widget!.owner_id,JSON.stringify({...row.doc,done:action.done})]);
    await tx.query('UPDATE telegram_widget_actions SET used=true WHERE id=$1',[q.data.slice(5)]);return 'Сохранено';
   });
  }else if(q.data==='next'||q.data==='prev'){
   widget.page=Math.max(0,widget.page+(q.data==='next'?1:-1));await db.query('UPDATE telegram_widgets SET page=$2 WHERE id=$1',[widget.id,widget.page]);
  }else if(q.data!=='refresh')throw new HttpError(400,'Неизвестное действие');
 }catch(error){message=error instanceof HttpError?error.message:'Не удалось выполнить действие';}
 await call('answerWidgetQuery',{widget_query_id:q.id,data:JSON.stringify({message})});
 if(widget){try{await call('editMessageWidgetData',{chat_id:widget.chat_id,message_id:widget.message_id,chat_data:packState(await widgetState(db,widget))});}catch(error){if(!(error instanceof TelegramError&&error.code===400))throw error;}}
}
