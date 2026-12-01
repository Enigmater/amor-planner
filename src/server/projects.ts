import type {Queryable} from './db';
import {HttpError} from './errors';
export async function deleteProject(tx:Queryable,owner:string,id:string,version:number){
 const project=(await tx.query('SELECT id FROM projects WHERE owner_id=$1 AND id=$2 AND version=$3 FOR UPDATE',[owner,id,version])).rows[0];
 if(!project)throw new HttpError(409,'Проект изменён или недоступен. Обновите страницу');
 const tasks=(await tx.query<{id:string}>(`UPDATE tasks SET project_id=NULL,doc=jsonb_set(doc,'{projectId}','null'),version=version+1 WHERE owner_id=$1 AND project_id=$2 RETURNING id`,[owner,id])).rows;
 await tx.query(`UPDATE task_series SET template=jsonb_set(template,'{projectId}','null') WHERE owner_id=$1 AND template->>'projectId'=$2`,[owner,id]);
 const summaries=(await tx.query<{id:string}>(`UPDATE summaries SET doc=jsonb_set(doc,'{enabled}','false'),version=version+1 WHERE owner_id=$1 AND doc->>'projectId'=$2 RETURNING id`,[owner,id])).rows;
 for(const [kind,rows] of [['tasks',tasks],['summaries',summaries]] as const)for(const row of rows)await tx.query("UPDATE scheduled_jobs SET status='cancelled',reason='project_deleted',updated_at=now() WHERE owner_id=$1 AND source_kind=$2 AND source_id=$3 AND status IN ('pending','waiting_telegram','retry')",[owner,kind,row.id]);
 await tx.query('DELETE FROM projects WHERE owner_id=$1 AND id=$2',[owner,id]);
}
