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
const response=(rows)=>({version:1,session_id:'s',session_date:'2026-12-07',source:'observed_before_recitation',rows});
test('accepts only exact observed session evidence, retaining sparse line keys',()=>{
 const d=decoder()('s',response([row()]),'2026-12-07');assert.equal(d.length,1);assert.deepEqual(Array.from(d[0].duty.line_keys),['523:1','525:2']);
});
test('wrong scope, malformed kind and duplicated lines yield no history',()=>{
 assert.equal(decoder()('other',response([row()]),'2026-12-07').length,0);
 assert.equal(decoder()('s',response([null,row('review'),row('hifz',['523:1','523:1'])]),'2026-12-07').length,0);
});

const plans=fs.readFileSync(new URL('../src/features/plans/runtime.js',import.meta.url),'utf8');
function historicalContext(){
 const start=plans.indexOf('function isHistoricalDutySession('),end=plans.indexOf('function smartPlanSessionWidget(');
 const ctx={};
 vm.runInNewContext((start<0?'':plans.slice(start,end))+'\nthis.isHistorical=typeof isHistoricalDutySession==="function"?isHistoricalDutySession:null;',ctx);
 return ctx;
}
test('a reopened prior-day session is historical, not a mutable current assignment',()=>{
 const {isHistorical}=historicalContext();
 assert.equal(typeof isHistorical,'function');
 assert.equal(isHistorical({status:'open',session_date:'2026-12-06'},new Date('2026-12-06T22:30:00Z')),true);
 assert.equal(isHistorical({status:'open',session_date:'2026-12-07'},new Date('2026-12-06T22:30:00Z')),false);
 assert.equal(isHistorical({status:'closed',session_date:'2026-12-07'},new Date('2026-12-06T22:30:00Z')),true);
});
test('observations from an altered session date are not shown',()=>{
 assert.equal(decoder()('s',{...response([row()]),session_date:'2026-12-06'},'2026-12-07').length,0);
});
test('a historical widget never requests the current plan',()=>{
 const start=plans.indexOf('function smartPlanSessionWidget('),end=plans.indexOf('function injectSmartPlanSessionWidgets(',start);
 const ctx={isHistoricalDutySession:()=>true,smartPlanForSession:()=>{throw Error('historical mutable plan') }};
 vm.runInNewContext(plans.slice(start,end)+'\nthis.widget=smartPlanSessionWidget;',ctx);
 assert.match(ctx.widget({}, {status:'open',session_date:'2026-01-01'}),/لقطة تاريخية/);
});
test('historical read for an open prior-day session rejects an out-of-date response',async()=>{
 const start=source.indexOf('  function decodeObservedDuties('),end=source.indexOf('  // ---------------------------------------------------------------- smart plan',start);
 const se={id:'s',status:'open',session_date:'2026-12-06'};
 const ctx={R:{},uid:()=> 'owner',sessionOf:()=>se,state:{sessionView:'s',networkVerified:true},sid_:String,
  canManage:()=>true,isProgramSession:()=>false,isLesson:()=>false,isHistoricalDutySession:()=>true,isLocalSessionId:()=>false,
  navigator:{onLine:true},db:{rpc:async()=>({data:{...response([row()]),session_date:'2026-12-05'}})}};
 vm.runInNewContext(source.slice(start,end)+'\nthis.load=loadObservedDuties;',ctx);
 await ctx.load('s');assert.equal(ctx.R.dutyHistory?.rows?.length,0);
});
test('sparse observed duty does not imply a continuous range',()=>{
 const start=source.indexOf('  function decodeObservedDuties('),end=source.indexOf('  // ---------------------------------------------------------------- smart plan',start);
 const ctx={};
 vm.runInNewContext(source.slice(start,end)+'\nthis.group=typeof observedDutyLineGroups==="function"?observedDutyLineGroups:null;',ctx);
 assert.equal(typeof ctx.group,'function');
 assert.equal(ctx.group(['525:2','525:3','523:1','523:4']),'525:2–3، 523:1، 523:4');
});
test('changing historical report activity keeps the manual range empty',()=>{
 const start=source.indexOf('  NS.setType=function('),end=source.indexOf('  NS.cnt=',start);
 const ctx={NS:{},R:{rec:{seId:'s',sid:'st',type:'new_hifz'}},sessionOf:()=>({status:'open',session_date:'2026-12-06'}),
  matchesSession:()=>true,$id:()=>null,isHistoricalDutySession:()=>true,snapshotFor:()=>{throw Error('historical mutable plan')},drawRec:()=>{}};
 vm.runInNewContext(source.slice(start,end),ctx);
 ctx.NS.setType('review_near');
 assert.equal(ctx.R.rec.range,null);
 assert.equal(ctx.R.rec.planId,null);
});
test('historical read cannot outlive a session-association change',async()=>{
 const start=source.indexOf('  function decodeObservedDuties('),end=source.indexOf('  // ---------------------------------------------------------------- smart plan',start);
 const se={id:'s',status:'closed',session_date:'2026-12-07',halaqa_id:'a'};
 let resolve;
 const ctx={R:{},uid:()=> 'owner',sessionOf:()=>se,state:{sessionView:'s',networkVerified:true},sid_:String,
  canManage:()=>true,isProgramSession:()=>false,isLesson:()=>false,isHistoricalDutySession:()=>true,isLocalSessionId:()=>false,
  navigator:{onLine:true},db:{rpc:()=>new Promise(r=>{resolve=r})}};
 vm.runInNewContext(source.slice(start,end)+'\nthis.load=loadObservedDuties;',ctx);
 const pending=ctx.load('s');se.halaqa_id='b';resolve({data:response([row()])});await pending;
 assert.equal(ctx.R.dutyHistory,null);
});
test('legacy historical widget reuses authenticated observed evidence when available',()=>{
 const start=plans.indexOf('function smartPlanSessionWidget('),end=plans.indexOf('function injectSmartPlanSessionWidgets(',start);
 const ctx={isHistoricalDutySession:()=>true,smartPlanForSession:()=>{throw Error('historical mutable plan')},
  window:{NSR:{historicalDutyHtml:(session,studentId)=>session.id==='s'&&studentId==='st'?'المقرر المرصود: 525:2':null}}};
 vm.runInNewContext(plans.slice(start,end)+'\nthis.widget=smartPlanSessionWidget;',ctx);
 assert.match(ctx.widget({id:'st'}, {id:'s',status:'closed'}),/المقرر المرصود: 525:2/);
});
