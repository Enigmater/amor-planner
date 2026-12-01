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
