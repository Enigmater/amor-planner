(async()=>{
const themeOptions=[{id:'light',name:'Светлая',mode:'light'},{id:'sage',name:'Шалфей',mode:'light'},{id:'graphite',name:'Графит',mode:'dark'},{id:'twilight',name:'Сумерки',mode:'dark'}];
function applyTheme(id){
 const theme=themeOptions.find(t=>t.id===id)||themeOptions[2];
 document.documentElement.dataset.theme=theme.id;
 const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
function themePicker(){
 return '<fieldset class="theme-picker"><legend>Цветовая схема</legend>'+[['light','Светлые'],['dark','Тёмные']].map(([mode,label])=>'<p class="theme-group-label">'+label+'</p><div class="theme-options">'+themeOptions.filter(t=>t.mode===mode).map(t=>'<label class="theme-option"><input type="radio" name="theme" value="'+t.id+'" '+((currentUser.theme||'graphite')===t.id?'checked':'')+'><span class="theme-preview" data-theme="'+t.id+'" aria-hidden="true"><span class="theme-preview-sidebar"></span><span class="theme-preview-content"><i></i><i></i><i></i></span></span><span class="theme-option-name">'+t.name+'</span></label>').join('')+'</div>').join('')+'<p id="theme-save-status" role="status" aria-live="polite"></p></fieldset>';
}
function bindThemePicker(){
 for(const radio of document.querySelectorAll('input[name=theme]'))radio.onchange=async()=>{
  const previous=currentUser.theme||'graphite',next=radio.value,radios=[...document.querySelectorAll('input[name=theme]')],status=$('#theme-save-status');
  radios.forEach(r=>r.disabled=true);applyTheme(next);status.textContent='Сохраняется…';
  try{const result=await api('auth/preferences',{theme:next});currentUser.theme=result.theme;status.textContent='Тема сохранена';}
  catch(error){applyTheme(previous);radios.forEach(r=>r.checked=r.value===previous);status.textContent='Не удалось сохранить тему: '+error.message;}
  finally{radios.forEach(r=>r.disabled=false);}
 };
}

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

let clockPicker=null;
const clockPad=n=>String(n).padStart(2,'0');
function closeClock(focus=false){const state=clockPicker;if(!state)return;clockPicker=null;state.panel.remove();state.input.setAttribute('aria-expanded','false');if(focus&&state.input.isConnected)state.input.focus({preventScroll:true});}
function positionClock(){
 const state=clockPicker;if(!state)return;if(!state.input.isConnected){closeClock();return;}
 const r=state.input.getBoundingClientRect(),height=state.panel.offsetHeight,width=state.panel.offsetWidth,bottom=window.visualViewport?visualViewport.offsetTop+visualViewport.height:innerHeight;
 state.panel.style.left=Math.max(8,Math.min(innerWidth-width-8,r.right-width))+'px';state.panel.style.top=Math.max(8,r.bottom+8+height>bottom-8?r.top-height-8:r.bottom+8)+'px';
}
function paintClock(){
 const state=clockPicker;if(!state)return;const {panel,phase,hour,minute}=state;
 panel.querySelector('[data-clock-phase=hour]').textContent=clockPad(hour);panel.querySelector('[data-clock-phase=minute]').textContent=clockPad(minute);
 for(const button of panel.querySelectorAll('[data-clock-phase]'))button.setAttribute('aria-pressed',String(button.dataset.clockPhase===phase));
 panel.querySelector('.clock-help').textContent=phase==='hour'?'Выберите час · 24-часовой формат':'Выберите минуты · стрелки меняют по одной';
 const face=panel.querySelector('.clock-face');face.setAttribute('aria-label',phase==='hour'?'Часы':'Минуты');face.setAttribute('aria-valuemin','0');face.setAttribute('aria-valuemax',phase==='hour'?'23':'59');face.setAttribute('aria-valuenow',String(phase==='hour'?hour:minute));
 face.querySelectorAll('button').forEach(b=>b.remove());
 const values=phase==='hour'?Array.from({length:24},(_,i)=>i):Array.from({length:12},(_,i)=>i*5);
 for(const value of values){const inner=phase==='hour'&&(value===0||value>12),angle=(phase==='hour'?value%12:value/5)*Math.PI/6,radius=inner?64:96,button=document.createElement('button');button.type='button';button.className='clock-number';button.textContent=phase==='minute'||value===0?clockPad(value):String(value);button.dataset.clockValue=value;button.style.left=(120+Math.sin(angle)*radius)+'px';button.style.top=(120-Math.cos(angle)*radius)+'px';button.setAttribute('aria-label',(phase==='hour'?'Час ':'Минуты ')+clockPad(value));button.setAttribute('aria-pressed',String(value===(phase==='hour'?hour:minute)));button.onclick=()=>{if(phase==='hour'){state.hour=value;state.phase='minute';}else state.minute=value;paintClock();face.focus({preventScroll:true});};face.append(button);}
 const hand=face.querySelector('.clock-hand'),inner=phase==='hour'&&(hour===0||hour>12);hand.style.height=(inner?64:96)+'px';hand.style.transform='translate(-50%,-100%) rotate('+(phase==='hour'?hour%12*30:minute*6)+'deg)';
}
function applyClock(){const state=clockPicker;if(!state)return;state.input.value=clockPad(state.hour)+':'+clockPad(state.minute);state.input.dispatchEvent(new Event('input',{bubbles:true}));state.input.dispatchEvent(new Event('change',{bubbles:true}));closeClock(true);}
function openClock(input){
 if(clockPicker?.input===input)return;closeClock();
 const valid=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(input.value),panel=document.createElement('section');panel.className='clock-picker';panel.setAttribute('aria-label','Выбор времени');
 panel.innerHTML='<div class="clock-heading"><span>Время</span><button type="button" class="icon clock-close" aria-label="Закрыть часы">×</button></div><div class="clock-digital"><button type="button" data-clock-phase="hour" aria-label="Выбрать часы"></button><span>:</span><button type="button" data-clock-phase="minute" aria-label="Выбрать минуты"></button></div><p class="clock-help"></p><div class="clock-face" role="slider" tabindex="0"><span class="clock-hand" aria-hidden="true"></span><span class="clock-center" aria-hidden="true"></span></div><div class="clock-actions">'+(!input.required?'<button type="button" class="text-link clock-clear">Без времени</button>':'')+'<button type="button" class="primary clock-apply">Готово</button></div>';
 const modal=document.querySelector('dialog[open]');(modal||document.body).append(panel);clockPicker={input,panel,hour:valid?Number(valid[1]):9,minute:valid?Number(valid[2]):0,phase:'hour'};input.setAttribute('aria-expanded','true');
 for(const button of panel.querySelectorAll('[data-clock-phase]'))button.onclick=()=>{clockPicker.phase=button.dataset.clockPhase;paintClock();};
 panel.querySelector('.clock-close').onclick=()=>closeClock(true);panel.querySelector('.clock-apply').onclick=applyClock;
 const clear=panel.querySelector('.clock-clear');if(clear)clear.onclick=()=>{input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));closeClock(true);};
 const face=panel.querySelector('.clock-face');
 const point=event=>{const state=clockPicker;if(!state)return;const r=face.getBoundingClientRect(),x=(event.clientX-r.left)*240/r.width-120,y=(event.clientY-r.top)*240/r.height-120,turn=(Math.atan2(x,-y)+Math.PI*2)%(Math.PI*2);if(state.phase==='minute')state.minute=Math.round(turn*60/(Math.PI*2))%60;else{const hour=Math.round(turn*12/(Math.PI*2))%12;state.hour=Math.hypot(x,y)<80?(hour===0?0:hour+12):(hour===0?12:hour);}paintClock();};
 face.onpointerdown=event=>{if(event.button!==0||event.target.closest('button'))return;event.preventDefault();face.setPointerCapture(event.pointerId);point(event);};
 face.onpointermove=event=>{if(face.hasPointerCapture(event.pointerId))point(event);};
 face.onpointerup=event=>{if(!face.hasPointerCapture(event.pointerId))return;point(event);face.releasePointerCapture(event.pointerId);if(clockPicker.phase==='hour'){clockPicker.phase='minute';paintClock();}face.focus({preventScroll:true});};
 face.onkeydown=event=>{const state=clockPicker;if(!state)return;const key=event.key;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(key)){event.preventDefault();const max=state.phase==='hour'?24:60,current=state[state.phase];state[state.phase]=key==='Home'?0:key==='End'?max-1:(current+(['ArrowUp','ArrowRight'].includes(key)?1:max-1))%max;paintClock();}else if(key==='Enter'){event.preventDefault();if(state.phase==='hour'){state.phase='minute';paintClock();}else applyClock();}};
 paintClock();positionClock();panel.querySelector('[data-clock-phase=hour]').focus({preventScroll:true});
}
function installClockInputs(){
 for(const input of document.querySelectorAll('input[type=time]')){
  input.type='text';input.classList.add('clock-input');input.inputMode='numeric';input.pattern='(?:[01][0-9]|2[0-3]):[0-5][0-9]';input.maxLength=5;input.placeholder='ЧЧ:ММ';input.setAttribute('aria-expanded','false');
  const wrap=document.createElement('div');wrap.className='time-field';input.before(wrap);wrap.append(input);
  const button=document.createElement('button');button.type='button';button.className='time-open';button.setAttribute('aria-label','Выбрать время на часах');button.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>';button.onclick=()=>openClock(input);wrap.append(button);input.addEventListener('click',()=>openClock(input));input.addEventListener('keydown',event=>{if(event.key==='ArrowDown'&&event.altKey){event.preventDefault();openClock(input);}});
 }
 if(clockPicker&&!clockPicker.input.isConnected)closeClock();
}
new MutationObserver(installClockInputs).observe(document.body,{childList:true,subtree:true});installClockInputs();
document.addEventListener('pointerdown',event=>{if(clockPicker&&!clockPicker.panel.contains(event.target)&&!clockPicker.input.parentElement.contains(event.target))closeClock();},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&clockPicker){event.preventDefault();event.stopImmediatePropagation();closeClock(true);}},true);
document.addEventListener('focusin',event=>{if(clockPicker&&!clockPicker.panel.contains(event.target)&&!clockPicker.input.parentElement.contains(event.target))closeClock();});
addEventListener('resize',positionClock);addEventListener('scroll',positionClock,true);window.visualViewport?.addEventListener('resize',positionClock);

let floatingCreateMenu=null;
function closeFloatingCreate(restoreFocus=false){
 if(!floatingCreateMenu)return;floatingCreateMenu.remove();floatingCreateMenu=null;
 const trigger=document.getElementById('floating-create-open');trigger.setAttribute('aria-expanded','false');if(restoreFocus)trigger.focus({preventScroll:true});
}
function openFloatingCreate(last=false){
 if(saving)return;
 const trigger=document.getElementById('floating-create-open');if(floatingCreateMenu){closeFloatingCreate(true);return;}
 closeSearch();closeChecklistMenu();
 const icons={task:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12 3 3 5-6"/>',reminder:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',checklist:'<path d="m3 6 1 1 2-2m-3 7 1 1 2-2m-3 7 1 1 2-2M10 6h11M10 12h11M10 18h11"/>'};
 const menu=document.createElement('div');menu.id='floating-create-menu';menu.className='floating-create-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Создать запись');
 for(const [kind,label] of [['task','Задача'],['reminder','Напоминание'],['checklist','Чек-лист']]){
  const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.tabIndex=-1;button.dataset.createKind=kind;button.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[kind]+'</svg><span>'+label+'</span>';
  button.onclick=()=>{closeFloatingCreate();if(kind==='checklist'){addList();return;}openTask(null,view==='calendar'||view==='today'||kind==='reminder'?iso(today):'');$('#task-type').value=kind;$('#task-title').focus();};
  menu.append(button);
 }
 trigger.before(menu);floatingCreateMenu=menu;trigger.setAttribute('aria-expanded','true');
 const buttons=[...menu.children];buttons[last?buttons.length-1:0].focus({preventScroll:true});
 menu.onkeydown=event=>{const index=buttons.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:buttons.length-1))%buttons.length;buttons[next].focus({preventScroll:true});}else if(event.key==='Tab')closeFloatingCreate(true);};
}
function setupFloatingCreate(){
 const trigger=document.getElementById('floating-create-open');trigger.onclick=()=>openFloatingCreate();trigger.onkeydown=event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();openFloatingCreate(event.key==='ArrowUp');}};
}
document.addEventListener('pointerdown',event=>{if(floatingCreateMenu&&!document.getElementById('floating-create').contains(event.target))closeFloatingCreate();},true);
document.addEventListener('focusin',event=>{if(floatingCreateMenu&&!document.getElementById('floating-create').contains(event.target))closeFloatingCreate();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&floatingCreateMenu){event.preventDefault();event.stopImmediatePropagation();closeFloatingCreate(true);}},true);

