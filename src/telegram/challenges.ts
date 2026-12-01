import {createHash,randomBytes,randomUUID} from 'node:crypto';
import type {Database} from '../server/db';
import {HttpError} from '../server/errors';
import {newSession} from '../server/auth';
export const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
export async function challenge(db:Database,owner?:string){
 const start=randomBytes(24).toString('base64url'),browser=randomBytes(24).toString('base64url'),code=randomBytes(3).toString('hex').toUpperCase();
 await db.query(`INSERT INTO telegram_challenges(id,start_hash,browser_hash,purpose,owner_id,short_code,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')`,[randomUUID(),digest(start),digest(browser),owner?'link':'login',owner||null,code]);
 return {browser,start,code};
}
export async function confirm(db:Database,id:string,telegramId:string){
 return db.transaction(async tx=>{
  const row=(await tx.query<{id:string;purpose:string;owner_id:string|null;telegram_id:string;chat_id:string;display_name:string;confirmed:boolean}>('SELECT * FROM telegram_challenges WHERE id=$1 AND expires_at>now() AND NOT consumed FOR UPDATE',[id])).rows[0];
  if(!row||String(row.telegram_id)!==telegramId)throw new HttpError(400,'Ссылка истекла или недоступна');
  if(row.confirmed)return;
  await tx.query('LOCK TABLE telegram_links IN SHARE ROW EXCLUSIVE MODE');
  const existing=(await tx.query<{owner_id:string}>('SELECT owner_id FROM telegram_links WHERE telegram_id=$1',[telegramId])).rows[0];
  let owner=row.owner_id;
  if(row.purpose==='link'){
   if(existing&&existing.owner_id!==owner)throw new HttpError(409,'Этот Telegram уже связан с другим аккаунтом');
   const own=(await tx.query<{telegram_id:string}>('SELECT telegram_id FROM telegram_links WHERE owner_id=$1',[owner])).rows[0];
   if(own&&String(own.telegram_id)!==telegramId)throw new HttpError(409,'Сначала отключите прежний Telegram в аккаунте');
  }else{
   owner=existing?.owner_id||randomUUID();
   if(!existing)await tx.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[owner,`telegram-${telegramId}@telegram.invalid`,'disabled']);
  }
  await tx.query(`INSERT INTO telegram_links(owner_id,telegram_id,chat_id,display_name) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id) DO UPDATE SET chat_id=excluded.chat_id,display_name=excluded.display_name,status='active'`,[owner,telegramId,row.chat_id,row.display_name]);
  await tx.query("UPDATE scheduled_jobs SET status='pending',reason=NULL WHERE owner_id=$1 AND status='cancelled' AND reason='telegram_disconnected' AND due_at>now()",[owner]);
  await tx.query('UPDATE telegram_challenges SET confirmed=true,owner_id=$2 WHERE id=$1',[id,owner]);
 });
}
export async function pollChallenge(db:Database,browser:string){
 return db.transaction(async tx=>{
  const row=(await tx.query<{id:string;owner_id:string;purpose:string;confirmed:boolean}>('SELECT id,owner_id,purpose,confirmed FROM telegram_challenges WHERE browser_hash=$1 AND expires_at>now() AND NOT consumed FOR UPDATE',[digest(browser)])).rows[0];
  if(!row)throw new HttpError(410,'Время входа истекло. Попробуйте ещё раз');
  if(!row.confirmed)return {confirmed:false};
  await tx.query('UPDATE telegram_challenges SET consumed=true WHERE id=$1',[row.id]);
  return {confirmed:true,token:row.purpose==='login'?await newSession(tx,row.owner_id):undefined};
 });
}
