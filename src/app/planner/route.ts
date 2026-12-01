import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { authenticate } from '@/server/auth';
import { database } from '@/server/db';
import { HttpError } from '@/server/errors';
import {themeIds,type Theme} from '@/lib/themes';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 let theme:Theme='graphite';
 try{theme=(await authenticate(await database(),request)).theme||'graphite';}catch(error){
  if(error instanceof HttpError&&error.status===401)return Response.redirect(new URL('/',process.env.APP_ORIGIN||request.url));
  throw error;
 }
 const html=await readFile(resolve(process.cwd(),'src/generated/planner.html'),'utf8');
 return new Response(html.replace('<html lang="ru">',`<html lang="ru" data-theme="${themeIds.includes(theme)?theme:'graphite'}">`),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
}
