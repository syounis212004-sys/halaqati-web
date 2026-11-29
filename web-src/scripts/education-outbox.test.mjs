import test from 'node:test';import assert from 'node:assert/strict';
import {educationOperation,pendingEducationScores,replayEducation} from '../src/features/native/education-api.mjs';
const a=educationOperation('a','s','p','general',4),b=educationOperation('b','s','p','general',2),bulk=educationOperation('a','s','p','general',3,true);
test('pending education is scoped by account, student and session',()=>{assert.deepEqual(pendingEducationScores([a,b],'a','s','p'),{general:4});assert.deepEqual(pendingEducationScores([a,b],'a','other','p'),{});assert.deepEqual(pendingEducationScores([a,b],'b','s','p'),{general:2});});
test('bulk never overlays a known score',()=>assert.deepEqual(pendingEducationScores([a,bulk],'a','s','p'),{general:4}));
test('replay rejects wrong owner and uses resolved session ID',async()=>{let calls=[];const db={rpc:async(...x)=>{calls.push(x);return {data:{ok:true,score:4}}}};await assert.rejects(replayEducation(db,a,'b','server'));assert.equal(calls.length,0);assert.equal(await replayEducation(db,a,'a','server'),4);assert.equal(calls[0][1].p_session_id,'server');});
