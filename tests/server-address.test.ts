import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serverOrigin} from '../src/lib/server-address';
test('server address accepts hosts and explicit HTTP while rejecting paths and credentials',()=>{
 assert.equal(serverOrigin('planner.amoraura.ru'),'https://planner.amoraura.ru');
 assert.equal(serverOrigin('https://planner.amoraura.ru/'),'https://planner.amoraura.ru');
 assert.equal(serverOrigin('http://192.168.1.61:3080'),'http://192.168.1.61:3080');
 for(const invalid of ['', 'javascript:alert(1)','https://user:password@example.com','https://example.com/api','https://example.com?token=test','https://example.com/#x'])assert.throws(()=>serverOrigin(invalid));
});
