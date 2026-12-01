import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { HttpError } from './errors';

export function mutation(request: Request) {
  const origin = request.headers.get('origin');
  const expected = process.env.APP_ORIGIN || new URL(request.url).origin;
  if (origin !== expected) throw new HttpError(403, 'Недопустимый источник запроса');
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new HttpError(415, 'Ожидается JSON');
}
export async function body(request: Request) {
  const raw = await request.text();
  if (raw.length > 50000) throw new HttpError(413, 'Слишком большой запрос');
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Некорректный JSON'); }
}
export async function handle(fn: () => Promise<Response>) {
  try { return await fn(); } catch (error) {
    if (error instanceof HttpError) return NextResponse.json({error: error.message}, {status: error.status});
    if (error instanceof ZodError) return NextResponse.json({error: error.issues[0]?.message || 'Некорректные данные'}, {status: 400});
    if ((error as {code?:string})?.code === '23503') return NextResponse.json({error: 'Запись используется другими данными. Сначала измените связанные записи.'}, {status: 409});
    console.error('Request failed', error);
    return NextResponse.json({error: 'Внутренняя ошибка сервера'}, {status: 500});
  }
}
