const STUDENT_FIELDS=['id','halaqa_id','full_name','national_id','phone','school_grade','date_of_birth','gender','guardian_phone','guardian_email','category_id','status','enrollment_date','program_name','address','notes','track_code','photo_path','target_pages_weekly','target_review_pages_weekly'];
export function enrollmentArgs(id,row,programs=[]){
 if(!id||!row?.halaqa_id||String(row.full_name||'').trim().length<2)throw Error('بيانات التسجيل غير صالحة');
 const ids=[...new Set(programs)];if(ids.length>50||ids.some(x=>!x||x===row.halaqa_id))throw Error('البرامج المختارة غير صالحة');
 const student={id};for(const k of STUDENT_FIELDS)if(k!=='id'&&Object.hasOwn(row,k))student[k]=row[k];
 return {p_student_id:id,p_halaqa_id:row.halaqa_id,p_student:student,p_program_ids:ids};
}
export function reportScopeIds(scope,requested='all'){
 const hs=(scope?.hs||[]).filter(h=>h.active!==false&&!h.archived_at),program=h=>!!h.halaqa_type&&h.halaqa_type!=='regular';
 let ids=hs.filter(h=>scope.selectedId?h.id===scope.selectedId:scope.kind==='program'?program(h):scope.kind==='regular'?!program(h):true).map(h=>h.id);
 if(requested!=='all')ids=ids.filter(id=>id===requested);return [...new Set(ids)].sort();
}
export function reportStudentIds(students,memberships,scopeIds,records=[]){
 const ids=new Set(scopeIds),members=new Set((memberships||[]).filter(m=>ids.has(m.halaqa_id)&&m.status==='active').map(m=>m.student_id));
 const seen=new Set((records||[]).map(r=>r.student_id));return (students||[]).filter(s=>ids.has(s.halaqa_id)||members.has(s.id)||seen.has(s.id)).map(s=>s.id);
}
