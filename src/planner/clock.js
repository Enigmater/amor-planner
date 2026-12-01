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
