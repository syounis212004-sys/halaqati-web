import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/features/native/roster.js',import.meta.url),'utf8');
function decoder(){
 const start=source.indexOf('  function decodeObservedDuties('),end=source.indexOf('  // ---------------------------------------------------------------- smart plan',start);
 const ctx={};vm.runInNewContext(source.slice(start,end)+'\nthis.decode=decodeObservedDuties;',ctx);return ctx.decode;
}
const row=(kind='hifz',keys=['523:1','525:2'])=>({student_id:'student',plan_id:'plan',activity_key:'hifz',duty:{kind,pages:.13,line_keys:keys}});
const response=(rows)=>({version:1,session_id:'s',source:'observed_before_recitation',rows});
test('accepts only exact observed session evidence, retaining sparse line keys',()=>{
 const d=decoder()('s',response([row()]));assert.equal(d.length,1);assert.deepEqual(Array.from(d[0].duty.line_keys),['523:1','525:2']);
});
test('wrong scope, malformed kind and duplicated lines yield no history',()=>{
 assert.equal(decoder()('other',response([row()])).length,0);
 assert.equal(decoder()('s',response([null,row('review'),row('hifz',['523:1','523:1'])])).length,0);
});