let titleEdit=null;
const pencilSvg='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>';
function titleEditing(){if(titleEdit&&!titleEdit.host.isConnected&&!titleEdit.busy)titleEdit=null;return !!titleEdit;}
function titleEditPending(){return titleEditing()&&(titleEdit.busy||titleEdit.input.value!==titleEdit.original);}
function cancelTitleEdit(focus=true){
 const state=titleEdit;if(!state||state.busy)return;titleEdit=null;state.form.remove();state.heading.hidden=false;state.pencil.hidden=false;if(focus)state.pencil.focus({preventScroll:true});
}
function titleEditError(state,text){state.message.textContent=text;state.message.setAttribute('role','alert');state.input.setAttribute('aria-invalid','true');}
async function saveInlineTitle(){
 const state=titleEdit;if(!state||state.busy)return;
 const title=state.input.value.trim();
 if(!title){titleEditError(state,'Укажите название');return;}
 if(state.kind==='projects'&&data.projects.some(name=>name===title&&name!==state.key)){titleEditError(state,'Проект с таким названием уже есть');return;}
 if(title===state.original){cancelTitleEdit();return;}
 state.busy=true;saving=true;state.input.disabled=true;state.form.querySelectorAll('button').forEach(b=>b.disabled=true);state.message.removeAttribute('role');state.message.textContent='Сохраняется…';
 const lock=document.createElement('div');lock.className='title-save-lock';document.body.append(lock);
 let saved=false;
 try{
  await flushChecklistEdits();
  const prior=records[state.kind].get(state.key);if(!prior)throw new Error('Запись недоступна. Обновите страницу');
  const result=await api('records/'+state.kind,{id:prior.id,version:prior.version,doc:{...documentOf(prior),title}});
  if(state.kind==='projects'){
   records.projects=new Map([...records.projects].map(([key,row])=>key===state.key?[title,result]:[key,row]));
   data.projects=data.projects.map(name=>name===state.key?title:name);
   for(const task of data.tasks)if(task.project===state.key)task.project=title;
   for(const summary of data.summaries)if(summary.project===state.key)summary.project=title;
   if(view==='project'&&viewId===state.key)viewId=title;
  }else{
   records.checklists.set(state.key,result);const list=data.lists.find(l=>l.id===state.key);if(list)list.title=title;
  }
  state.heading.hidden=false;state.pencil.hidden=false;titleEdit=null;saved=true;
 }catch(error){
  titleEditError(state,error.message);if(!state.host.isConnected){titleEdit=null;toast(error.message);}
 }finally{
  saving=false;state.busy=false;lock.remove();state.input.disabled=false;state.form.querySelectorAll('button').forEach(b=>b.disabled=false);
  if(saved){render();toast('Название изменено');const key=state.kind==='projects'?title:String(state.key);[...document.querySelectorAll('.rename-title')].find(b=>b.dataset.renameKind===state.kind&&b.dataset.renameKey===key)?.focus({preventScroll:true});}
 }
}
function startTitleEdit(host,heading,pencil,kind,key){
 if(saving||titleEdit?.busy)return;cancelTitleEdit(false);closeChecklistMenu();closeSearch();
 const form=document.createElement('form');form.className='inline-title-form';
 const input=document.createElement('input');input.type='text';input.className='inline-title-input';input.maxLength=200;input.value=heading.textContent;input.setAttribute('aria-label',kind==='projects'?'Название проекта':'Название чек-листа');input.autocomplete='off';
 const save=document.createElement('button');save.type='submit';save.className='inline-title-save';save.textContent='✓';save.setAttribute('aria-label','Сохранить название');
 const cancel=document.createElement('button');cancel.type='button';cancel.className='inline-title-cancel';cancel.textContent='×';cancel.setAttribute('aria-label','Отменить переименование');
 const message=document.createElement('span');message.className='inline-title-message';message.textContent='Enter — сохранить · Esc — отменить';form.append(input,save,cancel,message);
 heading.hidden=true;pencil.hidden=true;host.append(form);titleEdit={host,heading,pencil,form,input,message,kind,key,original:heading.textContent,busy:false};
 form.onsubmit=event=>{event.preventDefault();void saveInlineTitle();};cancel.onclick=()=>cancelTitleEdit();
 for(const button of [save,cancel])button.onpointerdown=event=>event.preventDefault();
 form.onkeydown=event=>{event.stopPropagation();if(event.key==='Escape'){event.preventDefault();cancelTitleEdit();}};
 input.oninput=()=>{input.removeAttribute('aria-invalid');message.removeAttribute('role');message.textContent='Enter — сохранить · Esc — отменить';};
 input.onblur=event=>{if(!titleEdit?.busy&&!form.contains(event.relatedTarget))void saveInlineTitle();};input.focus({preventScroll:true});input.select();
}
function addInlineTitle(heading,kind,key){
 const host=document.createElement('div');host.className='inline-title';heading.before(host);host.append(heading);
 const pencil=document.createElement('button');pencil.type='button';pencil.className='rename-title';pencil.dataset.renameKind=kind;pencil.dataset.renameKey=key;pencil.innerHTML=pencilSvg;pencil.title='Переименовать';pencil.setAttribute('aria-label',kind==='projects'?'Переименовать проект':'Переименовать чек-лист');pencil.onclick=()=>startTitleEdit(host,heading,pencil,kind,key);host.append(pencil);
}
function setupInlineRenames(){
 titleEditing();
 for(const wrapper of document.querySelectorAll('.page-heading>.inline-title')){const heading=wrapper.querySelector('h1');heading.hidden=false;wrapper.replaceWith(heading);}
 if(view==='project')addInlineTitle($('#page-title'),'projects',viewId);
 for(const card of document.querySelectorAll('.checklist-block'))if(!card.querySelector('.rename-title'))addInlineTitle(card.querySelector('h2'),'checklists',Number(card.id.slice('checklist-'.length)));
}
addEventListener('beforeunload',event=>{if(titleEditPending()){event.preventDefault();event.returnValue='';}});

