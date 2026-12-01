import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankSummary,blankTask} from '../src/lib/model';
import {checklistMessage,summaryMessage,summaryScheduleLabel,taskMessage,taskMessageContent} from '../src/server/messages';
test('Telegram messages identify source, schedule and checklist content without dividers',()=>{
 assert.equal(checklistMessage('Покупки',[{title:'Кофе',done:false},{title:'Молоко',done:true}]),'🔔 Напоминание по чек-листу «Покупки»\n\n⏳ Кофе\n✅ Молоко');
 const summary={...blankSummary(),title:'Незавершённый чек-лист',intro:'Вы планировали сделать',schedule:'daily' as const,time:'10:00'};
 assert.equal(summaryMessage(summary,['Покупки','• Бамболейло']),'📋 Сводка «Незавершённый чек-лист» (Ежедневно в 10:00)\n\nВы планировали сделать\n\nПокупки\n• Бамболейло');
 assert.equal(summaryScheduleLabel({...summary,schedule:'weekly',days:[4,0,4]}),'Пн, Пт в 10:00');
 assert.equal(summaryScheduleLabel({...summary,schedule:'interval',interval:3,start:'2026-12-01'}),'Каждые 3 дн. в 10:00 · с 01.12.2026');
 assert.match(checklistMessage('Пустой',[]),/пока нет пунктов/);
 assert.match(taskMessage({...blankTask(),title:'Дело',date:'2026-12-01'}),/Напоминание о задаче «Дело»/);
});
test('task title links use UTF-16 offsets and preserve literal user text',()=>{
 const task={...blankTask(),title:'🛒 Купить <чай> & «кофе»',type:'reminder' as const};
 const content=taskMessageContent(task,'00000000-0000-4000-8000-000000000000','✅ Выполнено');
 const link=content.entities[0];assert.equal(content.text.slice(link.offset,link.offset+link.length),task.title);assert.match(link.url,/\/planner\?task=/);assert.ok(content.link_preview_options.is_disabled);assert.match(content.text,/\n\n✅ Выполнено$/);assert.doesNotMatch(content.text,/──/);
});
