import { NextResponse } from 'next/server';
import { z } from 'zod';
import { account, authenticate, revoke, sessionName } from '@/server/auth';
import { database } from '@/server/db';
import { body, handle, mutation } from '@/server/http';
import { HttpError } from '@/server/errors';
import {themeIds} from '@/lib/themes';

export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: {params: Promise<{action: string}>}) {
  return handle(async () => {
    mutation(request);
    const {action} = await context.params;
    const db = await database();
    if (action === 'preferences') {
      const user=await authenticate(db,request);
      const {theme}=z.object({theme:z.enum(themeIds)}).strict().parse(await body(request));
      await db.query('UPDATE users SET theme=$2 WHERE id=$1',[user.id,theme]);
      return NextResponse.json({theme});
    }
    if (action === 'logout') {
      await revoke(db, request);
      const response = NextResponse.json({ok: true});
      response.cookies.set(sessionName, '', {httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0});
      return response;
    }
    if (action !== 'login' && action !== 'register') throw new HttpError(404, 'Не найдено');
    const input = z.object({email: z.email().trim().toLowerCase().max(254), password: z.string().min(action === 'register' ? 12 : 1).max(128)}).parse(await body(request));
    const result = await account(db, input.email, input.password, action === 'register');
    const response = NextResponse.json({user: result.user});
    response.cookies.set(sessionName, result.token, {httpOnly: true, sameSite: 'lax', secure: process.env.APP_ORIGIN?.startsWith('https://') ?? false, path: '/', maxAge: 14 * 86400});
    return response;
  });
}
export async function GET(request: Request, context: {params: Promise<{action: string}>}) {
  return handle(async () => {
    if ((await context.params).action !== 'me') throw new HttpError(404, 'Не найдено');
    return NextResponse.json({user: await authenticate(await database(), request)}, {headers: {'Cache-Control': 'no-store'}});
  });
}
