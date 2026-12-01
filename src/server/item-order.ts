import {z} from 'zod';
import type {Database,Queryable} from './db';
import type {Docs} from '../lib/model';
import {HttpError} from './errors';
export async function orderedItems(db:Queryable,owner:string,checklist?:string){
 const lists=(await db.query<{id:string;item_order:string[]}>('SELECT id,item_order FROM checklists WHERE owner_id=$1',[owner])).rows;
 const ranks=new Map(lists.map(l=>[l.id,new Map(l.item_order.map((id,i)=>[id,i]))]));
 const items=(await db.query<{id:string;doc:Docs['items'];version:number}>(`SELECT id,doc,version FROM items WHERE owner_id=$1${checklist?' AND checklist_id=$2':''} ORDER BY created_at,id`,checklist?[owner,checklist]:[owner])).rows;
 return items.sort((a,b)=>a.doc.checklistId.localeCompare(b.doc.checklistId)||(ranks.get(a.doc.checklistId)?.get(a.id)??Number.MAX_SAFE_INTEGER)-(ranks.get(b.doc.checklistId)?.get(b.id)??Number.MAX_SAFE_INTEGER));
}
export async function reorderItems(db:Database,owner:string,checklist:string,input:unknown){
 z.uuid().parse(checklist);const ids=z.array(z.uuid()).max(5000).parse(input);
 if(new Set(ids).size!==ids.length)throw new HttpError(400,'Пункт указан несколько раз');
 await db.transaction(async tx=>{
  await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner]);
  if(!(await tx.query('SELECT id FROM checklists WHERE owner_id=$1 AND id=$2',[owner,checklist])).rows.length)throw new HttpError(409,'Чек-лист недоступен');
  const owned=(await tx.query<{id:string}>('SELECT id FROM items WHERE owner_id=$1 AND checklist_id=$2',[owner,checklist])).rows.map(r=>r.id);
  if(owned.length!==ids.length||ids.some(id=>!owned.includes(id)))throw new HttpError(409,'Состав пунктов изменился. Обновите страницу');
  await tx.query('UPDATE checklists SET item_order=$3 WHERE owner_id=$1 AND id=$2',[owner,checklist,JSON.stringify(ids)]);
 });
}
