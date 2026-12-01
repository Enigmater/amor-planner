let calendarSelection=null,calendarDrag=null,calendarSuppressClickUntil=0;
function showCalendarTask(id){calendarSelection=id;renderCalendarDetails(true);}
function renderCalendarDetails(focus=false){
 document.querySelector('.task-overview')?.remove();
 for(const button of document.querySelectorAll('.event'))button.setAttribute('aria-pressed',String(Number(button.dataset.task)===calendarSelection));
 const task=data.tasks.find(t=>t.id===calendarSelection),aside=document.querySelector('.calendar-layout .side-panel');if(view!=='calendar'||!task||!aside)return;
 const repeat={none:'Не повторяется',day:'Каждый день',week:'Каждую неделю',month:'Каждый месяц',year:'Каждый год',custom:'Каждые '+(task.interval||1)+' '+({day:'дн.',week:'нед.',month:'мес.',year:'лет'}[task.unit]||'дн.')};
 const offsets={at:'В назначенное время',hour:'За час',day:'За день',week:'За неделю',month:'За месяц'},reminders=(task.offsets||[]).map(o=>offsets[o]);if(task.customOffset)reminders.push('За '+task.customOffset+' дн.');if(task.after)reminders.push('После срока: '+({hour:'каждый час',day:'каждый день',week:'каждую неделю'}[task.afterEvery]||'каждый день'));
 const panel=document.createElement('section');panel.className='card task-overview';panel.tabIndex=-1;panel.setAttribute('aria-label','Сводка по записи');
 panel.innerHTML='<div class="overview-head"><span class="section-kicker">'+(task.type==='reminder'?'НАПОМИНАНИЕ':'ЗАДАЧА')+'</span><button type="button" class="icon" id="close-overview" aria-label="Закрыть сводку">×</button></div><h2>'+esc(task.title)+'</h2><dl><dt>Когда</dt><dd>'+esc(task.date?new Date(task.date+'T12:00:00').toLocaleDateString('ru',{day:'numeric',month:'long',year:'numeric'}):'Без даты')+(task.time?' · '+esc(task.time):'')+'</dd><dt>Проект</dt><dd>'+esc(task.project||'Без проекта')+'</dd><dt>Статус</dt><dd>'+esc(task.done?'Выполнено':task.date&&task.date<iso(today)?'Просрочено':'Запланировано')+'</dd><dt>Повторение</dt><dd>'+esc(repeat[task.repeat]||repeat.none)+'</dd><dt>Уведомления</dt><dd>'+esc(reminders.join(', ')||'Не настроены')+'</dd></dl>'+(task.notes?'<p class="overview-notes">'+esc(task.notes)+'</p>':'')+'<button type="button" class="primary" id="edit-calendar-task">Редактировать</button>';
 aside.prepend(panel);
 setupOverviewExtras(task,panel);
 const complete=document.createElement('button');complete.type='button';complete.id='complete-calendar-task';complete.className='primary overview-complete';
 complete.textContent=saving?'Сохранение…':task.done?'Вернуть в работу':task.type==='reminder'?'Подтвердить выполнение':'Отметить выполненной';complete.disabled=saving;
 complete.onclick=()=>void toggleCalendarTask(task.id);
 const edit=$('#edit-calendar-task');edit.className='overview-edit';edit.before(complete);
 $('#close-overview').onclick=()=>{const id=calendarSelection;calendarSelection=null;renderCalendarDetails();document.querySelector('.event[data-task="'+id+'"]')?.focus({preventScroll:true});};
 $('#edit-calendar-task').onclick=()=>openTask(task.id);
 if(focus)panel.focus({preventScroll:true});
}
async function toggleCalendarTask(id){
 const task=data.tasks.find(t=>t.id===id);if(!task||saving)return;
 task.done=!task.done;
 const pending=persistToServer();renderCalendarDetails();
 await pending;
 if(calendarSelection===id){renderCalendarDetails();if(!$('#modal').open)$('#complete-calendar-task')?.focus({preventScroll:true});}
}
async function moveCalendarTask(id,date){
 const task=data.tasks.find(t=>t.id===id),record=records.tasks.get(id);if(!task||!record||task.date===date||saving)return;
 const previous=task.date;saving=true;task.date=date;
 const status=document.createElement('div');status.className='calendar-saving';status.setAttribute('role','status');status.textContent='Сохраняется новая дата…';document.body.append(status);render();
 try{const result=await api('records/tasks',{id:record.id,version:record.version,doc:{...documentOf(record),date}});records.tasks.set(id,result);toast('Дата изменена');}
 catch(error){task.date=previous;try{data=await loadWorkspace();}catch{}toast('Не удалось изменить дату: '+error.message);}
 finally{saving=false;status.remove();render();}
}
function finishCalendarDrag(commit){
 const drag=calendarDrag;if(!drag)return;calendarDrag=null;cancelAnimationFrame(drag.frame);drag.ghost?.remove();drag.button.classList.remove('is-event-dragging');document.body.classList.remove('calendar-dragging');
 document.querySelectorAll('.calendar-drop-target').forEach(e=>e.classList.remove('calendar-drop-target'));
 if(drag.parent.hasPointerCapture(drag.pointerId))drag.parent.releasePointerCapture(drag.pointerId);
 if(drag.active){calendarSuppressClickUntil=performance.now()+500;if(commit&&drag.target)void moveCalendarTask(drag.id,drag.target);}
}
function calendarDragFrame(){
 const drag=calendarDrag;if(!drag?.active)return;
 drag.ghost.style.transform=`translate(${drag.x-drag.startX}px,${drag.y-drag.startY}px)`;
 if(drag.y<60)scrollBy(0,-12);else if(drag.y>innerHeight-60)scrollBy(0,12);
 const day=document.elementFromPoint(drag.x,drag.y)?.closest('.day[data-day]');
 document.querySelectorAll('.calendar-drop-target').forEach(e=>{if(e!==day)e.classList.remove('calendar-drop-target');});
 day?.classList.add('calendar-drop-target');drag.target=day?.dataset.day||null;drag.frame=requestAnimationFrame(calendarDragFrame);
}
function bindCalendarDrag(){
 for(const button of document.querySelectorAll('.event')){
  button.title+=' · Перетащите на другой день';
  button.onpointerdown=event=>{if(event.button!==0||saving||calendarDrag)return;const parent=document.querySelector('#calendar-body');calendarDrag={button,parent,id:Number(button.dataset.task),pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,active:false,rect:button.getBoundingClientRect()};parent.setPointerCapture(event.pointerId);};
 }
}
addEventListener('pointermove',event=>{
 const drag=calendarDrag;if(!drag||event.pointerId!==drag.pointerId)return;drag.x=event.clientX;drag.y=event.clientY;
 if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>7){drag.active=true;const ghost=drag.button.cloneNode(true);ghost.removeAttribute('data-task');ghost.classList.add('calendar-drag-preview');ghost.style.cssText+=`;position:fixed;left:${drag.rect.left}px;top:${drag.rect.top}px;width:${Math.max(100,drag.rect.width)}px;z-index:1000;pointer-events:none`;ghost.setAttribute('aria-hidden','true');document.body.append(ghost);drag.ghost=ghost;drag.button.classList.add('is-event-dragging');document.body.classList.add('calendar-dragging');calendarDragFrame();}
 if(drag.active)event.preventDefault();
});
addEventListener('pointerup',event=>{if(calendarDrag?.pointerId===event.pointerId){const {active,id}=calendarDrag;calendarDrag.x=event.clientX;calendarDrag.y=event.clientY;calendarDrag.target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.day[data-day]')?.dataset.day||null;finishCalendarDrag(true);if(!active){calendarSuppressClickUntil=performance.now()+100;showCalendarTask(id);}}});
addEventListener('pointercancel',event=>{if(calendarDrag?.pointerId===event.pointerId)finishCalendarDrag(false);});
addEventListener('blur',()=>finishCalendarDrag(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&calendarDrag){event.preventDefault();finishCalendarDrag(false);}else if(event.key==='Escape'&&calendarSelection&&$('#drawer').hidden&&!$('#modal').open){$('#close-overview')?.click();}});
document.addEventListener('click',event=>{if(performance.now()<calendarSuppressClickUntil&&event.target.closest('.event,[data-new-date],#calendar-body')){event.preventDefault();event.stopImmediatePropagation();}},true);
