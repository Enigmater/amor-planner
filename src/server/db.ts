import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
export interface Queryable { query<T=Record<string,unknown>>(sql:string,params?:unknown[]):Promise<{rows:T[]}> }
export interface Database extends Queryable { transaction<T>(fn:(db:Queryable)=>Promise<T>):Promise<T>; close():Promise<void> }
export async function openDatabase(url?:string,dir?:string):Promise<Database>{
  let db:Database;
  if(url){
    const pool=new pg.Pool({connectionString:url,max:8});
    db={query:async<T>(sql:string,params?:unknown[])=>({rows:(await pool.query(sql,params)).rows as T[]}),
      transaction:async fn=>{const client=await pool.connect();try{await client.query('BEGIN');const result=await fn({query:async<T>(sql:string,params?:unknown[])=>({rows:(await client.query(sql,params)).rows as T[]})});await client.query('COMMIT');return result}catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}},close:()=>pool.end()};
  }else{
    const lite=await PGlite.create(dir);
    db={query:async<T>(sql:string,params?:unknown[])=>({rows:(await lite.query(sql,params)).rows as T[]}),
      transaction:fn=>lite.transaction(tx=>fn({query:async<T>(sql:string,params?:unknown[])=>({rows:(await tx.query(sql,params)).rows as T[]})})),close:()=>lite.close()};
  }
  try{await db.transaction(async tx=>{
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    await tx.query('LOCK TABLE schema_migrations IN EXCLUSIVE MODE');
    for(const file of (await readdir(resolve(process.cwd(),'migrations'))).filter(f=>/^\d+_.*\.sql$/.test(f)).sort()){
      const version=Number(file.split('_')[0]);
      if((await tx.query('SELECT version FROM schema_migrations WHERE version=$1',[version])).rows.length)continue;
      const sql=await readFile(resolve(process.cwd(),'migrations',file),'utf8');
      for(const statement of sql.split(';').filter(s=>s.trim()))await tx.query(statement);
      await tx.query('INSERT INTO schema_migrations(version) VALUES($1) ON CONFLICT DO NOTHING',[version]);
    }
  })}catch(e){await db.close();throw e}
  return db;
}
const globals=globalThis as typeof globalThis & {amorDatabase?:Promise<Database>};
export function database(){
  if(process.env.NODE_ENV==='production'&&!process.env.DATABASE_URL&&process.env.AMOR_LOCAL_PREVIEW!=='1')throw new Error('Production requires DATABASE_URL');
  globals.amorDatabase??=openDatabase(process.env.DATABASE_URL,resolve(process.env.AMOR_DATA_DIR||'.data/postgres'));
  return globals.amorDatabase;
}
