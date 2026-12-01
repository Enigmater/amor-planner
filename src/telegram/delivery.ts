import {orderedItems} from '../server/item-order';
import type {Database} from '../server/db';
import type {Docs} from '../lib/model';
import {summaryContent} from '../server/scheduler';
import {localDateTime} from '../server/time';
import {chunks,TelegramError,type TelegramCall} from './api';
import {buttons} from './bot';
import {prepareWidget} from './widgets';
import {summaryMessage,checklistMessage,taskMessageContent,type TextLink} from '../server/messages';
type Job={id:string;owner_id:string;source_kind:string;source_id:string;source_version:number;due_at:Date|string;status:string};
export async function deliver(db:Database,call:TelegramCall){
 await db.query("UPDATE telegram_send_parts SET status='ambiguous',reason='process_interrupted' WHERE status='sending' AND updated_at<now()-interval '2 minutes'");
 const jobs=(await db.query<Job>("SELECT j.id,j.owner_id,j.source_kind,j.source_id,j.source_version,j.due_at,j.status FROM scheduled_jobs j JOIN telegram_links l ON l.owner_id=j.owner_id AND l.status='active' WHERE j.status IN ('waiting_telegram','retry') AND j.due_at<=now() AND (j.retry_at IS NULL OR j.retry_at<=now()) ORDER BY j.due_at LIMIT 30")).rows;
 for(const job of jobs)await db.transaction(async tx=>{
  const user=(await tx.query<{timezone:string}>('SELECT timezone FROM users WHERE id=$1 FOR UPDATE',[job.owner_id])).rows[0];if(!user)return;
  const current=(await tx.query<{status:string}>('SELECT status FROM scheduled_jobs WHERE id=$1',[job.id])).rows[0];if(!current||!['waiting_telegram','retry'].includes(current.status))return;
  const link=(await tx.query<{chat_id:string;widgets_enabled:boolean}>("SELECT chat_id,widgets_enabled FROM telegram_links WHERE owner_id=$1 AND status='active'",[job.owner_id])).rows[0];if(!link)return;
  if(!['tasks','checklists','summaries'].includes(job.source_kind))return;
  const source=(await tx.query<{doc:any;version:number}>(`SELECT doc,version FROM ${job.source_kind} WHERE owner_id=$1 AND id=$2`,[job.owner_id,job.source_id])).rows[0];
  const cancel=async(reason:string)=>{await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason=$2,updated_at=now() WHERE id=$1",[job.id,reason]);};
  if(!source||source.version!==job.source_version||job.source_kind==='tasks'&&source.doc.done||job.source_kind==='summaries'&&!source.doc.enabled){await cancel('source_changed');return;}
  let text:string,entities:TextLink[]=[];
  if(job.source_kind==='summaries'){
   if(Date.now()-+new Date(job.due_at)>15*60000){await cancel('missed_summary');return;}
   const doc=source.doc as Docs['summaries'],content=await summaryContent(tx,job.owner_id,doc,localDateTime(new Date(),user.timezone).slice(0,10));
   if(content.invalid){await cancel('source_missing');return;}
   if(!content.lines.length&&doc.skipEmpty){await cancel('empty_summary');return;}
   text=summaryMessage(doc,content.lines);
  }else if(job.source_kind==='checklists'){
   const items=await orderedItems(tx,job.owner_id,job.source_id);
   text=checklistMessage(source.doc.title,items.map(i=>i.doc));
  }else{const content=taskMessageContent(source.doc,job.source_id);text=content.text;entities=content.entities;}
  // Durable send intent is committed on another connection before network I/O.
  const existing=(await db.query('SELECT part FROM telegram_send_parts WHERE job_id=$1',[job.id])).rows;
  if(!existing.length){
   if(process.env.TELEGRAM_WIDGETS==='1'&&link.widgets_enabled&&['tasks','checklists'].includes(job.source_kind)){
    const prepared=await prepareWidget(tx,job.owner_id,link.chat_id,job.source_kind==='tasks'?'task':'checklist',job.source_id);
    await db.query("INSERT INTO telegram_send_parts(job_id,part,text,send_method,widget_html,widget_data,widget_id) VALUES($1,0,$2,'sendWidget',$3,$4,$5) ON CONFLICT DO NOTHING",[job.id,text,prepared.html,prepared.chat_data,prepared.widget.id]);
   }else{let n=0;for(const part of chunks(text)){const index=n++;await db.query('INSERT INTO telegram_send_parts(job_id,part,text,entities) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[job.id,index,part,JSON.stringify(index===0?entities:[])]);}}
  }
  const parts=(await db.query<{part:number;text:string;entities:TextLink[];status:string;attempts:number;send_method:string;widget_html:string;widget_data:string;widget_id:string}>('SELECT part,text,entities,status,attempts,send_method,widget_html,widget_data,widget_id FROM telegram_send_parts WHERE job_id=$1 ORDER BY part',[job.id])).rows;
  for(const part of parts){
   if(part.status==='sent')continue;
   if(['sending','ambiguous','failed'].includes(part.status)){await tx.query('UPDATE scheduled_jobs SET status=$2,reason=$3 WHERE id=$1',[job.id,part.status==='failed'?'failed':'ambiguous',part.status]);return;}
   const markup=job.source_kind==='tasks'&&part.part===0?await buttons(tx,job.owner_id,job.source_id,source.version):undefined;
   await db.query("UPDATE telegram_send_parts SET status='sending',attempts=attempts+1,updated_at=now() WHERE job_id=$1 AND part=$2",[job.id,part.part]);
   try{
    let result;
    if(part.send_method==='sendWidget'){
     try{
      result=await call('sendWidget',{chat_id:link.chat_id,html:part.widget_html,chat_data:part.widget_data,caption:part.text.slice(0,1024),caption_entities:entities,allow_queries:true});
      await tx.query('UPDATE telegram_widgets SET message_id=$2 WHERE id=$1',[part.widget_id,result.message_id]);
     }catch(error){
      if(!(error instanceof TelegramError&&[400,404].includes(error.code)))throw error;
      await db.query("UPDATE telegram_send_parts SET send_method='sendMessage' WHERE job_id=$1 AND part=$2",[job.id,part.part]);
      result=await call('sendMessage',{chat_id:link.chat_id,text:part.text,entities:part.entities.length?part.entities:entities,link_preview_options:{is_disabled:true},...(markup?{reply_markup:markup}:{})});
     }
    }else result=await call('sendMessage',{chat_id:link.chat_id,text:part.text,entities:part.entities,link_preview_options:{is_disabled:true},...(markup?{reply_markup:markup}:{})});
    await db.query("UPDATE telegram_send_parts SET status='sent',message_id=$3,updated_at=now() WHERE job_id=$1 AND part=$2",[job.id,part.part,result.message_id]);
   }catch(error){
    const code=error instanceof TelegramError?error.code:0,retry=code===429&&part.attempts<4;
    await db.query('UPDATE telegram_send_parts SET status=$3,reason=$4,updated_at=now() WHERE job_id=$1 AND part=$2',[job.id,part.part,retry?'pending':code===0||code>=500?'ambiguous':'failed','telegram_'+code]);
    if(code===403)await tx.query("UPDATE telegram_links SET status='blocked' WHERE owner_id=$1",[job.owner_id]);
    await tx.query('UPDATE scheduled_jobs SET status=$2,reason=$3,retry_at=$4,updated_at=now() WHERE id=$1',[job.id,retry?'retry':code===0||code>=500?'ambiguous':'failed','telegram_'+code,retry?new Date(Date.now()+Math.max(1,(error as TelegramError).retryAfter)*1000).toISOString():null]);return;
   }
  }
  await tx.query("UPDATE scheduled_jobs SET status='sent',reason=NULL,updated_at=now() WHERE id=$1",[job.id]);
 });
}
