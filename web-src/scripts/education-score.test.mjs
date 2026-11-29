import test from 'node:test';
import assert from 'node:assert/strict';
import { validEducationScore, educationScoreLabel, educationEligible, educationBulkCandidates } from '../src/features/native/education-score.mjs';

test('Android metric validation and unset score',()=>{
  assert.equal(educationScoreLabel(null),'غير مقيّم');
  assert.equal(validEducationScore('general',0),false);
  assert.equal(validEducationScore('general',5),true);
  assert.equal(validEducationScore('hifz',4),false);
  for(const metric of ['commitment','listening','participation','behavior','comprehension'])assert.equal(validEducationScore(metric,3),true);
  for(const score of [null,undefined,'3',3.5,NaN,6])assert.equal(validEducationScore('general',score),false);
});
test('only present and late students are eligible; bulk never replaces existing general scores',()=>{
  assert.deepEqual(['present','late','absent','excused',null].map(educationEligible),[true,true,false,false,false]);
  assert.deepEqual(educationBulkCandidates({a:'present',b:'late',c:'absent',d:'present',e:'present'},{d:{general:4},e:{behavior:3}}),['a','b','e']);
});
test('labels are identical to Android',()=>{
  assert.deepEqual([1,2,3,4,5].map(educationScoreLabel),['يحتاج متابعة','مقبول','جيد','جيد جدًا','ممتاز']);
});
