import {NextResponse} from 'next/server';
import {database} from '@/server/db';
import {authenticate} from '@/server/auth';
import {handle} from '@/server/http';
import {scheduleOwner} from '@/server/scheduler';
export const dynamic='force-dynamic';
export async function GET(request:Request){return handle(async()=>{
 const db=await database(),user=await authenticate(db,request);await scheduleOwner(db,user.id);
 const jobs=await db.query("SELECT source_kind,source_id,due_at,status,reason FROM scheduled_jobs WHERE owner_id=$1 ORDER BY CASE status WHEN 'waiting_telegram' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,due_at ASC LIMIT 50",[user.id]);
 const link=(await db.query<{status:string}>('SELECT status FROM telegram_links WHERE owner_id=$1',[user.id])).rows[0];
 return NextResponse.json({telegramConnected:link?.status==='active',jobs:jobs.rows},{headers:{'Cache-Control':'no-store'}});
});}
