import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleDays, automaticEnabled, allowsAutomatic } from '../src/features/native/session-schedule.mjs';
test('Android defaults: regular Sun–Fri; programs manual, all days',()=>{assert.deepEqual(scheduleDays(false,null),[7,1,2,3,4,5]);assert.deepEqual(scheduleDays(true,null),[7,1,2,3,4,5,6]);assert.equal(automaticEnabled(false,null),true);assert.equal(automaticEnabled(true,null),false);});
test('configured Saturday, empty set, invalid dates and unavailable scope',()=>{assert.equal(allowsAutomatic('2026-11-28',{halaqa_type:'course',session_weekdays:[6],auto_session_enabled:true}),true);assert.equal(allowsAutomatic('2026-11-28',{halaqa_type:'regular'}),false);assert.equal(allowsAutomatic('2026-11-28',{halaqa_type:'regular',session_weekdays:[]}),false);assert.equal(allowsAutomatic('2026-02-30',{halaqa_type:'regular'}),false);assert.equal(allowsAutomatic('2026-11-28',null),false);});
test('explicit manual and invalid day values',()=>{assert.deepEqual(scheduleDays(false,[6,6,0,8,7]),[7,6]);assert.equal(allowsAutomatic('2026-11-29',{halaqa_type:'regular',auto_session_enabled:false}),false);});
