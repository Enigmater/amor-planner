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
