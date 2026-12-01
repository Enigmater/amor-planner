import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {schemas,blankTask,type Docs} from '../src/lib/model';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {scheduleOwner} from '../src/server/scheduler';

test('subtask validation accepts legacy tasks and rejects malformed, duplicate or excessive items',()=>{
 const task={...blankTask(),title:'Task'},item={id:randomUUID(),title:' Step ',done:false};
 assert.equal(schemas.tasks.parse(task).subtasks,undefined);
 assert.equal(schemas.tasks.parse({...task,subtasks:[item]}).subtasks?.[0].title,'Step');
 for(const subtasks of [[{...item,id:'bad'}],[{...item,title:' '}],[{...item,done:'yes'}],[item,item],Array.from({length:101},()=>({...item,id:randomUUID()}))])assert.equal(schemas.tasks.safeParse({...task,subtasks}).success,false);
});

test('subtasks survive task edits and deadline changes, enforce ownership and version, and reschedule reminders',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID();
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  const project=await save(db,owner,'projects',{title:'Work'});
  const doc:Docs['tasks']={...blankTask(),title:'Presentation',date:'2030-01-31',time:'15:27',notes:'Keep notes',projectId:project.id,subtasks:[{id:randomUUID(),title:'Data',done:false},{id:randomUUID(),title:'Slides',done:false}]};
  doc.settings.offsets=['day','at'];
  const created=await save(db,owner,'tasks',doc);
  await scheduleOwner(db,owner,new Date('2030-01-01T00:00:00Z'),'2030-02-10');
  const checked={...doc,subtasks:doc.subtasks!.map((s,i)=>({...s,done:i===0}))};
  const updated=await save(db,owner,'tasks',checked,created.id,created.version);
  assert.equal(schemas.tasks.parse(updated).done,false);
  await assert.rejects(save(db,other,'tasks',checked,created.id,updated.version));
  await assert.rejects(save(db,owner,'tasks',doc,created.id,created.version),{status:409});
  const moved=await save(db,owner,'tasks',{...checked,date:'2030-02-01'},created.id,updated.version);
  await scheduleOwner(db,owner,new Date('2030-01-01T00:00:00Z'),'2030-02-10');
  const stored=(await db.query<{doc:Docs['tasks']}>('SELECT doc FROM tasks WHERE owner_id=$1 AND id=$2',[owner,created.id])).rows[0].doc;
  assert.deepEqual(stored,{...checked,date:'2030-02-01'});
  const jobs=(await db.query<{source_version:number;status:string}>('SELECT source_version,status FROM scheduled_jobs WHERE source_id=$1',[created.id])).rows;
  assert.ok(jobs.some(j=>j.source_version===moved.version&&j.status==='pending'));
  assert.ok(jobs.filter(j=>j.source_version!==moved.version).every(j=>j.status==='cancelled'));
  await save(db,owner,'tasks',{...stored,done:true},created.id,moved.version);
  const done=(await db.query<{doc:Docs['tasks']}>('SELECT doc FROM tasks WHERE id=$1',[created.id])).rows[0].doc;
  assert.deepEqual(done.subtasks,checked.subtasks);
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});

test('new calendar and completion occurrences start with unchecked subtasks',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID();
 try{
  await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[owner,owner+'@test.invalid','unused']);
  for(const mode of ['calendar','completion'] as const){
   const doc:Docs['tasks']={...blankTask(),title:mode,date:'2030-01-31',subtasks:[{id:randomUUID(),title:'First',done:true}]};doc.settings.repeat='month';doc.settings.mode=mode;
   const first=await save(db,owner,'tasks',doc);
   if(mode==='calendar')await scheduleOwner(db,owner,new Date('2030-01-01T00:00:00Z'),'2030-02-28');
   else await save(db,owner,'tasks',{...doc,done:true},first.id,first.version);
   const rows=(await db.query<{id:string;doc:Docs['tasks']}>('SELECT id,doc FROM tasks WHERE owner_id=$1 AND doc->>\'title\'=$2',[owner,mode])).rows;
   const next=rows.find(row=>row.id!==first.id);assert.ok(next);assert.equal(next.doc.done,false);assert.deepEqual(next.doc.subtasks,doc.subtasks!.map(s=>({...s,done:false})));
  }
 }finally{await db.query('DELETE FROM users WHERE id=$1',[owner]);await db.close();}
});
