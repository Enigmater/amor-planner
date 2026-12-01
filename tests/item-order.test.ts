import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {orderedItems,reorderItems} from '../src/server/item-order';
test('item order is scoped to its checklist and preserves data and versions',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID();
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  const list=await save(db,owner,'checklists',{title:'List',reminder:''}),foreign=await save(db,other,'checklists',{title:'Foreign',reminder:''});
  const a=await save(db,owner,'items',{title:'A',done:true,checklistId:list.id}),b=await save(db,owner,'items',{title:'B',done:false,checklistId:list.id}),x=await save(db,other,'items',{title:'X',done:false,checklistId:foreign.id});
  await reorderItems(db,owner,list.id,[b.id,a.id]);assert.deepEqual((await orderedItems(db,owner,list.id)).map(r=>r.doc.title),['B','A']);
  assert.equal((await orderedItems(db,owner,list.id))[1].version,a.version);assert.equal((await orderedItems(db,owner,list.id))[1].doc.done,true);
  assert.equal((await db.query<{version:number}>('SELECT version FROM checklists WHERE id=$1',[list.id])).rows[0].version,list.version);
  await assert.rejects(reorderItems(db,other,list.id,[b.id,a.id]),{status:409});await assert.rejects(reorderItems(db,owner,list.id,[x.id,a.id]),{status:409});await assert.rejects(reorderItems(db,owner,list.id,[a.id,a.id]),{status:400});
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
