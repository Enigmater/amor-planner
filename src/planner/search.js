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
