export function studentsForSessionScope(students,memberships,scopeId){
  if(!scopeId)return [];
  const members=new Set((memberships||[]).filter(m=>m.halaqa_id===scopeId&&m.status==='active').map(m=>m.student_id));
  return (students||[]).filter(st=>st.halaqa_id===scopeId||members.has(st.id));
}
