import type {Docs} from '../lib/model';
export function summaryScheduleLabel(s:Docs['summaries']){
 if(s.schedule==='daily')return `Ежедневно в ${s.time}`;
 if(s.schedule==='weekly')return [...new Set(s.days)].sort((a,b)=>a-b).map(day=>['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][day]).join(', ')+` в ${s.time}`;
 const start=s.start?' · с '+s.start.split('-').reverse().join('.'):'';
 return `Каждые ${s.interval} дн. в ${s.time}${start}`;
}
export function summaryMessage(s:Docs['summaries'],lines:string[]){
 return [`📋 Сводка «${s.title}» (${summaryScheduleLabel(s)})`,'',...(s.intro?[s.intro,'']:[]),...(lines.length?lines:['Подходящих записей пока нет.'])].join('\n');
}
export function checklistMessage(title:string,items:Pick<Docs['items'],'title'|'done'>[]){
 return [`🔔 Напоминание по чек-листу «${title}»`,'',...(items.length?items.map(item=>`${item.done?'✅':'⏳'} ${item.title}`):['В чек-листе пока нет пунктов.'])].join('\n');
}
export function taskMessage(task:Docs['tasks']){
 const date=task.date?task.date.split('-').reverse().join('.'):'';
 return [`${task.type==='reminder'?'⏰ Напоминание':'📌 Напоминание о задаче'} «${task.title}»`,...((date||task.time)?['',[date,task.time].filter(Boolean).join(' · ')]:[])].join('\n');
}
export type TextLink={type:'text_link';offset:number;length:number;url:string};
export function taskMessageContent(task:Docs['tasks'],id:string,status?:string){
 const text=taskMessage(task)+(status?'\n\n'+status:'');
 const url=new URL('/planner',process.env.APP_ORIGIN||'https://planner.amoraura.ru');url.searchParams.set('task',id);
 const entities:TextLink[]=[{type:'text_link',offset:text.indexOf('«')+1,length:task.title.length,url:url.toString()}];
 return {text,entities,link_preview_options:{is_disabled:true}};
}
