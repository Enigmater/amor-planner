import {randomUUID} from 'node:crypto';
import type {Database} from '../server/db';
import type {Docs} from '../lib/model';
import {HttpError} from '../server/errors';
import {completeOccurrence} from '../server/scheduler';
import {localDateTime,addDays,toInstant} from '../server/time';
export type TaskActionResult={notice:string;status:string;taskId:string;task:Docs['tasks'];replayed?:boolean};
export async function applyTaskAction(db:Database,telegramId:string,key:string,now=new Date(),siblings:string[]=[]):Promise<TaskActionResult>{
 return db.transaction(async tx=>{
  const link=(await tx.query<{owner_id:string}>("SELECT owner_id FROM telegram_links WHERE telegram_id=$1 AND status='active'",[telegramId])).rows[0];
  if(!link)throw new HttpError(403,'Аккаунт не подключён');
  await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[link.owner_id]);
  const action=(await tx.query<{id:string;task_id:string;version:number;action:string;used:boolean;group_id:string|null;result:TaskActionResult|null}>('SELECT * FROM telegram_actions WHERE id=$1 AND owner_id=$2 AND expires_at>now() FOR UPDATE',[key,link.owner_id])).rows[0];
  if(!action)throw new HttpError(404,'Кнопка недоступна');
  if(action.used&&action.result)return {...action.result,replayed:true};
  const store=async(result:TaskActionResult)=>tx.query('UPDATE telegram_actions SET used=true,result=$1 WHERE owner_id=$2 AND task_id=$3 AND version=$4 AND (id=$5 OR group_id=$6 OR id=ANY($7::text[]))',[JSON.stringify(result),link.owner_id,action.task_id,action.version,key,action.group_id,siblings]);
  const task=(await tx.query<{doc:Docs['tasks'];version:number}>('SELECT doc,version FROM tasks WHERE owner_id=$1 AND id=$2 FOR UPDATE',[link.owner_id,action.task_id])).rows[0];
  if(action.used){
   if(!task)throw new HttpError(409,'Запись недоступна');
   const result={notice:'Действие уже выполнено',status:task.doc.done?'✅ Выполнено':'ℹ️ Действие уже выполнено. Актуальное состояние — по ссылке в названии.',taskId:action.task_id,task:task.doc};
   await store(result);return {...result,replayed:true};
  }
  if(!task||task.version!==action.version||task.doc.done)throw new HttpError(409,'Запись уже изменена. Откройте её в вебе');
  const zone=(await tx.query<{timezone:string}>('SELECT timezone FROM users WHERE id=$1',[link.owner_id])).rows[0].timezone;
  const stamp=(date:Date)=>new Intl.DateTimeFormat('ru-RU',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
  let result:TaskActionResult;
  if(action.action==='done'){
   await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason='telegram_action' WHERE owner_id=$1 AND source_kind='tasks' AND source_id=$2 AND status IN ('pending','waiting_telegram','retry')",[link.owner_id,action.task_id]);
   const doc={...task.doc,done:true};
   await tx.query('UPDATE tasks SET doc=$3,version=version+1 WHERE owner_id=$1 AND id=$2',[link.owner_id,action.task_id,JSON.stringify(doc)]);
   await completeOccurrence(tx,link.owner_id,action.task_id,now);
   result={notice:'Выполнено',status:'✅ Выполнено · '+stamp(now),taskId:action.task_id,task:doc};
  }else{
   const local=localDateTime(now,zone),due=action.action==='tomorrow'?toInstant(addDays(local.slice(0,10),1),local.slice(11),zone):new Date(+now+(action.action==='15'?15:60)*60000);
   await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason='telegram_snooze' WHERE owner_id=$1 AND source_kind='tasks' AND source_id=$2 AND due_at<=$3 AND status IN ('pending','waiting_telegram','retry')",[link.owner_id,action.task_id,due.toISOString()]);
   await tx.query("INSERT INTO scheduled_jobs(id,owner_id,logical_key,source_kind,source_id,source_version,due_at,status) VALUES($1,$2,$3,'tasks',$4,$5,$6,'pending')",[randomUUID(),link.owner_id,'snooze:'+key,action.task_id,task.version,due.toISOString()]);
   const label=action.action==='15'?'на 15 минут':action.action==='tomorrow'?'до завтра':'на час';
   result={notice:'Напомним позже',status:'⏳ Отложено '+label+'. Напомним '+stamp(due),taskId:action.task_id,task:task.doc};
  }
  await store(result);
  return result;
 });
}
export async function taskAction(db:Database,telegramId:string,key:string,now=new Date()){
 const result=await applyTaskAction(db,telegramId,key,now);return result.replayed?'Действие уже выполнено':result.notice;
}
