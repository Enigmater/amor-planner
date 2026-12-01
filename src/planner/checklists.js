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
