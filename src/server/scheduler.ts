import {orderedItems} from './item-order';
import {randomUUID} from 'node:crypto';
import type {Database,Queryable} from './db';
import type {Docs} from '../lib/model';
import {addDays,shiftDate,localDateTime,toInstant} from './time';
import {summaryMessage,checklistMessage,taskMessage} from './messages';
type Row<T=Record<string,unknown>>={id:string;doc:T;version:number;created_at:Date|string};
type Series={id:string;template:Docs['tasks'];anchor_date:string;next_index:number};
export async function createSeries(tx:Queryable,owner:string,task:string,doc:Docs['tasks']){
 if(doc.settings.repeat==='none')return;
 const exists=await tx.query('SELECT task_id FROM task_occurrences WHERE task_id=$1',[task]);if(exists.rows.length)return;
 const id=randomUUID();
 await tx.query('INSERT INTO task_series(id,owner_id,template,anchor_date) VALUES($1,$2,$3,$4)',[id,owner,JSON.stringify(doc),doc.date]);
 await tx.query('INSERT INTO task_occurrences(task_id,series_id,occurrence) VALUES($1,$2,0)',[task,id]);
}
async function instance(tx:Queryable,owner:string,s:Series,index:number,date:string){
 const id=randomUUID(),doc={...s.template,date,done:false,...(s.template.subtasks?{subtasks:s.template.subtasks.map(item=>({...item,done:false}))}:{})};
 await tx.query('INSERT INTO tasks(id,owner_id,doc,project_id) VALUES($1,$2,$3,$4)',[id,owner,JSON.stringify(doc),doc.projectId]);
 await tx.query('INSERT INTO task_occurrences(task_id,series_id,occurrence) VALUES($1,$2,$3)',[id,s.id,index]);
}
export async function materialize(tx:Queryable,owner:string,now:Date,through?:string){
 const user=(await tx.query<{timezone:string}>('SELECT timezone FROM users WHERE id=$1',[owner])).rows[0];
 if(!user)return;
 const horizon=through||addDays(localDateTime(now,user.timezone).slice(0,10),400);
 const existing=(await tx.query<Row<Docs['tasks']>>("SELECT t.id,t.doc FROM tasks t WHERE t.owner_id=$1 AND t.doc->'settings'->>'repeat'<>'none' AND NOT EXISTS (SELECT 1 FROM task_occurrences o WHERE o.task_id=t.id)",[owner])).rows;
 for(const task of existing)await createSeries(tx,owner,task.id,task.doc);
 const series=(await tx.query<Series>('SELECT id,template,anchor_date,next_index FROM task_series WHERE owner_id=$1 ORDER BY id FOR UPDATE',[owner])).rows;
 for(const s of series){
  const settings=s.template.settings,unit=settings.repeat==='custom'?settings.unit:settings.repeat,step=settings.repeat==='custom'?settings.interval:1;
  if(settings.repeat==='none'||settings.mode!=='calendar')continue;
  let index=s.next_index;
  for(let count=0;count<2000;count++){
   const date=shiftDate(s.anchor_date,index*step,unit);
   if(date>horizon)break;
   await instance(tx,owner,s,index,date);index++;
  }
  if(index!==s.next_index)await tx.query('UPDATE task_series SET next_index=$2 WHERE id=$1',[s.id,index]);
 }
}
export async function completeOccurrence(tx:Queryable,owner:string,task:string,now:Date){
 const result=await tx.query<Series&{occurrence:number;timezone:string}>(`SELECT s.id,s.template,s.anchor_date,s.next_index,o.occurrence,u.timezone FROM task_occurrences o JOIN task_series s ON s.id=o.series_id JOIN users u ON u.id=s.owner_id WHERE o.task_id=$1 AND s.owner_id=$2 FOR UPDATE OF s`,[task,owner]);
 const s=result.rows[0];if(!s||s.template.settings.repeat==='none'||s.template.settings.mode!=='completion'||s.occurrence+1!==s.next_index)return;
 const settings=s.template.settings,unit=settings.repeat==='custom'?settings.unit:settings.repeat;
 const date=shiftDate(localDateTime(now,s.timezone).slice(0,10),settings.repeat==='custom'?settings.interval:1,unit);
 await instance(tx,owner,s,s.next_index,date);
 await tx.query('UPDATE task_series SET next_index=next_index+1 WHERE id=$1',[s.id]);
}
export async function removeTask(tx:Queryable,owner:string,id:string){
 // Deleting a recurring entry stops future expansion; existing history remains.
 await tx.query(`UPDATE task_series SET template=jsonb_set(template,'{settings,repeat}','"none"') WHERE owner_id=$1 AND id IN (SELECT series_id FROM task_occurrences WHERE task_id=$2)`,[owner,id]);
}
export async function summaryContent(tx:Queryable,owner:string,doc:Docs['summaries'],today:string){
 const lines:string[]=[];
 if(doc.source==='checklist'){
  const lists=(await tx.query<Row<Docs['checklists']>>('SELECT id,doc FROM checklists WHERE owner_id=$1',[owner])).rows.filter(l=>!doc.checklistId||l.id===doc.checklistId);
  if(doc.checklistId&&!lists.length)return {invalid:true,lines};
  const items=await orderedItems(tx,owner);
  for(const list of lists){const selected=items.filter(i=>i.doc.checklistId===list.id&&(doc.status==='all'||i.doc.done===(doc.status==='done')));if(selected.length)lines.push(list.doc.title,...selected.map(i=>(i.doc.done?'☑ ':'• ')+i.doc.title));}
 }else{
  if(doc.projectId&&!(await tx.query('SELECT id FROM projects WHERE owner_id=$1 AND id=$2',[owner,doc.projectId])).rows.length)return {invalid:true,lines};
  const weekday=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7,start=addDays(today,-weekday),end=addDays(start,6);
  const rows=(await tx.query<Row<Docs['tasks']>>('SELECT id,doc FROM tasks WHERE owner_id=$1',[owner])).rows;
  const selected=rows.map(r=>r.doc).filter(t=>t.type==='task'&&(!doc.projectId||t.projectId===doc.projectId)&&(doc.status==='all'||t.done===(doc.status==='done'))).filter(t=>doc.period==='all'||doc.period==='today'&&t.date===today||doc.period==='week'&&t.date>=start&&t.date<=end||doc.period==='next7'&&t.date>=today&&t.date<=addDays(today,6)||doc.period==='overdue'&&t.date&&t.date<today||doc.period==='undated'&&!t.date).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
  let group='';for(const t of selected){const label=t.date||'Без даты';if(group!==label){lines.push(label);group=label;}lines.push((t.done?'☑ ':'• ')+t.title+(t.time?' · '+t.time:''));}
 }
 return {invalid:false,lines};
}
async function plan(tx:Queryable,owner:string,kind:string,row:Row,due:Date,slot:string,now:Date){
 if(kind==='tasks'){
  const snooze=(await tx.query<{until:Date|string|null}>("SELECT max(due_at) AS until FROM scheduled_jobs WHERE owner_id=$1 AND source_kind='tasks' AND source_id=$2 AND source_version=$3 AND logical_key LIKE 'snooze:%' AND status='pending' AND due_at>$4",[owner,row.id,row.version,now.toISOString()])).rows[0]?.until;
  if(snooze&&due<=new Date(snooze))return;
 }
 await tx.query(`INSERT INTO scheduled_jobs(id,owner_id,logical_key,source_kind,source_id,source_version,due_at,status,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(logical_key) DO NOTHING`,[randomUUID(),owner,`${owner}:${kind}:${row.id}:${row.version}:${slot}`,kind,row.id,row.version,due.toISOString(),due<now?'skipped':'pending',due<now?'past_before_planning':null]);
}
export async function scheduleOwner(db:Database,owner:string,now=new Date(),through?:string){
 return db.transaction(async tx=>{
  const user=(await tx.query<{id:string;timezone:string}>('SELECT id,timezone FROM users WHERE id=$1 FOR UPDATE',[owner])).rows[0];if(!user)return;
  await materialize(tx,owner,now,through);
  const zone=user.timezone,today=localDateTime(now,zone).slice(0,10);
  for(const kind of ['tasks','checklists','summaries'] as const){
   await tx.query(`UPDATE scheduled_jobs j SET status='cancelled',reason='source_changed',updated_at=$2 WHERE j.owner_id=$1 AND j.source_kind=$3 AND j.status IN ('pending','waiting_telegram') AND NOT EXISTS (SELECT 1 FROM ${kind} s WHERE s.id=j.source_id AND s.owner_id=j.owner_id AND s.version=j.source_version${kind==='tasks'?" AND NOT (s.doc->>'done')::boolean":kind==='summaries'?" AND (s.doc->>'enabled')::boolean":''})`,[owner,now.toISOString(),kind]);
  }
  const tasks=(await tx.query<Row<Docs['tasks']>>('SELECT id,doc,version,created_at FROM tasks WHERE owner_id=$1',[owner])).rows;
  for(const row of tasks){const t=row.doc;if(!t.date||t.done)continue;
   const due=toInstant(t.date,t.time,zone);
   for(const offset of new Set(t.settings.offsets)){
    const at=offset==='hour'?new Date(+due-3600000):offset==='at'?due:toInstant(shiftDate(t.date,-1,offset),t.time,zone);
    await plan(tx,owner,'tasks',row,at,offset,now);
   }
   if(t.settings.customOffset)await plan(tx,owner,'tasks',row,toInstant(addDays(t.date,-t.settings.customOffset),t.time,zone),'custom',now);
   if(t.settings.after){
    const unit=t.settings.afterEvery,days=unit==='week'?7:1;
    let index=unit==='hour'?Math.max(1,Math.floor((+now-+due)/3600000)+1):Math.max(1,Math.floor((Date.parse(today)-Date.parse(t.date))/(days*86400000)));
    let at=unit==='hour'?new Date(+due+index*3600000):toInstant(addDays(t.date,index*days),t.time,zone);
    if(at<now){index++;at=unit==='hour'?new Date(+due+index*3600000):toInstant(addDays(t.date,index*days),t.time,zone);}
    await plan(tx,owner,'tasks',row,at,'after:'+index,now);
   }
  }
  const lists=(await tx.query<Row<Docs['checklists']>>('SELECT id,doc,version,created_at FROM checklists WHERE owner_id=$1',[owner])).rows;
  for(const row of lists)if(row.doc.reminder){const [date,time]=row.doc.reminder.split('T');await plan(tx,owner,'checklists',row,toInstant(date,time,zone),'at',now);}
  const summaries=(await tx.query<Row<Docs['summaries']>>('SELECT id,doc,version,created_at FROM summaries WHERE owner_id=$1',[owner])).rows;
  for(const row of summaries){const s=row.doc;if(!s.enabled)continue;
   for(let n=0;n<8;n++){const date=addDays(today,n),weekday=(new Date(date+'T12:00:00Z').getUTCDay()+6)%7;
    if(s.schedule==='weekly'&&!s.days.includes(weekday))continue;
    if(s.schedule==='interval'&&(date<s.start||Math.round((Date.parse(date)-Date.parse(s.start))/86400000)%s.interval!==0))continue;
    await plan(tx,owner,'summaries',row,toInstant(date,s.time,zone),date,now);
   }
  }
  // After downtime, keep one current notification per source instead of a burst.
  await tx.query(`UPDATE scheduled_jobs j SET status='skipped',reason='superseded_after_downtime',updated_at=$2 WHERE j.owner_id=$1 AND j.status IN ('pending','waiting_telegram') AND j.due_at<=$2 AND EXISTS (SELECT 1 FROM scheduled_jobs newer WHERE newer.owner_id=j.owner_id AND newer.source_kind=j.source_kind AND newer.source_id=j.source_id AND newer.status IN ('pending','waiting_telegram') AND newer.due_at<=$2 AND (newer.due_at>j.due_at OR (newer.due_at=j.due_at AND newer.logical_key>j.logical_key)))`,[owner,now.toISOString()]);
  const jobs=(await tx.query<{id:string;source_kind:string;source_id:string;due_at:Date|string}>("SELECT id,source_kind,source_id,due_at FROM scheduled_jobs WHERE owner_id=$1 AND status IN ('pending','waiting_telegram') AND due_at<=$2 FOR UPDATE",[owner,now.toISOString()])).rows;
  for(const job of jobs){let payload:unknown,reason:string|null=null,status='waiting_telegram';
   if(job.source_kind==='summaries'){
    const row=summaries.find(s=>s.id===job.source_id);if(!row)continue;
    if(+now-+new Date(job.due_at)>15*60000){status='skipped';reason='missed_summary';}
    const result=await summaryContent(tx,owner,row.doc,today);
    if(result.invalid){status='cancelled';reason='source_missing';}else if(!result.lines.length&&row.doc.skipEmpty){status='skipped';reason='empty_summary';}
    payload={text:summaryMessage(row.doc,result.lines)};
   }else if(job.source_kind==='tasks'){
    const row=tasks.find(t=>t.id===job.source_id);if(!row)continue;payload={text:taskMessage(row.doc),date:row.doc.date,time:row.doc.time};
   }else{const row=lists.find(l=>l.id===job.source_id);if(!row)continue;const items=await orderedItems(tx,owner,row.id);payload={text:checklistMessage(row.doc.title,items.map(i=>i.doc))};}
   await tx.query('UPDATE scheduled_jobs SET status=$2,payload=$3,reason=$4,updated_at=$5 WHERE id=$1',[job.id,status,JSON.stringify(payload),reason||'telegram_not_connected',now.toISOString()]);
  }
  await tx.query('INSERT INTO scheduler_state(owner_id,started_at) VALUES($1,$2) ON CONFLICT(owner_id) DO UPDATE SET started_at=excluded.started_at',[owner,now.toISOString()]);
 });
}
