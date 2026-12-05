import test from 'node:test';
import assert from 'node:assert/strict';
import {recordArgs,creationArgs,decodeDaily,allowedActions} from '../src/features/contests/v2-rules.mjs';
const id='40000000-0000-0000-0000-000000000001',contest='30000000-0000-0000-0000-000000000001',op='50000000-0000-0000-0000-000000000001';
test('record exact RPC arguments and revision; never accept a guardian row or invalid mosque',()=>{
 const row={student_id:id,day:'2026-12-05',prayer:'fajr',fact_revision:2,override_revision:0,can_override:false,status:'qualified'};
 assert.deepEqual(recordArgs(contest,row,'fact','outside_mosque',null,op),{p_op:op,p_contest:contest,p_student:id,p_day:'2026-12-05',p_prayer:'fajr',p_kind:'fact',p_status:'outside_mosque',p_mosque:null,p_expected:2});
 assert.throws(()=>recordArgs(contest,row,'override','excused',null,op));
 assert.throws(()=>recordArgs(contest,{...row,fact_revision:undefined},'fact','not_prayed',null,op));
 assert.throws(()=>recordArgs(contest,row,'fact','in_mosque','',op));
});
test('creation validates scope, bounds, prayers and donor selection',()=>{
 const d={name:'Test',title:'Prayer',conditions:'Valid conditions',reward:'Award',startsOn:'2026-12-05',endsOn:'2027-01-13',prayers:['fajr'],scopeKind:'halaqa',scopeIds:[contest],studentIds:null,excusePolicy:'keep_in_denom',tiePolicy:'shared_rank',winners:3,initialGrace:7,editGrace:3,reviewHours:72,timezone:'Asia/Gaza'};
 assert.equal(creationArgs(d,op,true).p_rules.winners_count,3);
 assert.throws(()=>creationArgs({...d,studentIds:[id]},op,true));
 assert.throws(()=>creationArgs({...d,prayers:['fajr','fajr']},op,false));
 assert.throws(()=>creationArgs({...d,endsOn:'2028-01-13'},op,false));
});
test('daily pages and lifecycle authorization',()=>{
 assert.throws(()=>decodeDaily({rows:[{student_id:id,prayer:'fajr',day:'2026-12-05'},{student_id:id,prayer:'fajr',day:'2026-12-05'}],next_after:null}));
 assert.deepEqual(allowedActions({run_status:'active',can_manage:false,server_day:'2026-12-05',ends_on:'2026-12-06'}),[]);
 assert.ok(allowedActions({run_status:'in_review',can_manage:true,can_signoff:true}).includes('finalize'));
});
