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
