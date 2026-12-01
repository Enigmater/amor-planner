import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {reorderChecklists} from '../src/server/checklist-order';
test('order persists per account without changing checklist versions',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID();
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  const a=await save(db,owner,'checklists',{title:'A',reminder:'2027-01-01T09:00'}),b=await save(db,owner,'checklists',{title:'B',reminder:''}),foreign=await save(db,other,'checklists',{title:'Foreign',reminder:''});
  await reorderChecklists(db,owner,[b.id,a.id]);assert.deepEqual((await db.query<{checklist_order:string[]}>('SELECT checklist_order FROM users WHERE id=$1',[owner])).rows[0].checklist_order,[b.id,a.id]);
  assert.deepEqual((await db.query<{checklist_order:string[]}>('SELECT checklist_order FROM users WHERE id=$1',[other])).rows[0].checklist_order,[]);
  assert.equal((await db.query<{version:number}>('SELECT version FROM checklists WHERE id=$1',[a.id])).rows[0].version,a.version);
  await assert.rejects(reorderChecklists(db,owner,[a.id,foreign.id]),{status:409});
  await assert.rejects(reorderChecklists(db,owner,[a.id]),{status:409});
  await assert.rejects(reorderChecklists(db,owner,[a.id,a.id]),{status:400});
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
