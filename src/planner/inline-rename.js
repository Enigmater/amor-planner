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
