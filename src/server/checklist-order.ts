import {z} from 'zod';
import type {Database} from './db';
import {HttpError} from './errors';
export async function reorderChecklists(db:Database,owner:string,input:unknown){
 const ids=z.array(z.uuid()).max(2000).parse(input);
 if(new Set(ids).size!==ids.length)throw new HttpError(400,'Чек-лист указан несколько раз');
 await db.transaction(async tx=>{
  await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner]);
  const owned=(await tx.query<{id:string}>('SELECT id FROM checklists WHERE owner_id=$1',[owner])).rows.map(r=>r.id);
  if(owned.length!==ids.length||ids.some(id=>!owned.includes(id)))throw new HttpError(409,'Состав чек-листов изменился. Обновите страницу');
  await tx.query('UPDATE users SET checklist_order=$2 WHERE id=$1',[owner,JSON.stringify(ids)]);
 });
}
