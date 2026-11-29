import test from 'node:test';
import assert from 'node:assert/strict';
import { studentsForSessionScope } from '../src/features/native/roster-membership.mjs';
const students=[{id:'a',halaqa_id:'regular'},{id:'b',halaqa_id:null},{id:'c',halaqa_id:'regular'},{id:'d',halaqa_id:'program'}];
const memberships=[{student_id:'a',halaqa_id:'program',status:'active'},{student_id:'b',halaqa_id:'program',status:'active'},{student_id:'c',halaqa_id:'program',status:'withdrawn'},{student_id:'hidden',halaqa_id:'program',status:'active'}];
test('program includes active secondary participants without expanding visible students',()=>assert.deepEqual(studentsForSessionScope(students,memberships,'program').map(s=>s.id),['a','b','d']));
test('regular scope preserves primary students and excludes unrelated participants',()=>assert.deepEqual(studentsForSessionScope(students,memberships,'regular').map(s=>s.id),['a','c']));
test('unknown scope fails closed',()=>assert.deepEqual(studentsForSessionScope(students,memberships,null),[]));
