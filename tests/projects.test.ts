import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../src/server/db';
import {save} from '../src/server/records';
import {deleteProject} from '../src/server/projects';
import {blankTask,blankSummary} from '../src/lib/model';
test('delete empty or populated project without losing tasks or broadening summaries',async()=>{
 const db=await openDatabase(process.env.TEST_DATABASE_URL),owner=randomUUID(),other=randomUUID();
 try{
  for(const id of [owner,other])await db.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,id+'@test.invalid','unused']);
  const empty=await save(db,owner,'projects',{title:'Empty'});
  await assert.rejects(db.transaction(tx=>deleteProject(tx,other,empty.id,empty.version)),{status:409});
  await assert.rejects(db.transaction(tx=>deleteProject(tx,owner,empty.id,empty.version+1)),{status:409});
  await db.transaction(tx=>deleteProject(tx,owner,empty.id,empty.version));
  assert.equal((await db.query('SELECT id FROM projects WHERE id=$1',[empty.id])).rows.length,0);
  const p=await save(db,owner,'projects',{title:'Populated'}),doc={...blankTask(),title:'Keep me',projectId:p.id,date:'2027-01-31'};doc.settings.repeat='month';
  const task=await save(db,owner,'tasks',doc),summary=await save(db,owner,'summaries',{...blankSummary(),projectId:p.id});
  await db.transaction(tx=>deleteProject(tx,owner,p.id,p.version));
  const kept=(await db.query<{doc:{projectId:string|null};project_id:string|null}>('SELECT doc,project_id FROM tasks WHERE id=$1',[task.id])).rows[0];assert.ok(kept);assert.equal(kept.doc.projectId,null);assert.equal(kept.project_id,null);
  const series=(await db.query<{template:{projectId:string|null}}>('SELECT template FROM task_series WHERE owner_id=$1',[owner])).rows[0];assert.equal(series.template.projectId,null);
  const paused=(await db.query<{doc:{enabled:boolean;projectId:string}}>('SELECT doc FROM summaries WHERE id=$1',[summary.id])).rows[0];assert.equal(paused.doc.enabled,false);assert.equal(paused.doc.projectId,p.id);
 }finally{await db.query('DELETE FROM users WHERE id IN ($1,$2)',[owner,other]);await db.close();}
});
