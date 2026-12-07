import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=path=>fs.readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
test('confirmed Android marks are not resent while saving a different report row',async()=>{
 const code=src('core/runtime.js');const fn=code.slice(code.indexOf('async function syncReportPayload('),code.indexOf('async function applyOfflineOperation('));
 let writes=[],deleted=[];
 const ctx={ensureSyncSessionExists:async()=> 'session',isUuid:()=>true,normalizeRecitationInputMethod:v=>v,
  db:{from:table=>({upsert:async d=>{writes.push([table,d]);return {}},delete:()=>({in:async(_,ids)=>{deleted.push(...ids);return {}}})})}};
 vm.runInNewContext(fn,ctx);
 await ctx.syncReportPayload({sessionId:'session',attendance:{},note:{},rows:[{dbId:'mark',preserveExistingMushaf:true,data:{selection_data:{mushaf_marks_v1:{revision:'old'}}}}],existingRecIds:['mark']},{});
 assert.deepEqual(writes.map(x=>x[0]),['attendance_records','student_daily_notes']);assert.deepEqual(deleted,[]);
});
test('note patch is scoped and never sends selection_data or activity_type',async()=>{
 const code=src('core/runtime.js');const fn=code.slice(code.indexOf('async function applyOfflineOperation('),code.indexOf("  if((op.type==='master_upsert'"))+"}";
 let updated,filters=[];
 const query={eq(k,v){filters.push([k,v]);return this},select(){return this},single:async()=>({data:{id:'record'}})};
 const ctx={resolveSessionId:x=>x,isUuid:()=>true,db:{from:()=>({update:d=>{updated=d;return query}})}};
 vm.runInNewContext(fn,ctx);await ctx.applyOfflineOperation({type:'recitation_marked_note',payload:{id:'record',student_id:'student',session_id:'session',teacher_note:'note'}},{});
 assert.equal(JSON.stringify(updated),JSON.stringify({teacher_note:'note'}));
 assert.deepEqual(filters,[['id','record'],['student_id','student'],['session_id','session']]);
});
test('last recitation for a historical session excludes later records',()=>{
 const code=src('features/plans/runtime.js');const fn=code.slice(code.indexOf('function smartPlanLastRecitation('),code.indexOf('function smartPlanRecitationRangeText('));
 const ctx={smartPlanMemoKey:(...x)=>x.join(':'),smartPlanRenderMemo:{active:false},smartPlanStudentRecitations:()=>[{id:'old',session_date:'2026-12-05'},{id:'future',session_date:'2026-12-07'}],smartPlanDateOfRecord:r=>r.session_date,smartPlanActivityMatchesType:()=>true,today:()=> '2026-12-07'};
 vm.runInNewContext(fn,ctx);assert.equal(ctx.smartPlanLastRecitation({id:'s'},{plan_type:'hifz'},'2026-12-06').id,'old');
});
