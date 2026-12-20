import {scoreMushafV2 as score} from '../src/features/native/mushaf-v2.mjs'
import assert from 'node:assert/strict'
const m=(kind,word=1,position=0)=>({kind,word,position,surah:2,ayah:5,page:2})
const word=m('WORD'), hint=m('PROMPT'), letter=m('LETTER',1,1)
assert.deepEqual(score(15,[word,hint,letter,m('WORD',2)]),
 {quarters:4,prompts:0,overLimit:false,safety:80,points:0.75})
assert.deepEqual(score(15,[hint,hint]),
 {quarters:0,prompts:1,overLimit:false,safety:90,points:0.88})
assert.equal(score(15,[letter,m('HARAKAH',1,2)]).quarters,2)
assert.equal(score(15,[m('ADDITION')]).quarters,2)
assert.equal(score(45,[hint,m('PROMPT',2),m('PROMPT',3)]).safety,69.9)
assert.throws(()=>score(15,[m('PROMPT',1,2)]))
