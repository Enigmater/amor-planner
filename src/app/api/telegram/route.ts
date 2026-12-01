import {NextResponse} from 'next/server';
import {database} from '@/server/db';
import {authenticate,sessionName} from '@/server/auth';
import {body,handle,mutation} from '@/server/http';
import {HttpError} from '@/server/errors';
import {challenge,pollChallenge} from '@/telegram/challenges';
const cookieName='amor_telegram_challenge';
const secure=()=>process.env.APP_ORIGIN?.startsWith('https://')??false;
export const dynamic='force-dynamic';
export async function POST(request:Request){return handle(async()=>{
 mutation(request);const input=await body(request),db=await database();
 if(input.action==='disconnect'){
  const user=await authenticate(db,request);
  if(user.email.endsWith('@telegram.invalid'))throw new HttpError(409,'Это единственный способ входа. Telegram должен оставаться подключённым');
  await db.transaction(async tx=>{
   await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user.id]);
   await tx.query('DELETE FROM telegram_links WHERE owner_id=$1',[user.id]);
   await tx.query('DELETE FROM telegram_challenges WHERE owner_id=$1',[user.id]);
   await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason='telegram_disconnected' WHERE owner_id=$1 AND status IN ('pending','waiting_telegram','retry')",[user.id]);
  });return NextResponse.json({ok:true});
 }
 if(!['link','login'].includes(input.action))throw new HttpError(400,'Неизвестное действие');
 if(!process.env.TELEGRAM_BOT_TOKEN||!process.env.TELEGRAM_BOT_USERNAME)throw new HttpError(503,'Бот пока не настроен');
 const user=input.action==='link'?await authenticate(db,request):null;
 const result=await challenge(db,user?.id);
 const response=NextResponse.json({url:`https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${result.start}`,code:result.code});
 response.cookies.set(cookieName,result.browser,{httpOnly:true,sameSite:'strict',secure:secure(),path:'/api/telegram',maxAge:600});return response;
});}
export async function GET(request:Request){return handle(async()=>{
 const db=await database();
 if(new URL(request.url).searchParams.get('poll')==='1'){
  const browser=request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  if(!browser)throw new HttpError(410,'Время входа истекло');
  const result=await pollChallenge(db,browser),response=NextResponse.json({confirmed:result.confirmed},{headers:{'Cache-Control':'no-store'}});
  if(result.confirmed){response.cookies.set(cookieName,'',{path:'/api/telegram',maxAge:0});if(result.token)response.cookies.set(sessionName,result.token,{httpOnly:true,sameSite:'lax',secure:secure(),path:'/',maxAge:14*86400});}
  return response;
 }
 const user=await authenticate(db,request),link=(await db.query<{display_name:string;status:string}>('SELECT display_name,status FROM telegram_links WHERE owner_id=$1',[user.id])).rows[0];
 return NextResponse.json({configured:!!process.env.TELEGRAM_BOT_TOKEN,connected:link?.status==='active',name:link?.display_name,status:link?.status||'disconnected'},{headers:{'Cache-Control':'no-store'}});
});}