// Preserve prototype rendering while persisting versioned records through the API.
let saving=false,nextKey=1,currentUser;
const kinds=['projects','checklists','tasks','items','summaries'];
let records=Object.fromEntries(kinds.map(k=>[k,new Map()]));
function projectColor(project){
 return 'var(--project-'+(Math.max(0,data.projects.indexOf(project))%6)+')';
}
function taskColor(task){return task.type==='reminder'?'var(--reminder-color)':task.project?projectColor(task.project):'var(--task-color)';}
function calendarLegend(){
 const visible=data.tasks.filter(t=>t.date&&t.date.slice(0,7)===iso(month).slice(0,7));
 const entries=data.projects.filter(p=>visible.some(t=>t.type==='task'&&t.project===p)).map(p=>[p,projectColor(p)]);
 if(visible.some(t=>t.type==='task'&&!t.project))entries.push(['Без проекта','var(--task-color)']);
 if(visible.some(t=>t.type==='reminder'))entries.push(['Напоминания','var(--reminder-color)']);
 return entries.length?'<div class="calendar-legend" style="flex-wrap:wrap">'+entries.map(([name,color])=>'<span><i class="legend-dot" style="background:'+color+'"></i>'+esc(name)+'</span>').join('')+'</div>':'';
}
async function api(path,payload,method='POST'){
 const response=await fetch('/api/'+path,payload===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const result=await response.json();
 if(response.status===401){location.replace('/');throw new Error('Сессия завершена');}
 if(!response.ok)throw new Error(result.error||'Ошибка сервера');
 return result;
}
async function loadWorkspace(through){
 const previousKeys=new Map(kinds.flatMap(kind=>[...records[kind]].map(([key,row])=>[row.id,key])));
 currentUser=(await api('auth/me')).user;
 applyTheme(currentUser.theme);
 const lists=await Promise.all(kinds.map(k=>api('records/'+k+(k==='tasks'&&through?'?through='+through:''))));
 const raw=Object.fromEntries(kinds.map((k,i)=>[k,lists[i]]));
 records=Object.fromEntries(kinds.map(k=>[k,new Map()]));
 const keys=new Map();
 for(const kind of kinds)for(const row of raw[kind]){
  const key=kind==='projects'?row.title:(previousKeys.get(row.id)??nextKey++);
  keys.set(row.id,key);records[kind].set(key,row);
 }
 return {
  projects:raw.projects.map(p=>p.title),
  tasks:raw.tasks.map(t=>({...t,...t.settings,id:keys.get(t.id),project:keys.get(t.projectId)||'',color:t.type==='reminder'?'orange':keys.get(t.projectId)==='Работа'?'purple':keys.get(t.projectId)==='Дом и быт'?'blue':''})),
  lists:raw.checklists.map(l=>({...l,id:keys.get(l.id),items:raw.items.filter(i=>i.checklistId===l.id).map(i=>({...i,_key:keys.get(i.id),text:i.title}))})),
  summaries:raw.summaries.map(s=>({...s,id:keys.get(s.id),project:s.projectId?(keys.get(s.projectId)||'Удалённый проект: '+s.projectId):'',listId:s.checklistId?(keys.get(s.checklistId)||'missing:'+s.checklistId):'all'}))
 };
}
function stable(v){if(Array.isArray(v))return '['+v.map(stable).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';return JSON.stringify(v);}
function documentOf(record){const {id,version,...doc}=record;return doc;}
function backendId(kind,key){return records[kind].get(key)?.id||null;}
function desired(kind){
 if(kind==='projects')return data.projects.map(title=>[title,{title}]);
 if(kind==='checklists')return data.lists.map(l=>[l.id,{title:l.title,reminder:l.reminder||''}]);
 if(kind==='tasks')return data.tasks.map(t=>[t.id,{title:t.title,type:t.type,date:t.date||'',time:t.time||'',notes:t.notes||'',done:!!t.done,...(t.subtasks?{subtasks:t.subtasks}:{}),projectId:backendId('projects',t.project),settings:{repeat:t.repeat||'none',mode:t.mode||'calendar',interval:t.interval||1,unit:t.unit||'day',offsets:t.offsets||[],customOffset:t.customOffset||null,after:!!t.after,afterEvery:t.afterEvery||'day'}}]);
 if(kind==='items')return data.lists.flatMap(l=>l.items.map(i=>{i._key??=nextKey++;return [i._key,{title:i.text,done:!!i.done,checklistId:backendId('checklists',l.id)}];}));
 return data.summaries.map(s=>[s.id,{title:s.title,intro:s.intro||'',source:s.source,projectId:s.project?(backendId('projects',s.project)||s.projectId||null):null,checklistId:s.listId==='all'?null:(backendId('checklists',Number(s.listId))||s.checklistId||null),period:s.period,status:s.status,schedule:s.schedule,days:s.days,time:s.time,interval:s.interval,start:s.start||'',skipEmpty:s.skipEmpty,enabled:s.enabled}]);
}
async function persistToServer(){
 if(saving)return;
 saving=true;
 const blocker=document.createElement('div');blocker.setAttribute('role','status');blocker.textContent='Сохранение…';
 blocker.style.cssText='position:fixed;inset:0;z-index:1000;cursor:wait;background:#12151b66;display:grid;place-items:center;color:white';document.body.append(blocker);
 try{
  await flushChecklistEdits();
  for(const kind of kinds)for(const [key,doc] of desired(kind)){
   const previous=records[kind].get(key);
   if(previous&&stable(documentOf(previous))===stable(doc))continue;
   records[kind].set(key,await api('records/'+kind,{doc,...(previous?{id:previous.id,version:previous.version}:{})}));
  }
  for(const kind of ['summaries','items','tasks','checklists','projects']){
   const keep=new Set(desired(kind).map(([key])=>key));
   for(const [key,row] of records[kind])if(!keep.has(key)){
    await api('records/'+kind,{id:row.id,version:row.version},'DELETE');records[kind].delete(key);
   }
  }
  data=await loadWorkspace();render();setupAccount();
  saving=false;toast('Изменения сохранены на сервере');
 }catch(error){
  saving=false;
  if(error.checklistDraft){showModal('<h2>Пункт ещё не сохранён</h2><p>'+esc(error.message)+'</p><p>Введённый текст оставлен в чек-листе. Повторите сохранение после восстановления связи.</p>');return;}
  try{data=await loadWorkspace();view='calendar';viewId=null;closeDrawer();render();}catch{}
  showModal('<h2>Не удалось сохранить изменения</h2><p>'+esc(error.message)+'</p><p>Показаны последние данные сервера. Проверьте запись перед повтором.</p>');
 }finally{saving=false;blocker.remove();renderCalendarDetails();}
}
async function refreshCalendarRange(){try{const end=new Date(month.getFullYear(),month.getMonth()+1,0);data=await loadWorkspace(iso(end));render();}catch(error){toast(error.message);}}
function addProjectControls(){
 $('#delete-project')?.remove();if(view!=='project')return;
 const button=document.createElement('button');button.id='delete-project';button.className='danger';button.textContent='Удалить проект';
 $('.page-heading').appendChild(button);
 button.onclick=()=>{
  const name=viewId,record=records.projects.get(name);if(!record||saving)return;
  showModal('<h2>Удалить проект «'+esc(name)+'»?</h2><p>Задачи сохранятся без проекта. Связанные сводки будут поставлены на паузу до выбора нового источника.</p><div class="drawer-actions"><button class="danger" id="confirm-project-delete">Удалить проект</button><button class="outline" id="cancel-project-delete">Отмена</button></div>');
  $('#cancel-project-delete').onclick=()=>$('#modal').close();
  $('#confirm-project-delete').onclick=async()=>{
   if(saving)return;saving=true;$('#confirm-project-delete').disabled=true;$('#cancel-project-delete').disabled=true;
   try{await api('records/projects',{id:record.id,version:record.version},'DELETE');data=await loadWorkspace();view='calendar';viewId=null;$('#modal').close();render();saving=false;toast('Проект удалён');}
   catch(error){toast(error.message);$('#confirm-project-delete')?.removeAttribute('disabled');$('#cancel-project-delete')?.removeAttribute('disabled');}
   finally{saving=false;}
  };
 };
}
function openRequestedTask(){const id=new URL(location.href).searchParams.get('task');if(!id)return;const entry=[...records.tasks].find(([,row])=>row.id===id);if(entry){const task=data.tasks.find(t=>t.id===entry[0]);if(task?.date){month=new Date(task.date+'T12:00:00');month.setDate(1);render();}openTask(entry[0]);}else toast('Запись недоступна');}
function setupAccount(){
 if($('#open-checklists'))$('#open-checklists').onclick=()=>go('lists');
 decorateTelegram(document);
 $('.profile small').textContent=currentUser.displayName||currentUser.email;
 $('#settings').onclick=()=>{
  showModal('<h2>Моё пространство</h2><div class="settings-row"><strong>'+esc(currentUser.displayName||currentUser.email)+'</strong><p>Данные сохраняются на сервере.</p></div><div class="settings-row"><strong>Часовой пояс</strong><p>'+esc(currentUser.timezone)+'</p></div>'+themePicker()+'<div class="modal-actions"><button class="outline" id="telegram-account">Telegram</button> <button class="outline" id="schedule-status">Проверить расписание</button></div><div class="account-signout"><button class="outline" id="logout-account">Выйти из аккаунта</button></div>');
  bindThemePicker();
  $('#telegram-account').onclick=showTelegramSettings;
  $('#schedule-status').onclick=async()=>{try{const result=await api('schedule');const labels={pending:'Запланировано',waiting_telegram:'Ожидает подключения Telegram',skipped:'Пропущено',cancelled:'Отменено',sent:'Отправлено',failed:'Ошибка доставки',ambiguous:'Ответ Telegram неоднозначен',retry:'Повторная попытка'};showModal('<h2>Расписание</h2><p>'+ (result.telegramConnected?'Telegram подключён.':'Telegram не подключён.')+'</p>'+result.jobs.map(j=>'<div class="settings-row"><strong>'+esc(labels[j.status]||j.status)+'</strong><p>'+esc(new Date(j.due_at).toLocaleString('ru',{timeZone:currentUser.timezone}))+' · '+esc({tasks:'Задача',checklists:'Чек-лист',summaries:'Сводка'}[j.source_kind])+'</p></div>').join(''));}catch(error){toast(error.message);}};
  $('#logout-account').onclick=async()=>{try{await api('auth/logout',{});location.replace('/');}catch(error){toast(error.message);}};
 };
}
function decorateTelegram(root){
 for(const element of root.querySelectorAll('#tg-open,#telegram-account,h2.telegram-heading,a[href^="https://t.me/"]')){
  if(element.querySelector('.telegram-icon'))continue;
  if(element.id==='tg-open')for(const node of [...element.childNodes])if(node.nodeType===3&&node.textContent.includes('◈'))node.remove();
  const icon=document.createElement('img');icon.src='/telegram.svg';icon.alt='';icon.width=20;icon.height=20;icon.className='telegram-icon';element.classList.add('telegram-button');element.prepend(icon);
 }
}
async function showTelegramSettings(){
 try{
  const state=await api('telegram');
  showModal('<h2 class="telegram-heading">Telegram</h2><p>'+ (state.connected?'Подключён: '+esc(state.name):state.status==='blocked'?'Бот заблокирован. Откройте его и нажмите /start.':'Подключите бота для уведомлений, сводок и входа.')+'</p><div class="modal-actions"><button class="primary" id="connect-telegram">'+(state.connected?'Подключить заново':'Подключить Telegram')+'</button>'+(state.connected&&!currentUser.email.endsWith('@telegram.invalid')?' <button class="outline" id="disconnect-telegram">Отключить</button>':'')+'</div>');
  if($('#disconnect-telegram'))$('#disconnect-telegram').onclick=async()=>{try{await api('telegram',{action:'disconnect'});await showTelegramSettings();}catch(error){toast(error.message);}};
  $('#connect-telegram').onclick=async()=>{
   try{
    const result=await api('telegram',{action:'link'});
    showModal('<h2>Подключить Telegram</h2><p>Код подтверждения: <strong>'+esc(result.code)+'</strong></p><p>Откройте бота, сравните код и нажмите «Подтвердить».</p><a class="primary" href="'+esc(result.url)+'" target="_blank" rel="noreferrer">Открыть бота</a><p id="telegram-wait">Ожидаем подтверждение…</p>');
    const poll=async()=>{if(!$('#telegram-wait')||!$('#modal').open)return;try{const status=await api('telegram?poll=1');if(status.confirmed){await showTelegramSettings();toast('Telegram подключён');}else setTimeout(poll,2000);}catch(error){if($('#telegram-wait'))$('#telegram-wait').textContent=error.message;}};setTimeout(poll,2000);
   }catch(error){toast(error.message);}
  };
 }catch(error){toast(error.message);}
}
addEventListener('focus',()=>{if(!saving&&!titleEditing()&&!calendarDrag&&!checklistEditsPending()&&!document.activeElement?.classList.contains('checklist-inline')&&$('#drawer')?.hidden&&!$('#modal')?.open)void loadWorkspace().then(next=>{data=next;render();setupAccount();}).catch(()=>{});});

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

const summaryWeekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const summaryPeriods={today:'На сегодня',week:'На эту неделю',next7:'На ближайшие 7 дней',overdue:'Просроченные',undated:'Без даты',all:'Без ограничения по дате'};
const summaryStatuses={open:'Невыполненные',done:'Выполненные',all:'Все'};
function defaultSummaries(){return [
 {id:101,title:'Планы на неделю',intro:'Ваши задачи на эту неделю',source:'tasks',project:'',listId:'',period:'week',status:'open',schedule:'weekly',days:[0],time:'09:00',interval:1,start:'',skipEmpty:true,enabled:true},
 {id:102,title:'Незаконченные покупки',intro:'Вы хотели купить',source:'checklist',project:'',listId:20,period:'all',status:'open',schedule:'daily',days:[0],time:'18:00',interval:1,start:'',skipEmpty:true,enabled:true}
]}
function summarySchedule(s){const time=s.time||'09:00';if(s.schedule==='daily')return `Ежедневно в ${time}`;if(s.schedule==='weekly')return `${[...(s.days||[])].sort((a,b)=>a-b).map(i=>summaryWeekdays[i]).join(', ')} · ${time}`;return `Каждые ${s.interval} дн. · ${time}${s.start?' · с '+dateLabel(s.start):''}`}
function summarySource(s){if(s.source==='tasks')return s.project?`Проект «${s.project}»`:'Все задачи';if(s.listId==='all')return 'Все чек-листы';return `Чек-лист «${data.lists.find(l=>String(l.id)===String(s.listId))?.title||'удалён'}»`}
function summarySelection(s){
 if(s.source==='checklist'){
  const lists=data.lists.filter(l=>s.listId==='all'||String(l.id)===String(s.listId));
  return lists.flatMap(l=>l.items.filter(it=>s.status==='all'||(s.status==='done'?it.done:!it.done)).map(it=>({title:it.text,group:l.title,done:it.done,date:'',time:''})));
 }
 const start=new Date(today);start.setDate(start.getDate()-(start.getDay()+6)%7);const end=new Date(start);end.setDate(end.getDate()+6);const next7=new Date(today);next7.setDate(next7.getDate()+6);
 return data.tasks.filter(t=>t.type==='task'&&(!s.project||t.project===s.project))
  .filter(t=>s.status==='all'||(s.status==='done'?t.done:!t.done))
  .filter(t=>s.period==='all'||s.period==='undated'&&!t.date||s.period==='today'&&t.date===iso(today)||s.period==='week'&&t.date>=iso(start)&&t.date<=iso(end)||s.period==='next7'&&t.date>=iso(today)&&t.date<=iso(next7)||s.period==='overdue'&&t.date&&t.date<iso(today))
  .sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||(a.time||'').localeCompare(b.time||''))
  .map(t=>({title:t.title,group:t.date?dateLabel(t.date):'Без даты',done:t.done,date:t.date,time:t.time}));
}
function summaryMessage(s){const rows=summarySelection(s);let group='';const content=rows.map(r=>{const heading=r.group!==group?`<div class="digest-group">${esc(r.group)}</div>`:'';group=r.group;return heading+`<div class="digest-item"><span aria-hidden="true">${r.done?'☑':'•'}</span><span>${esc(r.title)}${r.time?`<small>${esc(r.time)}</small>`:''}</span></div>`}).join('');return `<div class="digest-message"><div class="digest-bot">AMOR · TELEGRAM</div><strong>📋 Сводка «${esc(s.title||'Новая сводка')}»</strong><p class="digest-schedule">${esc(summarySchedule(s))}</p>${s.intro?`<p>${esc(s.intro)}</p>`:''}${content||'<p class="hint">Подходящих записей сейчас нет.</p>'}</div>${!rows.length?`<p class="hint">${s.skipEmpty?'Сообщение будет пропущено: включено «Не отправлять пустую сводку».':'Будет отправлено сообщение без записей.'}</p>`:''}`}
function renderSummaries(){
 $('#content').innerHTML=`<div class="summaries-toolbar"><button class="primary" id="new-summary">＋ Создать сводку</button><span class="hint">Telegram · Asia/Barnaul</span></div><div class="preview-notice summary-notice">Сводки отправляются по расписанию, когда Telegram подключён к аккаунту.</div><div class="summary-grid">${data.summaries.map(s=>`<section class="card summary-card"><div class="summary-card-head"><h2>${esc(s.title)}</h2><label class="summary-toggle"><span>${s.enabled?'Включена':'На паузе'}</span><input type="checkbox" data-enable-summary="${s.id}" ${s.enabled?'checked':''} aria-label="Включить сводку ${esc(s.title)}"></label></div><div class="summary-schedule">${esc(summarySchedule(s))}</div><p>${esc(summarySource(s))}</p><p class="hint">${esc(summaryStatuses[s.status])}${s.source==='tasks'?' · '+esc(summaryPeriods[s.period]):''}</p><div class="summary-card-actions"><button class="outline" data-preview-summary="${s.id}">Предпросмотр</button><button class="text-link" data-edit-summary="${s.id}">Настроить</button></div></section>`).join('')||'<div class="card empty">Сводок пока нет. Создайте свою или выберите шаблон ниже.</div>'}</div><section class="summary-templates"><h2>Начать с шаблона</h2><div class="summary-template-buttons"><button class="outline" data-summary-template="week">Планы на неделю</button><button class="outline" data-summary-template="checklist">Незавершённый чек-лист</button><button class="outline" data-summary-template="overdue">Просроченные задачи</button></div></section>`;
 $('#new-summary').onclick=()=>openSummary();
 $$('[data-enable-summary]').forEach(b=>b.onchange=()=>{data.summaries.find(s=>s.id===+b.dataset.enableSummary).enabled=b.checked;persist()});
 $$('[data-edit-summary]').forEach(b=>b.onclick=()=>openSummary(+b.dataset.editSummary));
 $$('[data-preview-summary]').forEach(b=>b.onclick=()=>{const s=data.summaries.find(s=>s.id===+b.dataset.previewSummary);showModal(`<h2>Предпросмотр</h2>${summaryMessage(s)}<p class="hint">Актуальные записи на момент просмотра. ${s.enabled?'':'Сводка на паузе. '}Доставка выполняется при подключённом Telegram.</p>`)});
 $$('[data-summary-template]').forEach(b=>b.onclick=()=>openSummary(null,b.dataset.summaryTemplate));
}
function openSummary(id,template){
 const old=data.summaries.find(s=>s.id===id);let base=defaultSummaries()[0];
 if(template==='checklist')base={...defaultSummaries()[1],listId:data.lists[0]?.id||'all',title:'Незавершённый чек-лист',intro:'Вы планировали сделать'};
 if(template==='overdue')base={...base,title:'Просроченные задачи',intro:'Эти дела ждут вашего внимания',period:'overdue',schedule:'daily'};
 const s=old?structuredClone(old):{...base,title:template?base.title:'Моя сводка',intro:template?base.intro:'',start:iso(today)};
 $('#drawer').innerHTML=`<div class="drawer-head"><span>${old?'НАСТРОЙКА СВОДКИ':'НОВАЯ СВОДКА'}</span><button class="icon" id="close-summary" aria-label="Закрыть">×</button></div><h2>${old?'Настроить сводку':'Своя сводка'}</h2><form id="summary-form"><label class="form-field"><span>Название</span><input id="summary-title" required maxlength="100" value="${esc(s.title)}"></label><label class="form-field"><span>Текст перед списком</span><textarea id="summary-intro" placeholder="Например: Вы хотели купить" maxlength="500">${esc(s.intro)}</textarea></label><section class="form-section"><h3>Что включить</h3><label class="form-field"><span>Источник</span><select id="summary-source"><option value="tasks">Задачи</option><option value="checklist">Пункты чек-листа</option></select></label><label class="form-field" id="summary-project-field"><span>Проект</span><select id="summary-project"><option value="">Все проекты</option>${data.projects.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select></label><label class="form-field" id="summary-list-field"><span>Чек-лист</span><select id="summary-list"><option value="all">Все чек-листы</option>${data.lists.map(l=>`<option value="${l.id}">${esc(l.title)}</option>`).join('')}</select></label><label class="form-field"><span>Статус</span><select id="summary-status">${Object.entries(summaryStatuses).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label><label class="form-field" id="summary-period-field"><span>Срок задач</span><select id="summary-period">${Object.entries(summaryPeriods).map(([v,l])=>`<option value="${v}">${l}</option>`).join('')}</select></label></section><section class="form-section"><h3>Когда отправлять</h3><div class="two-col"><label class="form-field"><span>Повторение</span><select id="summary-schedule"><option value="daily">Ежедневно</option><option value="weekly">По дням недели</option><option value="interval">Каждые N дней</option></select></label><label class="form-field"><span>Время</span><input type="time" id="summary-time" value="${s.time}" required></label></div><div id="summary-weekdays" class="chips">${summaryWeekdays.map((d,i)=>`<button type="button" class="chip ${(s.days||[]).includes(i)?'on':''}" data-summary-day="${i}" aria-pressed="${(s.days||[]).includes(i)}">${d}</button>`).join('')}</div><div class="two-col" id="summary-interval-fields"><label class="form-field"><span>Интервал в днях</span><input type="number" id="summary-interval" min="1" max="365" step="1" value="${s.interval||1}" required></label><label class="form-field"><span>Начиная с</span><input type="date" id="summary-start" value="${s.start||iso(today)}" required></label></div><p class="hint">Часовой пояс: Asia/Barnaul · UTC+7</p><label class="switch-line"><span>Не отправлять пустую сводку</span><input type="checkbox" id="summary-skip" ${s.skipEmpty?'checked':''}></label><label class="switch-line"><span>Сводка включена</span><input type="checkbox" id="summary-enabled" ${s.enabled?'checked':''}></label></section><section class="form-section"><h3>Предпросмотр сообщения</h3><div id="summary-live-preview"></div><p class="hint">Показаны сохранённые записи на текущую дату. Данные собираются на сервере в момент отправки.</p></section><div class="drawer-actions"><button class="primary" type="submit">Сохранить сводку</button><button class="outline" type="button" id="cancel-summary">Отмена</button>${old?'<button class="danger" type="button" id="delete-summary">Удалить</button>':''}</div></form>`;
 $('#summary-source').value=s.source;$('#summary-project').value=s.project||'';$('#summary-list').value=String(s.listId||'all');$('#summary-status').value=s.status;$('#summary-period').value=s.period;$('#summary-schedule').value=s.schedule;
 // Keep stale sources explicit instead of silently broadening a saved selection.
 if(s.source==='checklist'&&s.listId!=='all'&&!data.lists.some(l=>String(l.id)===String(s.listId))){const o=new Option('Чек-лист удалён — выберите другой',String(s.listId));$('#summary-list').add(o);$('#summary-list').value=String(s.listId)}
 if(s.project&&!data.projects.includes(s.project)){const o=new Option('Проект удалён — выберите другой',s.project);$('#summary-project').add(o);$('#summary-project').value=s.project}
 const read=()=>({...s,title:$('#summary-title').value.trim(),intro:$('#summary-intro').value.trim(),source:$('#summary-source').value,project:$('#summary-project').value,listId:$('#summary-list').value,status:$('#summary-status').value,period:$('#summary-period').value,schedule:$('#summary-schedule').value,days:$$('[data-summary-day].on').map(b=>+b.dataset.summaryDay),time:$('#summary-time').value,interval:+$('#summary-interval').value,start:$('#summary-start').value,skipEmpty:$('#summary-skip').checked,enabled:$('#summary-enabled').checked});
 const update=()=>{const v=read();const tasks=v.source==='tasks';$('#summary-project-field').hidden=!tasks;$('#summary-list-field').hidden=tasks;$('#summary-period-field').hidden=!tasks;$('#summary-weekdays').hidden=v.schedule!=='weekly';$('#summary-interval-fields').hidden=v.schedule!=='interval';$('#summary-interval').disabled=$('#summary-start').disabled=v.schedule!=='interval';$('#summary-live-preview').innerHTML=summaryMessage(v)};
 $('#summary-form').oninput=update;$('#summary-form').onchange=update;
 $$('[data-summary-day]').forEach(b=>b.onclick=()=>{b.classList.toggle('on');b.setAttribute('aria-pressed',b.classList.contains('on'));update()});
 $('#close-summary').onclick=$('#cancel-summary').onclick=closeDrawer;
 if(old)$('#delete-summary').onclick=()=>confirmAction('Удалить сводку?',()=>{data.summaries=data.summaries.filter(x=>x.id!==old.id);closeDrawer();persist();toast('Сводка удалена')});
 $('#summary-form').onsubmit=e=>{e.preventDefault();const v=read();if(!v.title)return toast('Укажите название сводки');if(v.schedule==='weekly'&&!v.days.length)return toast('Выберите хотя бы один день недели');if(v.source==='checklist'&&v.listId!=='all'&&!data.lists.some(l=>String(l.id)===v.listId))return toast('Выберите существующий чек-лист');if(v.source==='tasks'&&v.project&&!data.projects.includes(v.project))return toast('Выберите существующий проект');v.id=old?.id||Date.now();if(old)data.summaries[data.summaries.findIndex(x=>x.id===old.id)]=v;else data.summaries.push(v);closeDrawer();persist();toast('Настройки сводки сохранены')};
 update();$('#drawer').hidden=false;$('#scrim').hidden=false;$('#summary-title').focus();
}

const $=(s)=>document.querySelector(s), $$=(s)=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=new Date();today.setHours(0,0,0,0);const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dateAt=n=>{let d=new Date(today);d.setDate(d.getDate()+n);return iso(d)};
const dateLabel=s=>new Date(s+'T12:00:00').toLocaleDateString('ru',{day:'numeric',month:'long'});
let data=await loadWorkspace();
let view='calendar',viewId=null,month=new Date(today.getFullYear(),today.getMonth(),1),calMode='month',search='';
function persist(){render();void persistToServer();}
function toast(msg){if(saving&&/сохран|отмечен|выполнен|удален|удалён/i.test(msg))msg='Сохранение…';$('#toast').textContent=msg;$('#toast').classList.add('visible');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2800)}
function go(v,id=null){view=v;viewId=id;render();if(innerWidth<650)document.body.classList.remove('sidebar-hidden')}
function render(){
const nav=[['calendar','▦','Календарь'],['today','☀','Сегодня'],['inbox','▤','Входящие'],['summaries','≡','Сводки']];
$('#nav').innerHTML=nav.map(([id,ic,t])=>`<button data-view="${id}" class="${view===id?'active':''}"><span>${ic}</span>${t}${id==='inbox'?`<span class="count">${data.tasks.filter(t=>!t.date&&!t.done).length}</span>`:''}</button>`).join('');
$('#projects').innerHTML=data.projects.map((p,i)=>`<button class="nav-item ${view==='project'&&viewId===p?'active':''}" data-project="${i}"><span class="project-dot" style="background:${projectColor(p)}"></span>${esc(p)}</button>`).join('');
$('#lists').innerHTML=data.lists.map(l=>`<button class="nav-item ${view==='checklist'&&viewId===l.id?'active':''}" data-list="${l.id}"><span>☑</span>${esc(l.title)}</button>`).join('');
const names={calendar:'Календарь',today:'Сегодня',inbox:'Входящие',lists:'Чек-листы',summaries:'Сводки',project:viewId,checklist:'Чек-листы'};
$('#crumb').textContent=names[view]||'Календарь';$('#page-title').textContent=names[view];$('.page-heading').hidden=view==='calendar';
if(view==='calendar')renderCalendar();else if(view==='checklist')renderChecklist();else if(view==='lists')renderLists();else if(view==='summaries')renderSummaries();else renderTasks();
$$('[data-view]').forEach(b=>b.onclick=()=>go(b.dataset.view));$$('[data-project]').forEach(b=>b.onclick=()=>go('project',data.projects[+b.dataset.project]));$$('[data-list]').forEach(b=>b.onclick=()=>go('checklist',+b.dataset.list));bindTasks();addProjectControls();setupInlineRenames();renderCalendarDetails();bindCalendarDrag();
}
function taskRow(t){return `<div class="task-row ${t.done?'completed':''}">${t.type==='reminder'?'<span style="width:17px">♧</span>':`<input class="check" type="checkbox" aria-label="Выполнить: ${esc(t.title)}" data-toggle="${t.id}" ${t.done?'checked':''}>`}<div style="flex:1"><button class="task-name" data-task="${t.id}">${esc(t.title)}</button><div class="task-meta">${esc(t.time||'Без времени')} · ${esc(t.project||'Без проекта')}${t.repeat!=='none'?' · ↻':''}${t.date&&t.date<iso(today)&&!t.done?' · Просрочено':''}</div></div></div>`}
function bindTasks(){$$('[data-task]').forEach(b=>b.onclick=e=>{e.stopPropagation();if(view==='calendar')showCalendarTask(+b.dataset.task);else openTask(+b.dataset.task)});$$('[data-toggle]').forEach(b=>b.onchange=()=>{const t=data.tasks.find(t=>t.id===+b.dataset.toggle);t.done=b.checked;persist();toast(t.done?'Выполнение отмечено':'Задача возвращена в работу')})}
function renderCalendar(){
const todays=data.tasks.filter(t=>t.date===iso(today));const done=todays.filter(t=>t.done).length;
$('#content').innerHTML=`<div class="calendar-layout"><section class="card"><div class="calendar-toolbar"><div class="calendar-left"><button class="today-icon" id="now" aria-label="Перейти к сегодняшнему дню" title="Сегодня"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/><circle cx="12" cy="16" r="2" fill="currentColor" stroke="none"/></svg></button></div><button class="month-title month-picker-trigger" id="pick-month" aria-haspopup="dialog" title="Выбрать месяц и год">${month.toLocaleDateString('ru',{month:'long',year:'numeric'}).replace(' г.','')}<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><div class="segmented"><button id="month-mode" class="${calMode==='month'?'selected':''}">Месяц</button><button id="agenda-mode" class="${calMode==='agenda'?'selected':''}">Повестка</button></div></div><div id="calendar-body"></div>${calendarLegend()}</section><aside class="side-panel"><section class="card today-card"><div class="section-kicker">СЕГОДНЯ · ${today.toLocaleDateString('ru',{weekday:'long'}).toUpperCase()}</div><div class="today-head"><strong>${dateLabel(iso(today))}</strong><span class="badge">${todays.length} дела</span></div>${todays.map(taskRow).join('')||'<p>Пока ничего не запланировано.</p>'}<div class="progress"><div style="width:${todays.length?done/todays.length*100:0}%"></div></div><div class="task-meta" style="margin-top:8px">${done} из ${todays.length} выполнено</div><button class="text-link" id="add-today">＋ Добавить на сегодня</button></section></aside></div>`;
if(calMode==='month'){
let start=new Date(month);start.setDate(1-(start.getDay()+6)%7);let cells='';const rows=Math.ceil(((month.getDay()+6)%7+new Date(month.getFullYear(),month.getMonth()+1,0).getDate())/7);
for(let i=0;i<rows*7;i++){const d=new Date(start);d.setDate(d.getDate()+i);const s=iso(d);cells+=`<div class="day ${d.getMonth()!==month.getMonth()?'other':''} ${s===iso(today)?'is-today':''}" data-day="${s}"><button class="date-num ${s===iso(today)?'today':''}" data-new-date="${s}" aria-label="Добавить запись ${s}">${d.getDate()}</button>${data.tasks.filter(t=>t.date===s).sort((a,b)=>(a.time||'').localeCompare(b.time||'')).map(t=>`<button style="background:color-mix(in srgb,${taskColor(t)} 14%,transparent);border-color:${taskColor(t)};color:${taskColor(t)}" class="event ${t.done?'done':''}" data-task="${t.id}" title="${esc(t.title)}">${t.time||''} ${esc(t.title)}</button>`).join('')}</div>`}
$('#calendar-body').innerHTML=`<div class="weekdays">${['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'].map(d=>`<div>${d}</div>`).join('')}</div><div class="month-grid">${cells}</div>`;
$$('[data-new-date]').forEach(b=>b.onclick=()=>openTask(null,b.dataset.newDate));
}else{const tasks=data.tasks.filter(t=>t.date&&t.date.slice(0,7)===iso(month).slice(0,7)).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));let last='';$('#calendar-body').innerHTML='<div style="padding:0 22px 20px">'+(tasks.map(t=>{let h=t.date!==last?`<div class="agenda-date">${dateLabel(t.date)}</div>`:'';last=t.date;return h+taskRow(t)}).join('')||'<div class="empty">В этом месяце пока нет дел</div>')+'</div>'}
$('#pick-month').onclick=openMonthPicker;$('#now').onclick=()=>{month=new Date(today.getFullYear(),today.getMonth(),1);render()};$('#month-mode').onclick=()=>{calMode='month';render()};$('#agenda-mode').onclick=()=>{calMode='agenda';render()};$('#add-today').onclick=()=>openTask(null,iso(today));
}
function renderTasks(){const tasks=data.tasks.filter(t=>view==='today'?t.date===iso(today):view==='inbox'?!t.date:t.project===viewId).sort((a,b)=>Number(a.done)-Number(b.done)||(a.date+a.time).localeCompare(b.date+b.time));$('#content').innerHTML=`<section class="card list-page">${tasks.map(taskRow).join('')||'<div class="empty">Здесь пока нет задач. Добавьте первую.</div>'}<button class="text-link" id="inline-add">＋ Добавить задачу</button></section>`;$('#inline-add').onclick=()=>openTask(null,view==='today'?iso(today):'')}
const checklistEdits=new Map();
function checklistCreateKey(){const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;const hex=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);}
function checklistEditsPending(){return itemOrderPending()||checklistOrderPending()||[...checklistEdits.values()].some(s=>s.dirty||s.inflight||s.error);}
function checklistStatus(listId){
 const card=document.getElementById('checklist-'+listId),list=data.lists.find(l=>l.id===listId);if(!card||!list)return;
 card.querySelector('.checklist-count').textContent=`${list.items.filter(i=>i.done).length} из ${list.items.length}`;
 const states=[...checklistEdits.values()].filter(s=>s.listId===listId),error=states.find(s=>s.error),status=card.querySelector('.checklist-save-status');
 status.textContent=error?error.error:states.some(s=>s.dirty||s.inflight)?'Сохраняется…':'';
 card.querySelector('.checklist-retry').hidden=!error;
 card.querySelector('.checklist-retry').onclick=()=>{for(const state of checklistEdits.values())if(state.listId===listId&&state.error)void flushChecklistItem(state).catch(()=>{});};
 const order=itemOrderSaves.get(listId);if(order?.saving||order?.error)itemOrderStatus(list);
}
async function checklistRequest(payload,method='POST'){
 const response=await fetch('/api/records/items',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),keepalive:true});
 const result=await response.json();if(!response.ok)throw new Error(result.error||'Не удалось сохранить пункт');return result;
}
function itemEdit(list,item){
 let state=checklistEdits.get(item._key);if(!state){state={listId:list.id,item,dirty:false,inflight:null,timer:null,error:'',deleted:false};checklistEdits.set(item._key,state);}else if(state.item!==item&&!state.inflight){state.item=item;state.listId=list.id;state.deleted=false;}return state;
}
function queueChecklistEdit(list,item,immediate=false){
 const state=itemEdit(list,item);state.dirty=true;state.error='';clearTimeout(state.timer);
 if(immediate)void flushChecklistItem(state).catch(()=>{});else state.timer=setTimeout(()=>void flushChecklistItem(state).catch(()=>{}),300);
 checklistStatus(list.id);
}
async function flushChecklistItem(state){
 clearTimeout(state.timer);state.timer=null;
 if(state.inflight)return state.inflight;
 if(!state.dirty)return;state.error='';
 const run=async()=>{
  while(state.dirty){
  state.dirty=false;
  const prior=records.items.get(state.item._key);
  if(state.deleted){if(prior)await checklistRequest({id:prior.id,version:prior.version},'DELETE');records.items.delete(state.item._key);return;}
  const title=state.item.text.trim();if(!title)continue;
  const doc={title,done:!!state.item.done,checklistId:backendId('checklists',state.listId)};
  if(prior&&prior.title===doc.title&&prior.done===doc.done&&prior.checklistId===doc.checklistId)continue;
  state.item._createKey??=checklistCreateKey();
  const result=await checklistRequest({doc,...(prior?{id:prior.id,version:prior.version}:{createKey:state.item._createKey})});
  records.items.set(state.item._key,result);
  if(!state.deleted&&(result.title!==state.item.text.trim()||result.done!==!!state.item.done))state.dirty=true;
  }
 };
 state.inflight=Promise.resolve().then(run);checklistStatus(state.listId);
 try{await state.inflight;}catch(error){state.dirty=true;state.error=error.message;throw error;}
 finally{state.inflight=null;checklistStatus(state.listId);}
}
async function flushChecklistEdits(){
 try{for(const state of checklistEdits.values())if(state.dirty||state.inflight)await flushChecklistItem(state);}catch(error){error.checklistDraft=true;throw error;}
}
addEventListener('beforeunload',event=>{if(checklistEditsPending()){event.preventDefault();event.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)void flushChecklistEdits().catch(()=>{});});
function removeChecklistItem(list,item,row){
 list.items=list.items.filter(i=>i!==item);row.remove();const state=itemEdit(list,item);state.deleted=true;state.dirty=true;void flushChecklistItem(state).catch(()=>{});checklistStatus(list.id);
}
function checklistRow(list,item){
 const row=document.createElement('div');row.className='checklist-line'+(item?.done?' completed':'')+(!item?' draft':'');
 const grip=document.createElement('button');grip.type='button';grip.className='item-drag-handle';grip.textContent='⠿';grip.title='Перетащить пункт';grip.setAttribute('aria-label','Переместить пункт. Пробел — взять, стрелки — переместить');grip.hidden=!item;row.append(grip);if(item)bindItemDrag(grip,row,list,item);
 const mark=document.createElement('span');mark.className='checklist-add-mark';mark.textContent='＋';mark.setAttribute('aria-hidden','true');mark.hidden=!!item;row.append(mark);
 const check=document.createElement('input');check.type='checkbox';check.className='check';check.checked=!!item?.done;check.hidden=!item;check.setAttribute('aria-label','Отметить пункт');row.append(check);
 const input=document.createElement('input');input.type='text';input.className='checklist-inline';input.maxLength=200;input.placeholder='Добавить пункт...';input.setAttribute('aria-label',item?'Текст пункта':'Добавить пункт в '+list.title);input.value=item?.text||'';row.append(input);
 const remove=document.createElement('button');remove.type='button';remove.className='checklist-remove';remove.textContent='×';remove.setAttribute('aria-label','Удалить пункт');remove.hidden=!item;row.append(remove);
 const create=()=>{if(item||!input.value.trim())return;item={_key:nextKey++,text:input.value,done:false};list.items.push(item);row.classList.remove('draft');mark.hidden=true;check.hidden=false;remove.hidden=false;grip.hidden=false;bindItemDrag(grip,row,list,item);input.setAttribute('aria-label','Текст пункта');row.parentElement.append(checklistRow(list));};
 input.oninput=()=>{const fresh=!item;create();if(item){item.text=input.value;queueChecklistEdit(list,item,fresh);}};
 input.onblur=()=>{if(!item)return;if(!input.value.trim())removeChecklistItem(list,item,row);else{item.text=input.value.trim();input.value=item.text;queueChecklistEdit(list,item,true);}};
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(item&&input.value.trim()){queueChecklistEdit(list,item,true);row.parentElement.querySelector('.draft .checklist-inline')?.focus();}}if(e.key==='Escape')input.blur();};
 check.onchange=()=>{if(item){item.done=check.checked;row.classList.toggle('completed',item.done);queueChecklistEdit(list,item,true);}};
 remove.onclick=()=>{if(item)removeChecklistItem(list,item,row);};return row;
}
let checklistMenu=null;
function closeChecklistMenu(restoreFocus=false){if(!checklistMenu)return;const {menu,trigger}=checklistMenu;checklistMenu=null;menu.remove();trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-controls');if(restoreFocus&&trigger.isConnected)trigger.focus();}
function checklistOptions(list,trigger){
 if(checklistMenu?.trigger===trigger){closeChecklistMenu(true);return;}closeChecklistMenu();
 const menu=document.createElement('div');menu.id='checklist-menu';menu.className='checklist-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Действия: '+list.title);
 menu.innerHTML='<button role="menuitem" id="list-remind">Напоминание</button><button role="menuitem" id="reset-list">Снять все отметки</button><div class="checklist-menu-divider" role="separator"></div><button role="menuitem" class="checklist-menu-delete" id="delete-list">Удалить чек-лист</button>';
 document.body.append(menu);checklistMenu={menu,trigger};trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',menu.id);
 const r=trigger.getBoundingClientRect(),m=menu.getBoundingClientRect();menu.style.left=Math.max(12,Math.min(innerWidth-m.width-12,r.right-m.width))+'px';menu.style.top=Math.max(12,r.bottom+6+m.height>innerHeight-12?r.top-m.height-6:r.bottom+6)+'px';
 menu.querySelector('button').focus({preventScroll:true});
 menu.onkeydown=event=>{const buttons=[...menu.querySelectorAll('[role=menuitem]')],i=buttons.indexOf(document.activeElement);if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeChecklistMenu(true);}else if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();const index=event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;buttons[index].focus();}else if(event.key==='Tab')closeChecklistMenu();};
 $('#reset-list').onclick=()=>{closeChecklistMenu();for(const item of list.items)if(item.done){item.done=false;queueChecklistEdit(list,item,true);}renderLists();};
 $('#delete-list').onclick=()=>{closeChecklistMenu(true);confirmAction('Удалить чек-лист «'+list.title+'»?',async()=>{try{await flushChecklistEdits();data.lists=data.lists.filter(l=>l.id!==list.id);view='lists';viewId=null;persist();}catch(error){toast(error.message);}});};
 $('#list-remind').onclick=()=>{closeChecklistMenu(true);showModal('<h2>Напомнить о чек-листе</h2><p>'+esc(list.title)+'</p><form id="list-reminder"><label class="form-field"><span>Дата и время</span><div class="two-col"><input type="date" id="list-date" aria-label="Дата напоминания" value="'+esc((list.reminder||'').slice(0,10))+'" required><input type="time" id="list-time" aria-label="Время напоминания" value="'+esc((list.reminder||'').slice(11,16)||'09:00')+'" required></div></label><div class="drawer-actions"><button class="primary">Сохранить</button><button type="button" class="outline" id="remove-reminder">Убрать напоминание</button></div></form>');$('#list-reminder').onsubmit=e=>{e.preventDefault();list.reminder=$('#list-date').value+'T'+$('#list-time').value;$('#modal').close();persist();};$('#remove-reminder').onclick=()=>{list.reminder='';$('#modal').close();persist();};};
}
document.addEventListener('pointerdown',event=>{if(checklistMenu&&!checklistMenu.menu.contains(event.target)&&!checklistMenu.trigger.contains(event.target))closeChecklistMenu();},true);
addEventListener('resize',()=>closeChecklistMenu());addEventListener('scroll',()=>closeChecklistMenu(),true);
function renderLists(){
 closeChecklistMenu();
 if(itemDrag)finishItemDrag(false);for(const id of itemOrderSaves.keys())if(!data.lists.some(list=>list.id===id))itemOrderSaves.delete(id);
 $('#content').innerHTML='<div class="checklists-toolbar"><span class="hint">'+data.lists.length+' чек-листов</span><button class="outline" id="new-list-tile">＋ Новый чек-лист</button></div><div class="checklists-board"></div>';
 const board=$('.checklists-board');
 for(const list of data.lists){
  const card=document.createElement('section');card.id='checklist-'+list.id;card.className='card checklist-block'+(viewId===list.id?' is-selected':'');
  card.innerHTML='<div class="checklist-block-head"><h2>'+esc(list.title)+'</h2><span class="checklist-count"></span><button class="checklist-options" aria-label="Настройки чек-листа '+esc(list.title)+'">⋯</button></div>'+(list.reminder?'<p class="checklist-reminder">Напомнить '+esc(list.reminder.replace('T',' '))+'</p>':'')+'<div class="checklist-lines"></div><div class="checklist-save"><span class="checklist-save-status" role="status"></span><button class="checklist-retry" hidden>Повторить</button></div>';
  board.append(card);addInlineTitle(card.querySelector('h2'),'checklists',list.id);const lines=card.querySelector('.checklist-lines');for(const item of list.items)lines.append(checklistRow(list,item));lines.append(checklistRow(list));
  const options=card.querySelector('.checklist-options');options.setAttribute('aria-haspopup','menu');options.setAttribute('aria-expanded','false');options.onclick=event=>checklistOptions(list,event.currentTarget);
  card.querySelector('.checklist-retry').onclick=()=>{for(const state of checklistEdits.values())if(state.listId===list.id&&state.error)void flushChecklistItem(state).catch(()=>{});};checklistStatus(list.id);
 }
 if(!data.lists.length)board.innerHTML='<div class="card empty">Создайте первый чек-лист — покупки, сборы или что-то своё.</div>';
 $('#new-list-tile').onclick=addList;
 const status=document.createElement('span');status.id='checklist-order-status';status.className='hint';status.setAttribute('role','status');$('.checklists-toolbar').append(status);
 const retry=document.createElement('button');retry.id='checklist-order-retry';retry.className='text-link';retry.textContent='Повторить';retry.hidden=true;retry.onclick=saveChecklistOrder;$('.checklists-toolbar').append(retry);
 for(const card of board.querySelectorAll('.checklist-block'))bindChecklistDrag(card);orderStatus();
}
function renderChecklist(){renderLists();document.getElementById('checklist-'+viewId)?.scrollIntoView({block:'nearest'});}

