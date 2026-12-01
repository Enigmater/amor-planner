import { z } from 'zod';
import type {Theme} from './themes';
export const kinds = ['projects', 'tasks', 'checklists', 'items', 'summaries'] as const;
export type Kind = typeof kinds[number];
const title = z.string().trim().min(1, 'Укажите название').max(200);
const date = z.string().refine(v => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v, 'Некорректная дата');
const time = z.string().regex(/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/);
const reference = z.uuid().nullable();
export const subtaskSchema = z.object({id:z.uuid(),title,done:z.boolean()});
const subtasks = z.array(subtaskSchema).max(100).refine(rows=>new Set(rows.map(row=>row.id)).size===rows.length,'Подзадачи должны иметь разные идентификаторы');
export const taskSettings = z.object({
  repeat: z.enum(['none','day','week','month','year','custom']).default('none'),
  mode: z.enum(['calendar','completion']).default('calendar'),
  interval: z.number().int().min(1).max(999).default(1),
  unit: z.enum(['day','week','month','year']).default('day'),
  offsets: z.array(z.enum(['month','week','day','hour','at'])).max(5).default([]),
  customOffset: z.number().int().min(1).max(3650).nullable().default(null),
  after: z.boolean().default(false),
  afterEvery: z.enum(['hour','day','week']).default('day')
});
export const schemas = {
  projects: z.object({ title }),
  tasks: z.object({ title, type: z.enum(['task','reminder']), date, time, notes: z.string().max(10000), done: z.boolean(), projectId: reference, settings: taskSettings, subtasks:subtasks.optional() }).superRefine((v,ctx)=>{
    if(!v.date && (v.type==='reminder'||v.settings.repeat!=='none'||v.settings.after))ctx.addIssue({code:'custom',path:['date'],message:'Для напоминания и повторения нужна дата'});
  }),
  checklists: z.object({ title, reminder: z.string().max(50).refine(v=>v===''||/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)&&!isNaN(Date.parse(v)), 'Некорректное время напоминания') }),
  items: z.object({ title, done: z.boolean(), checklistId: z.uuid() }),
  summaries: z.object({ title, intro: z.string().max(500), source: z.enum(['tasks','checklist']), projectId: reference, checklistId: reference,
    period: z.enum(['today','week','next7','overdue','undated','all']), status: z.enum(['open','done','all']),
    schedule: z.enum(['daily','weekly','interval']), days: z.array(z.number().int().min(0).max(6)).max(7), time: time.refine(v=>v!==''),
    interval: z.number().int().min(1).max(365), start: date, skipEmpty: z.boolean(), enabled: z.boolean()
  }).superRefine((v,ctx)=>{
    if(v.schedule==='weekly'&&!v.days.length)ctx.addIssue({code:'custom',path:['days'],message:'Выберите день недели'});
    if(v.schedule==='interval'&&!v.start)ctx.addIssue({code:'custom',path:['start'],message:'Укажите начальную дату'});
  })
};
export type Docs = {[K in Kind]: z.infer<typeof schemas[K]>};
export type RecordOf<K extends Kind> = Docs[K] & {id:string; version:number};
export type Workspace = {[K in Kind]: RecordOf<K>[]};
export type User = { id:string; email:string; timezone:string; displayName?:string; theme?:Theme };
export const emptyWorkspace = ():Workspace => ({projects:[],tasks:[],checklists:[],items:[],summaries:[]});
export const blankTask = ():Docs['tasks']=>({title:'',type:'task',date:'',time:'09:00',notes:'',done:false,projectId:null,settings:taskSettings.parse({})});
export const blankSummary = ():Docs['summaries']=>({title:'Моя сводка',intro:'',source:'tasks',projectId:null,checklistId:null,period:'week',status:'open',schedule:'weekly',days:[0],time:'09:00',interval:1,start:'',skipEmpty:true,enabled:true});
