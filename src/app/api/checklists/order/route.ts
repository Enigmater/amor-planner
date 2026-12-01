import {NextResponse} from 'next/server';
import {database} from '@/server/db';
import {authenticate} from '@/server/auth';
import {body,handle,mutation} from '@/server/http';
import {reorderChecklists} from '@/server/checklist-order';
export async function POST(request:Request){return handle(async()=>{
 mutation(request);const db=await database(),user=await authenticate(db,request),input=await body(request);
 await reorderChecklists(db,user.id,input.ids);return NextResponse.json({ok:true});
});}
