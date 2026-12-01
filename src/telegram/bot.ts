import {orderedItems} from '../server/item-order';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import type {Database,Queryable} from '../server/db';
import type {Docs} from '../lib/model';
import {blankTask} from '../lib/model';
import {HttpError} from '../server/errors';
import {applyTaskAction} from './actions';
import {editActionMessage} from './feedback';
import {save} from '../server/records';
import {localDateTime,addDays} from '../server/time';
import {confirm,digest} from './challenges';
import {chunks,TelegramError,type TelegramCall} from './api';
import {widgetQuery,sendWidget} from './widgets';
export {taskAction} from './actions';
export async function buttons(db:Queryable,owner:string,task:string,version:number):Promise<{inline_keyboard:{text:string;callback_data?:string;url?:string}[][]}>{
 const row=[],group=randomUUID();
 for(const [action,text] of [['done','Выполнено'],['15','Через 15 минут'],['60','Через час'],['tomorrow','Завтра']]){
  const id=randomBytes(12).toString('base64url');
  await db.query("INSERT INTO telegram_actions(id,owner_id,task_id,version,action,expires_at,group_id) VALUES($1,$2,$3,$4,$5,now()+interval '30 days',$6)",[id,owner,task,version,action,group]);
  row.push({text,callback_data:'task:'+id});
 }
 return {inline_keyboard:[row.slice(0,1),row.slice(1)]};
}
export async function handleUpdate(db:Database,update:any,call:TelegramCall){
 if(update.widget_query){await widgetQuery(db,update.widget_query,call);return;}
 const callback=update.callback_query;
 if(callback){
  let text='Неизвестное действие',alert=true;
  try{
   if(callback.message?.chat?.type!=='private'||String(callback.message.chat.id)!==String(callback.from.id))throw new HttpError(403,'Откройте личный чат с ботом');
   if(typeof callback.data!=='string')throw new HttpError(400,'Кнопка недоступна');
   if(callback.data.startsWith('confirm:')){await confirm(db,callback.data.slice(8),String(callback.from.id));text='Подтверждено. Вернитесь в браузер';}
   else if(callback.data.startsWith('task:')){
    const siblings=(callback.message.reply_markup?.inline_keyboard||[]).flat().map((b:{callback_data?:string})=>b.callback_data).filter((key:unknown):key is string=>typeof key==='string'&&key.startsWith('task:')).map((key:string)=>key.slice(5));
    const result=await applyTaskAction(db,String(callback.from.id),callback.data.slice(5),new Date(),siblings);
    const edited=await editActionMessage(call,callback.message,result);text=edited?result.notice:result.notice+'. Не удалось обновить сообщение';alert=!edited;
   }
  }catch(error){if(error instanceof HttpError)text=error.message;else throw error;}
  try{await call('answerCallbackQuery',{callback_query_id:callback.id,text,show_alert:alert});}catch(error){if(!(error instanceof TelegramError&&error.code===400&&/query is too old|query_id_invalid/i.test(error.description)))throw error;}return;
 }
 const message=update.message;
 if(!message||message.chat?.type!=='private'||String(message.chat.id)!==String(message.from?.id))return;
 const tg=String(message.from.id),chat=String(message.chat.id),text=typeof message.text==='string'?message.text.trim():'';
 const link=(await db.query<{owner_id:string;widgets_enabled:boolean}>('SELECT owner_id,widgets_enabled FROM telegram_links WHERE telegram_id=$1',[tg])).rows[0];
 const send=async(text:string,extra={})=>{for(const part of chunks(text))await call('sendMessage',{chat_id:chat,text:part,...extra});};
 if(/^\/start\s+/.test(text)){
  const start=text.split(/\s+/)[1];
  const challenge=(await db.query<{id:string;purpose:string;short_code:string;owner_id:string}>(`UPDATE telegram_challenges SET telegram_id=$2,chat_id=$3,display_name=$4 WHERE start_hash=$1 AND expires_at>now() AND NOT consumed AND NOT confirmed AND (telegram_id IS NULL OR telegram_id=$2) RETURNING id,purpose,short_code,owner_id`,[digest(start),tg,chat,String(message.from.first_name||'Telegram').slice(0,100)])).rows[0];
  if(!challenge){await send('Ссылка истекла или уже использована. Получите новую в Amor.');return;}
  const owner=challenge.owner_id?(await db.query<{email:string}>('SELECT email FROM users WHERE id=$1',[challenge.owner_id])).rows[0]?.email:null;
  await send(`${challenge.purpose==='link'?'Подключить Telegram к аккаунту '+owner+'?':'Разрешить вход в Amor в браузере?'}\n\nКод: ${challenge.short_code}\nСравните его с кодом в браузере. Подтверждайте только действие, которое вы сами начали.`,{reply_markup:{inline_keyboard:[[{text:'Подтвердить',callback_data:'confirm:'+challenge.id}]]}});return;
 }
 if(!link){await send('Откройте Amor и выберите «Войти через Telegram». Если у вас уже есть задачи, сначала войдите прежним способом и подключите Telegram в аккаунте.');return;}
 await db.query("UPDATE telegram_links SET status='active' WHERE telegram_id=$1",[tg]);
 if(text==='/widgets_on'||text==='/widgets_off'){
  if(text==='/widgets_on'&&process.env.TELEGRAM_WIDGETS!=='1'){await send('Telegram пока не разрешает нашему боту HTML-виджеты. Сейчас используется текстовый режим с кнопками.');return;}
  await db.query('UPDATE telegram_links SET widgets_enabled=$2 WHERE telegram_id=$1',[tg,text==='/widgets_on']);await send(text==='/widgets_on'?'Виджеты включены. Попробуйте /today или /lists.':'Включён текстовый режим. Вернуть виджеты: /widgets_on');return;
 }
 if(text==='/lists'){
  const lists=(await db.query<{doc:{title:string}}>('SELECT doc FROM checklists WHERE owner_id=$1 ORDER BY created_at,id',[link.owner_id])).rows;
  await send(lists.length?lists.map((l,i)=>`${i+1}. ${l.doc.title}`).join('\n')+'\n\nОткрыть чек-лист: /list 1':'Чек-листов пока нет. Создайте их в Amor.');return;
 }
 if(/^\/list\s+\d+$/.test(text)){
  const list=(await db.query<{id:string;doc:{title:string}}>('SELECT id,doc FROM checklists WHERE owner_id=$1 ORDER BY created_at,id',[link.owner_id])).rows[Number(text.split(/\s+/)[1])-1];
  if(!list){await send('Чек-лист не найден. Посмотрите /lists');return;}
  if(link.widgets_enabled&&process.env.TELEGRAM_WIDGETS==='1')try{await sendWidget(db,call,link.owner_id,chat,'checklist',list.id,list.doc.title);return;}catch(error){if(!(error instanceof TelegramError&&[400,404].includes(error.code)))throw error;}
  const items=await orderedItems(db,link.owner_id,list.id);
  await send(list.doc.title+'\n'+items.map(i=>(i.doc.done?'☑ ':'• ')+i.doc.title).join('\n'));return;
 }
 if(text==='/today'||text==='/upcoming'){
  if(link.widgets_enabled&&process.env.TELEGRAM_WIDGETS==='1')try{await sendWidget(db,call,link.owner_id,chat,text==='/today'?'today':'upcoming',undefined,text==='/today'?'Дела на сегодня — Amor':'Ближайшие 7 дней — Amor');return;}catch(error){if(!(error instanceof TelegramError&&[400,404].includes(error.code)))throw error;}
  const user=(await db.query<{timezone:string}>('SELECT timezone FROM users WHERE id=$1',[link.owner_id])).rows[0];
  const today=localDateTime(new Date(),user.timezone).slice(0,10),end=text==='/today'?today:addDays(today,6);
  const tasks=(await db.query<{doc:Docs['tasks']}>('SELECT doc FROM tasks WHERE owner_id=$1',[link.owner_id])).rows.map(r=>r.doc).filter(t=>!t.done&&t.date>=today&&t.date<=end).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  await send(tasks.length?tasks.map(t=>`${t.date} ${t.time} — ${t.title}`).join('\n'):'На этот период дел нет.');return;
 }
 if(text.startsWith('/task ')||text.startsWith('/remind ')){
  const reminder=text.startsWith('/remind '),raw=text.slice(reminder?8:6).trim();
  const match=raw.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (.+)$/);
  if(reminder&&!match){await send('Формат: /remind 2026-12-01 09:00 Название');return;}
  const doc=blankTask();doc.title=match?match[3]:raw;doc.date=match?.[1]||'';doc.time=match?.[2]||'';doc.type=reminder?'reminder':'task';doc.settings.offsets=match?['at']:[];
  const hex=createHash('sha256').update(`${link.owner_id}:${chat}:${message.message_id}`).digest('hex');
  const commandId=`${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20,32)}`;
  try{await save(db,link.owner_id,'tasks',doc,undefined,undefined,commandId);await send('Запись создана в Amor.');}catch{await send('Не удалось создать запись. Проверьте дату, время и название.');}return;
 }
 await send('Amor подключён.\n/today — дела на сегодня\n/upcoming — ближайшие 7 дней\n/task Название — задача без даты\n/task 2026-12-01 09:00 Название — задача со сроком\n/remind 2026-12-01 09:00 Название — напоминание\n\n/lists — чек-листы\n/list 1 — открыть первый чек-лист\n/widgets_off — текстовый режим\n/widgets_on — виджеты\n\nРасписание и сложные повторения настраиваются в вебе.');
}
