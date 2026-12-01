import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
test('retry of an inline item creation cannot duplicate the item',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID();
 try{
  await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[owner,owner+'@test.invalid','unused']);
  const list=await save(db,owner,'checklists',{title:'Inline',reminder:''}),key=randomUUID(),doc={title:'A',done:false,checklistId:list.id};
  const first=await save(db,owner,'items',doc,undefined,undefined,key),again=await save(db,owner,'items',{...doc,title:'Full title'},undefined,undefined,key);
  assert.equal(first.id,again.id);assert.equal((await db.query('SELECT id FROM items WHERE owner_id=$1',[owner])).rows.length,1);
  const updated=await save(db,owner,'items',{...doc,title:'Full title'},again.id,again.version);assert.equal(updated.version,first.version+1);
 }finally{await db.query('DELETE FROM users WHERE id=$1',[owner]);await db.close();}
});