let checklistDrag=null,checklistOrderSaving=false,checklistOrderError='';
function checklistOrderPending(){return !!checklistDrag||checklistOrderSaving||!!checklistOrderError;}
function orderStatus(){const status=$('#checklist-order-status');if(!status)return;status.hidden=!checklistOrderSaving&&!checklistOrderError;status.textContent=checklistOrderSaving?'Сохраняется порядок…':checklistOrderError;$('#checklist-order-retry').hidden=!checklistOrderError;}
async function saveChecklistOrder(){
 if(checklistOrderSaving)return;checklistOrderSaving=true;checklistOrderError='';orderStatus();
 try{await api('checklists/order',{ids:data.lists.map(l=>backendId('checklists',l.id))});}
 catch(error){checklistOrderError=error.message;}
 finally{checklistOrderSaving=false;orderStatus();}
}
function checklistCards(board){return [...board.children].filter(e=>e.classList.contains('checklist-block'));}
function gridColumns(board){const cards=checklistCards(board);if(!cards.length)return 1;const top=cards[0].getBoundingClientRect().top;return Math.max(1,cards.filter(c=>Math.abs(c.getBoundingClientRect().top-top)<3).length);}
function reorderSidebar(){
 const sidebar=$('#lists'),entries=[...sidebar.querySelectorAll('[data-list]')];
 for(const list of data.lists){const entry=entries.find(e=>Number(e.dataset.list)===list.id);if(entry)sidebar.append(entry);}
}
function finishChecklistDrag(commit){
 const drag=checklistDrag;if(!drag)return;checklistDrag=null;
 cancelAnimationFrame(drag.frame);drag.ghost?.remove();drag.card.classList.remove('is-drag-placeholder','is-keyboard-drag');document.body.classList.remove('checklist-dragging');
 if(drag.pointerId!==undefined&&drag.board.hasPointerCapture(drag.pointerId))drag.board.releasePointerCapture(drag.pointerId);
 if(!commit||!drag.active){for(const card of drag.original)drag.board.append(card);if(drag.keyboard)drag.header.focus({preventScroll:true});return;}
 const next=checklistCards(drag.board).map(card=>Number(card.dataset.checklistKey));
 if(next.every((key,i)=>key===data.lists[i]?.id))return;
 const byKey=new Map(data.lists.map(l=>[l.id,l]));data.lists=next.map(key=>byKey.get(key));reorderSidebar();void saveChecklistOrder();
}
function moveChecklistAtPoint(drag){
 const cards=checklistCards(drag.board);let closest=null,best=Infinity;
 for(const card of cards){const r=card.getBoundingClientRect(),dx=Math.max(r.left-drag.x,0,drag.x-r.right),dy=Math.max(r.top-drag.y,0,drag.y-r.bottom),score=dx*dx+dy*dy;if(score<best){best=score;closest=card;}}
 if(!closest||closest===drag.card)return;
 const from=cards.indexOf(drag.card),to=cards.indexOf(closest);drag.board.insertBefore(drag.card,to>from?closest.nextSibling:closest);
}
function dragFrame(){
 const drag=checklistDrag;if(!drag?.active||drag.keyboard)return;
 drag.ghost.style.transform=`translate(${drag.x-drag.startX}px,${drag.y-drag.startY}px)`;
 if(drag.y<60)window.scrollBy(0,-Math.min(18,(60-drag.y)/3));else if(drag.y>innerHeight-60)window.scrollBy(0,Math.min(18,(drag.y-innerHeight+60)/3));
 moveChecklistAtPoint(drag);drag.frame=requestAnimationFrame(dragFrame);
}
function beginChecklistDrag(card,header,event){
 if(saving||checklistOrderSaving||checklistDrag||event.button!==0||event.target.closest('button,input,a'))return;
 const board=card.parentElement,r=card.getBoundingClientRect();
 checklistDrag={card,header,board,original:checklistCards(board),pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,rect:r,active:false};
 document.body.classList.add('checklist-dragging');
 board.setPointerCapture(event.pointerId);
}
function bindChecklistDrag(card){
 card.dataset.checklistKey=card.id.slice('checklist-'.length);
 const header=card.querySelector('.checklist-block-head');header.tabIndex=0;header.setAttribute('role','group');header.setAttribute('aria-roledescription','Перемещаемый чек-лист');header.setAttribute('aria-label',card.querySelector('h2').textContent+'. Пробел — взять, стрелки — переместить, Enter — отпустить, Escape — отменить');header.title='Перетащите за заголовок, чтобы изменить порядок';
 header.onpointerdown=event=>beginChecklistDrag(card,header,event);
 header.onpointermove=event=>{
  const drag=checklistDrag;if(!drag||drag.card!==card||drag.pointerId!==event.pointerId)return;
  drag.x=event.clientX;drag.y=event.clientY;
  if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>6){
   drag.active=true;
   const ghost=card.cloneNode(true);ghost.removeAttribute('id');ghost.classList.add('checklist-drag-preview');ghost.setAttribute('aria-hidden','true');
   ghost.style.cssText=`position:fixed;left:${drag.rect.left}px;top:${drag.rect.top}px;width:${drag.rect.width}px;pointer-events:none;z-index:1000;margin:0`;
   for(const element of ghost.querySelectorAll('[id]'))element.removeAttribute('id');document.body.append(ghost);drag.ghost=ghost;card.classList.add('is-drag-placeholder');document.body.classList.add('checklist-dragging');dragFrame();
  }
  if(drag.active)event.preventDefault();
 };
 header.onpointerup=event=>{if(checklistDrag?.pointerId===event.pointerId){const r=checklistDrag.board.getBoundingClientRect();finishChecklistDrag(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom);}};
 header.onpointercancel=()=>{if(checklistDrag?.card===card)finishChecklistDrag(false);};
 header.onlostpointercapture=()=>{if(checklistDrag?.card===card)finishChecklistDrag(false);};
 header.onkeydown=event=>{
  if(event.target.closest('button,input,form'))return;
  if(event.key==='Escape'&&checklistDrag){event.preventDefault();finishChecklistDrag(false);return;}
  if((event.key===' '||event.key==='Enter')&&!saving&&!checklistOrderSaving){
   event.preventDefault();if(checklistDrag?.keyboard){finishChecklistDrag(true);return;}if(checklistDrag)return;
   checklistDrag={card,header,board:card.parentElement,original:checklistCards(card.parentElement),active:true,keyboard:true};card.classList.add('is-keyboard-drag');return;
  }
  if(checklistDrag?.keyboard&&checklistDrag.card===card&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
   event.preventDefault();const board=card.parentElement,cards=checklistCards(board),from=cards.indexOf(card),step=event.key==='ArrowUp'?-gridColumns(board):event.key==='ArrowDown'?gridColumns(board):event.key==='ArrowLeft'?-1:1,to=Math.max(0,Math.min(cards.length-1,from+step));
   if(to!==from)board.insertBefore(card,to>from?cards[to].nextSibling:cards[to]);header.focus({preventScroll:true});card.scrollIntoView({block:'nearest'});
  }
 };
}
addEventListener('keydown',event=>{if(event.key==='Escape'&&checklistDrag){event.preventDefault();finishChecklistDrag(false);}});
addEventListener('blur',()=>{if(checklistDrag)finishChecklistDrag(false);});
addEventListener('pointermove',event=>{if(checklistDrag?.pointerId===event.pointerId)checklistDrag.header.onpointermove(event);});
addEventListener('pointerup',event=>{if(checklistDrag?.pointerId===event.pointerId)checklistDrag.header.onpointerup(event);});
addEventListener('pointercancel',event=>{if(checklistDrag?.pointerId===event.pointerId)finishChecklistDrag(false);});

