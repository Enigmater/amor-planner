import { NextResponse } from 'next/server';
import { database } from '@/server/db';
import { authenticate } from '@/server/auth';
import { handle, mutation, body } from '@/server/http';
import { kindOf, save } from '@/server/records';
import { z } from 'zod';
import { HttpError } from '@/server/errors';
import {scheduleOwner,removeTask} from '@/server/scheduler';
import {deleteProject} from '@/server/projects';
import {orderedItems} from '@/server/item-order';
type Context = {params: Promise<{kind: string}>};
export const dynamic = 'force-dynamic';
export async function GET(request: Request, context: Context) {
  return handle(async () => {
    const kind = kindOf((await context.params).kind), db = await database(), user = await authenticate(db, request);
    if(kind==='tasks'){
      const through=new URL(request.url).searchParams.get('through')||undefined;
      if(through){z.iso.date().parse(through);if(through>new Date(Date.now()+5*366*86400000).toISOString().slice(0,10))throw new HttpError(400,'Можно открыть до пяти лет вперёд');}
      await scheduleOwner(db,user.id,new Date(),through);
    }
    const result = kind==='items'?{rows:await orderedItems(db,user.id)}:await db.query<{id:string; doc: object; version:number}>(`SELECT id,doc,version FROM ${kind} WHERE owner_id=$1 ORDER BY created_at,id`, [user.id]);
    if(kind==='checklists'){
      const order=(await db.query<{checklist_order:string[]}>('SELECT checklist_order FROM users WHERE id=$1',[user.id])).rows[0].checklist_order;
      const rank=new Map(order.map((id,index)=>[id,index]));result.rows.sort((a,b)=>(rank.get(a.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.id)??Number.MAX_SAFE_INTEGER));
    }
    return NextResponse.json(result.rows.map(r=>({...r.doc,id:r.id,version:r.version})), {headers:{'Cache-Control':'no-store'}});
  });
}
export async function POST(request: Request, context: Context) {
  return handle(async () => {
    mutation(request);
    const kind = kindOf((await context.params).kind), db = await database(), user = await authenticate(db, request);
    const input = z.object({doc: z.unknown(), id: z.uuid().optional(), version: z.number().int().positive().optional(),createKey:z.uuid().optional()}).parse(await body(request));
    if(input.createKey&&(kind!=='items'||input.id))throw new HttpError(400,'Ключ создания разрешён только для нового пункта');
    const record=await save(db,user.id,kind,input.doc,input.id,input.version,input.createKey);
    await scheduleOwner(db,user.id);
    return NextResponse.json(record);
  });
}
export async function DELETE(request: Request, context: Context) {
  return handle(async () => {
    mutation(request);
    const kind = kindOf((await context.params).kind), db = await database(), user = await authenticate(db, request);
    const input = z.object({id: z.uuid(), version: z.number().int().positive()}).parse(await body(request));
    // Referenced projects/checklists must be detached deliberately rather than broadening summaries.
    await db.transaction(async tx=>{
      await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user.id]);
      if(kind==='projects'){await deleteProject(tx,user.id,input.id,input.version);return;}
      if(kind==='tasks')await removeTask(tx,user.id,input.id);
      const result = await tx.query(`DELETE FROM ${kind} WHERE owner_id=$1 AND id=$2 AND version=$3 RETURNING id`,[user.id,input.id,input.version]);
      if (!result.rows.length) throw new HttpError(409,'Запись изменена или недоступна');
      await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason='source_deleted',updated_at=now() WHERE owner_id=$1 AND source_kind=$2 AND source_id=$3 AND status IN ('pending','waiting_telegram')",[user.id,kind,input.id]);
    });
    if(kind==='projects')await scheduleOwner(db,user.id);
    return NextResponse.json({ok:true});
  });
}
