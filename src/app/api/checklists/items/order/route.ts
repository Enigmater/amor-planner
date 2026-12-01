import {NextResponse} from 'next/server';
import {database} from '@/server/db';
import {authenticate} from '@/server/auth';
import {body,handle,mutation} from '@/server/http';
import {reorderItems} from '@/server/item-order';
export async function POST(request:Request){return handle(async()=>{
 mutation(request);const db=await database(),user=await authenticate(db,request),input=await body(request);
 await reorderItems(db,user.id,input.checklistId,input.ids);return NextResponse.json({ok:true});
});}
