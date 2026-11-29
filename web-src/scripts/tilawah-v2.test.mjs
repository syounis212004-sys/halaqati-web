import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreTilawahV2, summarizeTilawahV2 } from '../src/features/native/tilawah-v2.mjs';
const a={makharij:5,tajweed:5,waqf_ibtida:5,ward_reviewed:true};
test('matches Android scoring and optional adherence',()=>{
 assert.equal(scoreTilawahV2(a,0),100);assert.equal(scoreTilawahV2({...a,correction_adherence:0},0),77.5);assert.equal(scoreTilawahV2(a,1),92);assert.equal(scoreTilawahV2({...a,ward_reviewed:false},1),82);assert.equal(scoreTilawahV2(a,100),0);
});
test('rejects malformed score inputs',()=>{assert.throws(()=>scoreTilawahV2(a,-1));assert.throws(()=>scoreTilawahV2({...a,tajweed:6},0));assert.throws(()=>scoreTilawahV2({...a,ward_reviewed:null},0));});
test('read-only summary retains stored score, corrected marks and unknown categories',()=>{
 const marks=[{category:'word',occurrences:2,correction_state:'corrected',page:2,word_id:'2:1:1'},{category:'future',occurrences:1,correction_state:'open',page:2}];
 const row={version:2,...a,overall_score:82.5,jali_words:2,jali_letters:0,jali_harakat:0,marks};
 const s=summarizeTilawahV2(row);assert.equal(s.score,82.5);assert.equal(s.marks[0].correction_state,'corrected');assert.equal(s.marks[1].category,'future');assert.equal(s.major,2);assert.equal(summarizeTilawahV2({version:1}),null);assert.equal(summarizeTilawahV2({version:2}).score,null);assert.deepEqual(row.marks,marks);
});
