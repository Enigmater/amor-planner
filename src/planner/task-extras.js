function taskQuickDate(days){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:currentUser.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const part=type=>parts.find(p=>p.type===type).value;
 const date=new Date(part('year')+'-'+part('month')+'-'+part('day')+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);
}
function quickDateButtons(){return '<div class="task-quick-dates" role="group" aria-label="Быстрый перенос срока">'+[[0,'Сегодня'],[1,'Завтра'],[7,'Через неделю']].map(([days,label])=>'<button type="button" class="outline" data-quick-days="'+days+'">'+label+'</button>').join('')+'</div>';}
async function updateTaskFields(id,patch,focusSelector){
 const record=records.tasks.get(id);if(!record||saving)return;
 saving=true;
 let message;
 const blocker=document.createElement('div');blocker.className='calendar-saving';blocker.setAttribute('role','status');blocker.textContent='Сохранение…';document.body.append(blocker);
 try{
  const updated=await api('records/tasks',{id:record.id,version:record.version,doc:{...documentOf(record),...patch}});
  records.tasks.set(id,updated);
  const task=data.tasks.find(t=>t.id===id);if(task)Object.assign(task,patch,{version:updated.version});
  if(patch.date&&view==='calendar'&&patch.date.slice(0,7)!==iso(month).slice(0,7)){month=new Date(patch.date+'T12:00:00');month.setDate(1);}
  message=patch.date?'Срок изменён':'Подзадачи сохранены';
 }catch(error){
  try{data=await loadWorkspace();}catch{}
  message='Не удалось сохранить: '+error.message;
 }finally{
  saving=false;blocker.remove();render();toast(message);
  if(calendarSelection===id&&!$('#modal').open)document.querySelector(focusSelector)?.focus({preventScroll:true});
 }
}
function setupOverviewExtras(task,panel){
 const dates=document.createElement('div');dates.className='overview-dates';dates.innerHTML='<span class="section-kicker">Перенести срок</span>'+quickDateButtons();
 panel.querySelector('dl').after(dates);
 dates.querySelectorAll('[data-quick-days]').forEach(button=>{
  button.disabled=saving;
  button.onclick=()=>{const date=taskQuickDate(Number(button.dataset.quickDays));if(date!==task.date)void updateTaskFields(task.id,{date},'.task-overview [data-quick-days="'+button.dataset.quickDays+'"]');};
 });
 if(task.type!=='task')return;
 const rows=task.subtasks||[];
 const section=document.createElement('section');section.className='task-subtasks overview-subtasks';
 section.innerHTML='<h3>Подзадачи <span>'+rows.filter(row=>row.done).length+' / '+rows.length+'</span></h3>'+(rows.length?rows.map(row=>'<label class="overview-subtask '+(row.done?'is-done':'')+'"><input type="checkbox" class="check" data-subtask-id="'+row.id+'" '+(row.done?'checked ':'')+(saving?'disabled ':'')+'><span>'+esc(row.title)+'</span></label>').join(''):'<p class="hint">Добавьте шаги выполнения в редакторе задачи.</p>');
 dates.after(section);
 section.querySelectorAll('[data-subtask-id]').forEach(input=>input.onchange=()=>{
  const subtasks=rows.map(row=>row.id===input.dataset.subtaskId?{...row,done:input.checked}:row);
  void updateTaskFields(task.id,{subtasks},'.task-overview [data-subtask-id="'+input.dataset.subtaskId+'"]');
 });
}
function setupTaskExtras(task){
 const dateInput=$('#task-date'),dates=document.createElement('div');dates.className='editor-quick-dates';dates.innerHTML=quickDateButtons();dateInput.closest('.two-col').after(dates);
 dates.querySelectorAll('[data-quick-days]').forEach(button=>button.onclick=()=>{dateInput.value=taskQuickDate(Number(button.dataset.quickDays));dateInput.dispatchEvent(new Event('change',{bubbles:true}));});
 const section=document.createElement('section');section.id='task-subtasks-editor';section.className='form-section task-subtasks';
 section.innerHTML='<h3>Подзадачи</h3><div class="subtask-editor-rows"></div><button type="button" class="outline" id="add-subtask">+ Добавить подзадачу</button><p class="hint">Выполнение подзадач не закрывает задачу автоматически.</p>';
 $('#task-notes').closest('label').after(section);
 function addRow(item={id:crypto.randomUUID(),title:'',done:false},focus=false){
  if(section.querySelectorAll('.subtask-editor-row').length>=100){toast('В задаче может быть до 100 подзадач');return;}
  const row=document.createElement('div');row.className='subtask-editor-row';row.dataset.subtaskId=item.id;
  row.innerHTML='<input type="checkbox" class="check" aria-label="Выполнить подзадачу" '+(item.done?'checked':'')+'><input type="text" class="subtask-title" maxlength="200" aria-label="Название подзадачи" placeholder="Что нужно сделать?"><button type="button" class="icon" aria-label="Удалить подзадачу">×</button>';
  row.querySelector('.subtask-title').value=item.title;
  row.querySelector('button').onclick=()=>{const target=row.nextElementSibling?.querySelector('.subtask-title')||row.previousElementSibling?.querySelector('.subtask-title')||$('#add-subtask');row.remove();target.focus();};
  row.querySelector('.subtask-title').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();if(event.target.value.trim())addRow(undefined,true);}};
  section.querySelector('.subtask-editor-rows').append(row);if(focus)row.querySelector('.subtask-title').focus();
 }
 (task.subtasks||[]).forEach(item=>addRow(item));
 $('#add-subtask').onclick=()=>addRow(undefined,true);
 const type=$('#task-type');const update=()=>section.hidden=type.value!=='task';type.addEventListener('change',update);update();
}
function readTaskSubtasks(){
 return [...document.querySelectorAll('#task-subtasks-editor .subtask-editor-row')].map(row=>({id:row.dataset.subtaskId,title:row.querySelector('.subtask-title').value.trim(),done:row.querySelector('input[type="checkbox"]').checked})).filter(row=>row.title);
}
