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