let itemDrag=null;
const itemOrderSaves=new Map();
function itemOrderPending(){return !!itemDrag||[...itemOrderSaves.values()].some(s=>s.saving||s.error);}
function itemOrderStatus(list){const card=document.getElementById('checklist-'+list.id),state=itemOrderSaves.get(list.id);if(!card||!state)return;if(!state.saving&&!state.error){checklistStatus(list.id);return;}const status=card.querySelector('.checklist-save-status');status.textContent=state.saving?'Сохраняется порядок…':state.error||'';const retry=card.querySelector('.checklist-retry');retry.hidden=!state.error;if(state.error)retry.onclick=()=>void saveItemOrder(list);}
async function saveItemOrder(list){
 if(itemOrderSaves.get(list.id)?.saving)return;
 const state={saving:true,error:''};itemOrderSaves.set(list.id,state);itemOrderStatus(list);
 try{await flushChecklistEdits();await api('checklists/items/order',{checklistId:backendId('checklists',list.id),ids:list.items.map(item=>backendId('items',item._key))});}
 catch(error){state.error=error.message;}
 finally{state.saving=false;itemOrderStatus(list);}
}
function itemRows(parent){return [...parent.children].filter(row=>row.dataset.itemKey);}
function finishItemDrag(commit){
 const drag=itemDrag;if(!drag)return;itemDrag=null;cancelAnimationFrame(drag.frame);drag.ghost?.remove();drag.row.classList.remove('is-item-placeholder','is-item-keyboard');document.body.classList.remove('checklist-dragging');
 if(drag.pointerId!==undefined&&drag.parent.hasPointerCapture(drag.pointerId))drag.parent.releasePointerCapture(drag.pointerId);
 const draft=drag.parent.querySelector('.draft');
 if(!commit||!drag.active){for(const row of drag.original)drag.parent.insertBefore(row,draft);if(drag.keyboard)drag.handle.focus({preventScroll:true});return;}
 const keys=itemRows(drag.parent).map(row=>Number(row.dataset.itemKey));if(keys.every((key,i)=>key===drag.list.items[i]?._key))return;
 const byKey=new Map(drag.list.items.map(item=>[item._key,item]));drag.list.items=keys.map(key=>byKey.get(key));void saveItemOrder(drag.list);
}
function itemDragFrame(){
 const drag=itemDrag;if(!drag?.active||drag.keyboard)return;
 drag.ghost.style.transform=`translate(${drag.x-drag.startX}px,${drag.y-drag.startY}px)`;
 if(drag.y<60)scrollBy(0,-14);else if(drag.y>innerHeight-60)scrollBy(0,14);
 const rows=itemRows(drag.parent);let nearest=drag.row,best=Infinity;
 for(const row of rows){const r=row.getBoundingClientRect(),distance=Math.abs(drag.y-(r.top+r.height/2));if(distance<best){best=distance;nearest=row;}}
 if(nearest!==drag.row){const from=rows.indexOf(drag.row),to=rows.indexOf(nearest);drag.parent.insertBefore(drag.row,to>from?nearest.nextSibling:nearest);}
 drag.frame=requestAnimationFrame(itemDragFrame);
}
function bindItemDrag(handle,row,list,item){
 row.dataset.itemKey=item._key;
 handle.onpointerdown=event=>{
  if(event.button!==0||itemDrag||checklistDrag||saving||itemOrderSaves.get(list.id)?.saving)return;
  event.stopPropagation();const parent=row.parentElement;itemDrag={row,handle,list,parent,original:itemRows(parent),pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,rect:row.getBoundingClientRect(),active:false};parent.setPointerCapture(event.pointerId);document.body.classList.add('checklist-dragging');
 };
 handle.onkeydown=event=>{
  if(event.key==='Escape'&&itemDrag){event.preventDefault();finishItemDrag(false);return;}
  if([' ','Enter'].includes(event.key)&&!saving&&!itemOrderSaves.get(list.id)?.saving){event.preventDefault();if(itemDrag?.keyboard){finishItemDrag(true);return;}if(itemDrag||checklistDrag)return;itemDrag={row,handle,list,parent:row.parentElement,original:itemRows(row.parentElement),active:true,keyboard:true};row.classList.add('is-item-keyboard');}
  if(itemDrag?.row===row&&itemDrag.keyboard&&['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();const rows=itemRows(row.parentElement),from=rows.indexOf(row),to=Math.max(0,Math.min(rows.length-1,from+(event.key==='ArrowUp'?-1:1)));if(from!==to)row.parentElement.insertBefore(row,to>from?rows[to].nextSibling:rows[to]);handle.focus({preventScroll:true});}
 };
}
addEventListener('pointermove',event=>{
 const drag=itemDrag;if(!drag||drag.pointerId!==event.pointerId)return;drag.x=event.clientX;drag.y=event.clientY;
 if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>5){drag.active=true;const ghost=drag.row.cloneNode(true);ghost.classList.add('item-drag-preview');ghost.style.cssText=`position:fixed;left:${drag.rect.left}px;top:${drag.rect.top}px;width:${drag.rect.width}px;z-index:1000;pointer-events:none`;ghost.setAttribute('aria-hidden','true');document.body.append(ghost);drag.ghost=ghost;drag.row.classList.add('is-item-placeholder');itemDragFrame();}
 if(drag.active)event.preventDefault();
});
addEventListener('pointerup',event=>{if(itemDrag?.pointerId===event.pointerId){const r=itemDrag.parent.getBoundingClientRect();finishItemDrag(event.clientX>=r.left&&event.clientX<=r.right&&event.clientY>=r.top&&event.clientY<=r.bottom);}});
addEventListener('pointercancel',event=>{if(itemDrag?.pointerId===event.pointerId)finishItemDrag(false);});
addEventListener('keydown',event=>{if(event.key==='Escape'&&itemDrag){event.preventDefault();finishItemDrag(false);}});
addEventListener('blur',()=>{if(itemDrag)finishItemDrag(false);});

function closeDrawer(){$('#drawer').hidden=true;$('#scrim').hidden=true;$('#menu').focus()}
const offsets=[['month','За месяц'],['week','За неделю'],['day','За день'],['hour','За час'],['at','В срок']];
function openTask(id,date){const old=data.tasks.find(t=>t.id===id);const t=old?structuredClone(old):{title:'',type:'task',date:date??'',time:'09:00',project:view==='project'?viewId:'',repeat:'none',mode:'calendar',offsets:['at'],after:false,afterEvery:'day',notes:''};
$('#drawer').innerHTML=`<div class="drawer-head"><span>${old?'Редактирование записи':'НОВАЯ ЗАПИСЬ'}</span><button class="icon" id="close-drawer" aria-label="Закрыть">×</button></div><h2>${old?'Детали записи':'Что запланируем?'}</h2><form id="task-form"><label class="form-field"><span>Название</span><input id="task-title" value="${esc(t.title)}" placeholder="Например, продлить страховку" required maxlength="200"></label><div class="two-col"><label class="form-field"><span>Тип</span><select id="task-type"><option value="task">Задача</option><option value="reminder">Напоминание</option></select></label><label class="form-field"><span>Проект</span><select id="task-project"><option value="">Без проекта</option>${data.projects.map(p=>`<option>${esc(p)}</option>`).join('')}</select></label></div><div class="two-col"><label class="form-field"><span>Дата</span><input type="date" id="task-date" value="${t.date}"></label><label class="form-field"><span>Время</span><input type="time" id="task-time" value="${t.time||''}"></label></div><label class="form-field"><span>Заметка</span><textarea id="task-notes" placeholder="Детали, которые важно сохранить">${esc(t.notes||'')}</textarea></label><section class="form-section"><h3>↻ Повторение</h3><p class="hint">Повторения создаются на сервере. Редактирование относится к текущему экземпляру. Удаление останавливает создание следующих экземпляров; уже созданные сохраняются.</p><select id="task-repeat"><option value="none">Не повторять</option><option value="day">Каждый день</option><option value="week">Каждую неделю</option><option value="month">Каждый месяц</option><option value="year">Каждый год</option><option value="custom">Свой интервал</option></select><div id="custom-repeat" class="two-col" style="margin-top:10px" hidden><input type="number" min="1" max="999" id="repeat-number" aria-label="Интервал" value="${t.interval||2}"><select id="repeat-unit" aria-label="Единица интервала"><option value="day">дней</option><option value="week">недель</option><option value="month">месяцев</option><option value="year">лет</option></select></div><label class="form-field" id="mode-field"><span>Отсчитывать</span><select id="task-mode"><option value="calendar">По календарю</option><option value="completion">От даты выполнения</option></select></label><p class="hint" id="repeat-hint"></p></section><section class="form-section"><h3>♧ Напоминания</h3><div class="chips">${offsets.map(([v,l])=>`<button type="button" class="chip ${t.offsets?.includes(v)?'on':''}" data-offset="${v}" aria-pressed="${t.offsets?.includes(v)?'true':'false'}">${l}</button>`).join('')}</div><label class="form-field"><span>Дополнительно, за сколько дней</span><input type="number" id="custom-offset" min="1" max="3650" placeholder="Например, 3" value="${t.customOffset||''}"></label><label class="switch-line"><span>Повторять после срока</span><input type="checkbox" id="task-after" ${t.after?'checked':''}></label><label class="form-field" id="after-field"><span>Частота после срока</span><select id="after-every"><option value="hour">Каждый час</option><option value="day">Каждый день</option><option value="week">Каждую неделю</option></select></label><div class="reminder-preview" id="reminder-preview"></div><p class="hint">Часовой пояс: Asia/Barnaul. «За месяц» означает календарный месяц.</p></section><label class="switch-line"><span>Выполнено / подтверждено</span><input type="checkbox" id="task-complete" ${t.done?'checked':''}></label><div class="drawer-actions"><button class="primary" type="submit">Сохранить</button><button class="outline" type="button" id="cancel-task">Отмена</button>${old?'<button class="danger" type="button" id="delete-task">Удалить</button>':''}</div></form>`;
$('#task-type').value=t.type;$('#task-project').value=t.project;$('#task-repeat').value=t.repeat;$('#task-mode').value=t.mode||'calendar';$('#repeat-unit').value=t.unit||'day';$('#after-every').value=t.afterEvery||'day';
const update=()=>{const r=$('#task-repeat').value;$('#custom-repeat').hidden=r!=='custom';$('#mode-field').hidden=r==='none';$('#repeat-hint').textContent=r==='none'?'Разовая запись.':$('#task-mode').value==='completion'?'Следующий срок рассчитывается после выполнения текущего.':'Пропущенные повторения остаются просроченными, новые создаются отдельно.';$('#after-field').hidden=!$('#task-after').checked;const date=$('#task-date').value;const selected=$$('[data-offset].on').map(b=>b.dataset.offset);let lines=[];if(date){for(const k of selected){const d=new Date(date+'T12:00:00');if(k==='month'){const n=d.getDate();d.setDate(1);d.setMonth(d.getMonth()-1);d.setDate(Math.min(n,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))}if(k==='week')d.setDate(d.getDate()-7);if(k==='day')d.setDate(d.getDate()-1);if(k==='hour'){const [h,m]=($('#task-time').value||'09:00').split(':');d.setHours(+h,+m);d.setHours(d.getHours()-1)}lines.push(`${dateLabel(iso(d))} · ${k==='hour'?d.toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'}):($('#task-time').value||'09:00')}`)}const n=+$('#custom-offset').value;if(n){const d=new Date(date+'T12:00:00');d.setDate(d.getDate()-n);lines.push(`${dateLabel(iso(d))} · ${$('#task-time').value||'09:00'}`)}}$('#reminder-preview').innerHTML=date?(lines.length?`<strong>Уведомления для ближайшего срока</strong><br>${lines.map(esc).join('<br>')}`:'Уведомления не выбраны.'):'Назначьте дату, чтобы увидеть расписание уведомлений.'};
$$('[data-offset]').forEach(b=>b.onclick=()=>{b.classList.toggle('on');b.setAttribute('aria-pressed',b.classList.contains('on'));update()});['task-repeat','task-mode','task-date','task-time','task-after','custom-offset'].forEach(id=>$('#'+id).onchange=update);update();$('#drawer').hidden=false;$('#scrim').hidden=false;$('#task-title').focus();$('#close-drawer').onclick=$('#cancel-task').onclick=closeDrawer;
if(old)$('#delete-task').onclick=()=>confirmAction('Удалить запись?',()=>{data.tasks=data.tasks.filter(x=>x.id!==old.id);closeDrawer();persist();toast('Запись удалена')});
setupTaskExtras(t);$('#task-form').onsubmit=e=>{e.preventDefault();const title=$('#task-title').value.trim();if(!title)return;const next={...t,subtasks:readTaskSubtasks(),done:$('#task-complete').checked,id:old?.id||Date.now(),title,type:$('#task-type').value,project:$('#task-project').value,date:$('#task-date').value,time:$('#task-time').value,notes:$('#task-notes').value,repeat:$('#task-repeat').value,mode:$('#task-mode').value,interval:+$('#repeat-number').value,unit:$('#repeat-unit').value,offsets:$$('[data-offset].on').map(b=>b.dataset.offset),customOffset:+$('#custom-offset').value||null,after:$('#task-after').checked,afterEvery:$('#after-every').value};if(!next.date&&(next.repeat!=='none'||next.type==='reminder'||next.after)){toast('Для напоминания или повторения нужна дата');$('#task-date').focus();return}next.color=next.type==='reminder'?'orange':next.project==='Работа'?'purple':next.project==='Дом и быт'?'blue':'';if(old)data.tasks[data.tasks.findIndex(x=>x.id===old.id)]=next;else data.tasks.push(next);closeDrawer();persist();toast('Запись сохранена')};
}
function showModal(html){const modal=$('#modal');modal.innerHTML=`<div class="modal-header"><button class="icon" id="modal-close" aria-label="Закрыть">×</button></div><div class="modal-body">${html}</div>`;const title=modal.querySelector('.modal-body > h2');if(title){title.id||='modal-title';modal.querySelector('.modal-header').prepend(title);modal.setAttribute('aria-labelledby',title.id)}else modal.removeAttribute('aria-labelledby');decorateTelegram(modal);$('#modal-close').onclick=()=>modal.close();if(!modal.open)modal.showModal()}
function confirmAction(title,fn){showModal(`<h2>${esc(title)}</h2><p>Запись будет удалена из вашего аккаунта.</p><div class="drawer-actions"><button class="primary" id="confirm-yes">Удалить</button><button class="outline" id="confirm-no">Отмена</button></div>`);$('#confirm-yes').onclick=()=>{$('#modal').close();fn()};$('#confirm-no').onclick=()=>$('#modal').close()}
function askName(title,fn){showModal(`<h2>${title}</h2><form id="name-form"><label class="form-field"><span>Название</span><input id="name-input" required maxlength="80" autofocus></label><button class="primary">Создать</button></form>`);$('#name-form').onsubmit=e=>{e.preventDefault();let v=$('#name-input').value.trim();if(v){$('#modal').close();fn(v)}}}
function addList(){askName('Новый чек-лист',v=>{const l={id:Date.now(),title:v,items:[],reminder:''};data.lists.push(l);view='checklist';viewId=l.id;persist()})}
function openTelegram(){void showTelegramSettings();}
let searchDropdown=null;
const searchTrigger=$('#search-open');
searchTrigger.setAttribute('aria-expanded','false');
searchTrigger.setAttribute('aria-controls','search-dropdown');
function closeSearch(restoreFocus=false){
 if(!searchDropdown)return;
 searchDropdown.panel.remove();searchDropdown=null;searchTrigger.setAttribute('aria-expanded','false');
 if(restoreFocus)searchTrigger.focus();
}
function positionSearch(){
 if(!searchDropdown)return;
 const rect=searchTrigger.getBoundingClientRect(),width=Math.min(420,innerWidth-24),left=Math.max(12,Math.min(innerWidth-width-12,rect.right-width));
 const bottom=window.visualViewport?visualViewport.offsetTop+visualViewport.height:innerHeight;
 searchDropdown.panel.style.cssText=`left:${left}px;top:${rect.bottom+10}px;width:${width}px;max-height:${Math.max(100,Math.min(480,bottom-rect.bottom-22))}px`;
}
function selectSearchResult(index){
 const state=searchDropdown;if(!state)return;
 state.active=index;
 const options=[...state.results.querySelectorAll('[role=option]')];
 options.forEach((option,i)=>option.setAttribute('aria-selected',String(i===index)));
 if(options[index]){state.input.setAttribute('aria-activedescendant',options[index].id);options[index].scrollIntoView({block:'nearest'});}
 else state.input.removeAttribute('aria-activedescendant');
}
function renderSearchResults(){
 const state=searchDropdown;if(!state)return;
 const query=state.input.value.trim().toLocaleLowerCase('ru');
 state.matches=query?[
  ...data.tasks.filter(t=>t.title.toLocaleLowerCase('ru').includes(query)).map(t=>({id:t.id,title:t.title,kind:t.type==='reminder'?'Напоминание':'Задача',list:false})),
  ...data.lists.filter(l=>l.title.toLocaleLowerCase('ru').includes(query)).map(l=>({id:l.id,title:l.title,kind:'Чек-лист',list:true}))
 ]:[];
 state.results.replaceChildren();
 state.matches.forEach((match,index)=>{
  const option=document.createElement('button');option.type='button';option.className='search-result';option.id='search-result-'+index;option.tabIndex=-1;option.setAttribute('role','option');option.setAttribute('aria-selected','false');
  const title=document.createElement('span');title.className='search-result-title';title.textContent=match.title;
  const kind=document.createElement('span');kind.className='search-result-kind';kind.textContent=match.kind;option.append(title,kind);
  option.onpointermove=()=>selectSearchResult(index);
  option.onmousedown=event=>event.preventDefault();
  option.onclick=()=>{closeSearch();if(match.list)go('checklist',match.id);else openTask(match.id);};
  state.results.append(option);
 });
 state.message.textContent=!query?'Начните вводить название записи':state.matches.length?'Найдено: '+state.matches.length:'Ничего не найдено';
 selectSearchResult(-1);
}
searchTrigger.onclick=()=>{
 if(searchDropdown){closeSearch(true);return;}
 const panel=document.createElement('section');panel.id='search-dropdown';panel.className='search-dropdown';panel.setAttribute('aria-label','Поиск записей');
 panel.innerHTML='<div class="search-field"><label class="search-label" for="search">Поиск</label><input id="search" type="search" placeholder="Название записи…" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="search-results"></div><p class="search-status" role="status" aria-live="polite"></p><div id="search-results" role="listbox" aria-label="Результаты поиска"></div>';
 document.body.append(panel);
 const input=panel.querySelector('input'),results=panel.querySelector('#search-results'),message=panel.querySelector('.search-status');
 searchDropdown={panel,input,results,message,matches:[],active:-1};searchTrigger.setAttribute('aria-expanded','true');positionSearch();renderSearchResults();input.focus();
 input.oninput=renderSearchResults;
 input.onkeydown=event=>{
  const state=searchDropdown;if(!state||event.isComposing)return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeSearch(true);}
  else if(['ArrowDown','ArrowUp'].includes(event.key)&&state.matches.length){event.preventDefault();selectSearchResult((state.active+(event.key==='ArrowDown'?1:state.active<0?0:-1)+state.matches.length)%state.matches.length);}
  else if(event.key==='Enter'){event.preventDefault();state.results.children[state.active<0?0:state.active]?.click();}
 };
};
document.addEventListener('pointerdown',event=>{if(searchDropdown&&!searchDropdown.panel.contains(event.target)&&!searchTrigger.contains(event.target))closeSearch();},true);
document.addEventListener('focusin',event=>{if(searchDropdown&&!searchDropdown.panel.contains(event.target)&&!searchTrigger.contains(event.target))closeSearch();});
addEventListener('resize',positionSearch);
window.visualViewport?.addEventListener('resize',positionSearch);
addEventListener('scroll',event=>{if(searchDropdown&&!searchDropdown.panel.contains(event.target))positionSearch();},true);

