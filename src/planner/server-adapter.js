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
