import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { schemas, kinds, type Kind } from '../lib/model';
import type { Database, Queryable } from './db';
import { HttpError } from './errors';
import {createSeries,completeOccurrence} from './scheduler';

export function kindOf(value: string): Kind { return z.enum(kinds).parse(value); }
async function reference(tx: Queryable, owner: string, table: string, id: unknown) {
  if (!id) return;
  const found = await tx.query(`SELECT id FROM ${table} WHERE owner_id=$1 AND id=$2 FOR KEY SHARE`, [owner, id]);
  if (!found.rows.length) throw new HttpError(400, 'Связанная запись недоступна');
}
export async function save(db: Database, owner: string, kind: Kind, input: unknown, id?: string, version?: number, createKey?:string) {
  if (id) z.uuid().parse(id);
  const doc = schemas[kind].parse(input);
  return db.transaction(async tx => {
    await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner]);
    const previous=id&&kind==='tasks'?(await tx.query<{doc:{done:boolean}}>('SELECT doc FROM tasks WHERE owner_id=$1 AND id=$2 FOR UPDATE',[owner,id])).rows[0]:undefined;
    if ('projectId' in doc) await reference(tx, owner, 'projects', doc.projectId);
    if ('checklistId' in doc) await reference(tx, owner, 'checklists', doc.checklistId);
    const columns = kind === 'tasks' ? ['project_id'] : kind === 'items' ? ['checklist_id'] : [];
    const extra = kind === 'tasks' && 'projectId' in doc ? [doc.projectId] : kind === 'items' && 'checklistId' in doc ? [doc.checklistId] : [];
    const key = id || createKey || randomUUID();
    if(createKey&&!id){
      const prior=(await tx.query<{id:string;doc:object;version:number}>(`SELECT id,doc,version FROM ${kind} WHERE owner_id=$1 AND id=$2`,[owner,createKey])).rows[0];
      if(prior)return {...prior.doc,id:prior.id,version:prior.version};
    }
    const params: unknown[] = [owner, key, JSON.stringify(doc), ...extra];
    let result;
    if (id) {
      z.number().int().positive().parse(version);
      params.push(version);
      result = await tx.query<{id:string; doc:object; version:number}>(`UPDATE ${kind} SET doc=$3,version=version+1${columns.map((c,i)=>`,${c}=$${4+i}`).join('')} WHERE owner_id=$1 AND id=$2 AND version=$${params.length} RETURNING id,doc,version`, params);
      if (!result.rows.length) throw new HttpError(409, 'Запись изменена или недоступна. Обновите страницу');
    } else {
      result = await tx.query<{id:string; doc:object; version:number}>(`INSERT INTO ${kind}(owner_id,id,doc${columns.map(c=>','+c).join('')}) VALUES($1,$2,$3${extra.map((_,i)=>`,$${4+i}`).join('')}) RETURNING id,doc,version`, params);
    }
    const row = result.rows[0];
    await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason='source_changed',updated_at=now() WHERE owner_id=$1 AND source_kind=$2 AND source_id=$3 AND status IN ('pending','waiting_telegram')",[owner,kind,key]);
    if(kind==='tasks'){
      const task=schemas.tasks.parse(doc);
      await createSeries(tx,owner,key,task);
      if(task.done&&!previous?.doc.done)await completeOccurrence(tx,owner,key,new Date());
    }
    return {...row.doc, id: row.id, version: row.version};
  });
}
