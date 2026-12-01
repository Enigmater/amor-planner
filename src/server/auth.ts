import { randomBytes,randomUUID,scrypt as rawScrypt,timingSafeEqual,createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type { Database,Queryable } from './db';
import type { User } from '../lib/model';
import { HttpError } from './errors';
const scrypt=promisify(rawScrypt);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export async function passwordHash(password:string){const salt=randomBytes(16).toString('hex');const key=await scrypt(password,salt,64) as Buffer;return `scrypt:${salt}:${key.toString('hex')}`}
async function passwordMatches(password:string,stored:string){const [,salt,key]=stored.split(':');if(!salt||!key)return false;const check=await scrypt(password,salt,64) as Buffer;const expected=Buffer.from(key,'hex');return expected.length===check.length&&timingSafeEqual(expected,check)}
export const sessionName='amor_session';
export async function newSession(db:Queryable,userId:string){const token=randomBytes(32).toString('base64url');await db.query('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval \'14 days\')',[hash(token),userId]);return token}
export async function authenticate(db:Queryable,request:Request):Promise<User>{
 const token=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(sessionName+'='))?.slice(sessionName.length+1);
 if(!token||token.length>100)throw new HttpError(401,'Войдите в аккаунт');
 const r=await db.query<User>('SELECT u.id,u.email,u.timezone,u.theme,COALESCE((SELECT display_name FROM telegram_links WHERE owner_id=u.id),u.email) AS "displayName" FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>now()',[hash(token)]);
 if(!r.rows[0])throw new HttpError(401,'Войдите в аккаунт');return r.rows[0];
}
export async function revoke(db:Queryable,request:Request){const token=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(sessionName+'='))?.slice(sessionName.length+1);if(token)await db.query('DELETE FROM sessions WHERE token_hash=$1',[hash(token)])}
export async function account(db:Database,email:string,password:string,register:boolean){
 // Persisted per-address limit; clients cannot bypass it by forging proxy headers.
 const key=hash(email);const attempts=await db.query<{count:number}>(`INSERT INTO auth_attempts(key,count,reset_at) VALUES($1,1,now()+interval '15 minutes') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN auth_attempts.reset_at<now() THEN 1 ELSE auth_attempts.count+1 END,reset_at=CASE WHEN auth_attempts.reset_at<now() THEN now()+interval '15 minutes' ELSE auth_attempts.reset_at END RETURNING count`,[key]);
 if(attempts.rows[0].count>15)throw new HttpError(429,'Слишком много попыток. Повторите через 15 минут');
 if(register){const password_hash=await passwordHash(password);return db.transaction(async tx=>{const id=randomUUID();try{await tx.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,email,password_hash])}catch(e){if((e as {code?:string}).code==='23505')throw new HttpError(409,'Не удалось зарегистрировать адрес. Если аккаунт уже существует, войдите');throw e}const token=await newSession(tx,id);return {token,user:{id,email,timezone:'Asia/Barnaul'}}})}
 const r=await db.query<User & {password_hash:string}>('SELECT id,email,timezone,password_hash FROM users WHERE email=$1',[email]);
 // Do expensive work even when the email is absent to avoid an obvious timing oracle.
 const valid=r.rows[0]?await passwordMatches(password,r.rows[0].password_hash):await passwordMatches(password,'scrypt:00000000000000000000000000000000:'+'00'.repeat(64));
 if(!valid)throw new HttpError(401,'Неверный email или пароль');const {id,timezone}=r.rows[0];return {token:await newSession(db,id),user:{id,email,timezone}};
}
