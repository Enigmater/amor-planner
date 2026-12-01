import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
await mkdir('public/planner', {recursive:true});
await mkdir('src/generated', {recursive:true});
const adapter=(await readFile('src/planner/server-adapter.js','utf8'))+'\n'+(await readFile('src/planner/task-extras.js','utf8'));
let app=await readFile('prototype/app.js','utf8');
function replace(from,to){if(!app.includes(from))throw new Error('Prototype changed: '+from.slice(0,60));app=app.replace(from,to);}
const start=app.indexOf('const initial='), end=app.indexOf("let view='calendar'");
if(start<0||end<start)throw new Error('Missing prototype initialization');
app=app.slice(0,start)+'let data=await loadWorkspace();\n'+app.slice(end);
replace("function persist(){try{localStorage.setItem('ritm-prototype-v1',JSON.stringify(data))}catch{toast('Браузер не разрешил сохранить данные')}render()}", 'function persist(){render();void persistToServer();}');
replace('function toast(msg){', "function toast(msg){if(saving&&/сохран|отмечен|выполнен|удален|удалён/i.test(msg))msg='Сохранение…';");
replace("<select id=\"task-project\">${data.projects.map", "<select id=\"task-project\"><option value=\"\">Без проекта</option>${data.projects.map");
replace("project:view==='project'?viewId:'Личное'", "project:view==='project'?viewId:''");
replace("esc(t.project||'Личное')", "esc(t.project||'Без проекта')");
replace('bindTasks();','bindTasks();addProjectControls();setupInlineRenames();renderCalendarDetails();bindCalendarDrag();');
replace('e.stopPropagation();openTask(+b.dataset.task)', "e.stopPropagation();if(view==='calendar')showCalendarTask(+b.dataset.task);else openTask(+b.dataset.task)");
const listsStart=app.indexOf('function renderLists(){'),listsEnd=app.indexOf('function closeDrawer(){',listsStart);
if(listsStart<0||listsEnd<0)throw new Error('Checklist template changed');
app=app.slice(0,listsStart)+(await readFile('src/planner/checklists.js','utf8'))+'\n'+(await readFile('src/planner/checklist-drag.js','utf8'))+'\n'+(await readFile('src/planner/item-drag.js','utf8'))+'\n'+app.slice(listsEnd);
replace("checklist:data.lists.find(l=>l.id===viewId)?.title", "checklist:'Чек-листы'");
replace("$('#modal-close').onclick=()=>modal.close();", "decorateTelegram(modal);$('#modal-close').onclick=()=>modal.close();");
replace("${['#a99cbd','#9bb499','#d2ad7d'][i%3]}", '${projectColor(p)}');
replace('<div class="calendar-legend"><span><i class="legend-dot"></i>Личное и дом</span><span><i class="legend-dot" style="background:#b29ac9"></i>Работа</span><span><i class="legend-dot" style="background:#dfb16d"></i>Напоминания</span></div>', '${calendarLegend()}');
replace('<button class="event ${t.color||\'\'} ${t.done?\'done\':\'\'}" data-task=', '<button style="background:color-mix(in srgb,${taskColor(t)} 14%,transparent);border-color:${taskColor(t)};color:${taskColor(t)}" class="event ${t.done?\'done\':\'\'}" data-task=');
replace('Это действие удалит запись из демо-данных.', 'Запись будет удалена из вашего аккаунта.');
replace('<div class="drawer-actions"><button class="primary" type="submit">Сохранить</button>', '<label class="switch-line"><span>Выполнено / подтверждено</span><input type="checkbox" id="task-complete" ${t.done?\'checked\':\'\'}></label><div class="drawer-actions"><button class="primary" type="submit">Сохранить</button>');
replace('const next={...t,id:', "const next={...t,subtasks:readTaskSubtasks(),done:$('#task-complete').checked,id:");
replace("$('#task-form').onsubmit=e=>", "setupTaskExtras(t);$('#task-form').onsubmit=e=>");
replace("render();$('#pick-month').focus()", "render();void refreshCalendarRange();$('#pick-month').focus()");
replace('<h3>↻ Повторение</h3>', '<h3>↻ Повторение</h3><p class="hint">Повторения создаются на сервере. Редактирование относится к текущему экземпляру. Удаление останавливает создание следующих экземпляров; уже созданные сохраняются.</p>');
const settingsStart=app.indexOf("$('#settings').onclick="),settingsEnd=app.indexOf("$('#search-open').onclick=",settingsStart);
app=app.slice(0,settingsStart)+app.slice(settingsEnd);
const tgStart=app.indexOf('function openTelegram(){'),tgEnd=app.indexOf("$('#search-open').onclick=",tgStart);
app=app.slice(0,tgStart)+`function openTelegram(){void showTelegramSettings();}\n`+app.slice(tgEnd);
let summaries=await readFile('prototype/summaries.js','utf8');
const searchStart=app.indexOf("$('#search-open').onclick="),searchEnd=app.indexOf("$('#quick').onclick=",searchStart);
if(searchStart<0||searchEnd<0)throw new Error('Search template changed');
app=app.slice(0,searchStart)+(await readFile('src/planner/search.js','utf8'))+'\n'+app.slice(searchEnd);
summaries=summaries.replace('Демо: настройки сохраняются в браузере. Автоматическая отправка пока не подключена.', 'Сводки отправляются по расписанию, когда Telegram подключён к аккаунту.');
summaries=summaries.replace('В рабочей версии данные будут собираться в момент отправки. Автоматические повторения задач в прототипе ещё не создаются.', 'Данные собираются на сервере в момент отправки.');
summaries=summaries.replace('Реальная отправка пока не подключена.', 'Доставка выполняется при подключённом Telegram.');
summaries=summaries.replace("<strong>${esc(s.title||'Новая сводка')}</strong>","<strong>📋 Сводка «${esc(s.title||'Новая сводка')}»</strong><p class=\"digest-schedule\">${esc(summarySchedule(s))}</p>");
const script=`(async()=>{\n${await readFile('src/planner/themes.js','utf8')}\n${await readFile('src/planner/calendar.js','utf8')}\n${await readFile('src/planner/clock.js','utf8')}\n${await readFile('src/planner/floating-create.js','utf8')}\n${await readFile('src/planner/inline-rename.js','utf8')}\n${adapter}\n${summaries}\n${app}\nsetupAccount();setupFloatingCreate();openRequestedTask();\n})().catch(error=>{document.getElementById('content').textContent='Не удалось загрузить данные: '+error.message;});`;
const style=await Promise.all(['prototype/style.css','src/planner/modals.css','src/planner/checklists.css','src/planner/search.css','src/planner/themes.css','src/planner/calendar.css','src/planner/clock.css','src/planner/floating-create.css','src/planner/inline-rename.css','src/planner/task-extras.css'].map(path=>readFile(path,'utf8'))).then(parts=>parts.join('\n'));
const hash=createHash('sha256').update(script).update(style).digest('hex').slice(0,12);
const brand=(await readFile('public/brand/amor-logo-light.svg','utf8')).replaceAll('#33354f','currentColor').replace('role="img" aria-label="Amor"','aria-hidden="true" focusable="false"');
let html=await readFile('prototype/index.html','utf8');
html=html.replace(/<a class="brand"[^>]*>.*?<\/a>/,'<a class="brand" href="#" aria-label="Amor — главная"><span class="brand-art">'+brand+'</span></a>');
html=html.replace('</head>','<link rel="icon" type="image/svg+xml" href="/brand/favicon.svg"><link rel="alternate icon" href="/brand/favicon.ico"></head>');
html=html.replace('href="style.css"',`href="/planner/style.css?v=${hash}"`)
 .replace('<div class="nav-label">ЧЕК-ЛИСТЫ ', '<div class="nav-label"><button class="checklists-section-link" id="open-checklists">ЧЕК-ЛИСТЫ</button> ')
 .replace('<script src="summaries.js"></script><script src="app.js"></script>',`<script src="/planner/app.js?v=${hash}"></script>`)
 .replace('<span class="beta">прототип</span>','')
 .replace('Личный аккаунт · демо','Личный аккаунт')
 .replace('Демо · данные в этом браузере','Данные на сервере');
html=html.replace('</body>','<div id="floating-create"><button type="button" id="floating-create-open" aria-label="Создать запись" aria-haspopup="menu" aria-expanded="false" aria-controls="floating-create-menu"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div></body>');
await writeFile('src/generated/planner.html',html);
await writeFile('public/planner/app.js',script);
await writeFile('public/planner/style.css',style);
console.log('Planner generated from the original prototype');
