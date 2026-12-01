import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/server/db';
import { account, authenticate, revoke } from '../src/server/auth';
import { save } from '../src/server/records';
import { blankTask } from '../src/lib/model';
import { mutation } from '../src/server/http';
test('accounts, isolation, revocation and stale edits',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL);
 try{
  const a=await account(db,'a@example.com','strong-password-one',true),b=await account(db,'b@example.com','strong-password-two',true);
  const request=new Request('http://localhost',{headers:{cookie:'amor_session='+a.token}});
  assert.equal((await authenticate(db,request)).id,a.user.id);
  await assert.rejects(account(db,'a@example.com','incorrect',false),{status:401});
  assert.equal((await account(db,'a@example.com','strong-password-one',false)).user.id,a.user.id);
  const project=await save(db,a.user.id,'projects',{title:'Private'});
  const task=await save(db,a.user.id,'tasks',{...blankTask(),title:'Private task',projectId:project.id});
  await assert.rejects(save(db,b.user.id,'tasks',{...blankTask(),title:'Cross reference',projectId:project.id}),{status:400});
  await assert.rejects(save(db,b.user.id,'tasks',{...blankTask(),title:'Hijack'},task.id,task.version),{status:409});
  assert.equal((await db.query('SELECT id FROM tasks WHERE owner_id=$1',[b.user.id])).rows.length,0);
  await save(db,a.user.id,'tasks',{...blankTask(),title:'Updated'},task.id,task.version);
  await assert.rejects(save(db,a.user.id,'tasks',{...blankTask(),title:'Stale'},task.id,task.version),{status:409});
  await revoke(db,request);await assert.rejects(authenticate(db,request),{status:401});
 }finally{await db.close();}
});
test('CSRF rejects foreign and missing origins',()=>{
 assert.throws(()=>mutation(new Request('http://localhost/api',{headers:{origin:'http://evil.test','content-type':'application/json'}})),{status:403});
 assert.throws(()=>mutation(new Request('http://localhost/api')),{status:403});
 mutation(new Request('http://localhost/api',{headers:{origin:'http://localhost','content-type':'application/json'}}));
});
