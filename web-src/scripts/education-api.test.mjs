import test from 'node:test';
import assert from 'node:assert/strict';
import { saveEducationRating, loadEducationRatings } from '../src/features/native/education-api.mjs';
test('saves exact RPC payload and trusts confirmed score',async()=>{
 const calls=[];const db={rpc:async(...a)=>{calls.push(a);return {data:{ok:true,score:4}}}};
 assert.equal(await saveEducationRating(db,'s','p','general',3,true),4);
 assert.deepEqual(calls,[['rc_save_education_score_v12',{p_session_id:'s',p_student_id:'p',p_metric:'general',p_score:3,p_only_unrated:true}]]);
});
test('rejects invalid score and unconfirmed writes',async()=>{
 let calls=0;const db={rpc:async()=>{calls++;return {data:{ok:false}}}};
 await assert.rejects(saveEducationRating(db,'s','p','general',0));assert.equal(calls,0);
 await assert.rejects(saveEducationRating(db,'s','p','general',3));assert.equal(calls,1);
});
test('does not invent missing scores',async()=>{
 const db={from:()=>({select:()=>({eq:()=>({eq:async()=>({data:[{metric:'general',score:4},{metric:'invalid',score:3},{metric:'behavior',score:0}]})})})})};
 assert.deepEqual(await loadEducationRatings(db,'s','p'),{general:4});
});
