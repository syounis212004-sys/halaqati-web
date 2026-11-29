import test from 'node:test';
import assert from 'node:assert/strict';
import { groupEducationHistory } from '../src/features/native/education-history.mjs';
test('groups only valid ratings by session and preserves missing general scores',()=>{
  const rows=[{session_id:'a',metric:'general',score:4,sessions:{session_date:'2026-11-28',title:'لقاء'}},{session_id:'a',metric:'behavior',score:5,sessions:{session_date:'2026-11-28',title:'لقاء'}},{session_id:'b',metric:'listening',score:3,sessions:{session_date:'2026-11-29'}},{session_id:'b',metric:'general',score:0,sessions:{session_date:'2026-11-29'}},{session_id:'c',metric:'general',score:5,sessions:null}];
  assert.deepEqual(groupEducationHistory(rows),[{id:'b',date:'2026-11-29',title:'',scores:{listening:3}},{id:'a',date:'2026-11-28',title:'لقاء',scores:{general:4,behavior:5}}]);
});
test('empty history is empty',()=>assert.deepEqual(groupEducationHistory([]),[]));