$('#quick').onclick=()=>openTask(null,view==='calendar'||view==='today'?iso(today):'');$('#add-project').onclick=()=>askName('Новый проект',v=>{if(data.projects.includes(v))return toast('Такой проект уже есть');data.projects.push(v);view='project';viewId=v;persist()});$('#add-list').onclick=addList;$('#tg-open').onclick=openTelegram;$('#menu').onclick=()=>document.body.classList.toggle('sidebar-hidden');$('#scrim').onclick=closeDrawer;document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#drawer').hidden)closeDrawer()});render();

function openMonthPicker(){
 const names=Array.from({length:12},(_,i)=>new Date(2026,i,1).toLocaleDateString('ru',{month:'long'}));
 showModal(`<h2 id="month-picker-title">Выбрать месяц</h2><label class="form-field"><span>Год</span><input id="picker-year" type="number" min="1" max="9999" step="1" value="${month.getFullYear()}" required></label><div class="month-options">${names.map((name,i)=>`<button class="month-option ${i===month.getMonth()?'chosen':''}" data-pick-month="${i}" aria-pressed="${i===month.getMonth()}">${name}</button>`).join('')}</div><p class="hint">Выберите год и нажмите на нужный месяц.</p>`);
 $('#modal').setAttribute('aria-labelledby','month-picker-title');
 $$('[data-pick-month]').forEach(b=>b.onclick=()=>{const input=$('#picker-year');if(!input.reportValidity())return;const year=Number(input.value);month=new Date(2000,Number(b.dataset.pickMonth),1);month.setFullYear(year);$('#modal').close();render();void refreshCalendarRange();$('#pick-month').focus()});
}

setupAccount();setupFloatingCreate();openRequestedTask();
})().catch(error=>{document.getElementById('content').textContent='Не удалось загрузить данные: '+error.message;});