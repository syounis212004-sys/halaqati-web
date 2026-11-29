import { validEducationScore } from './education-score.mjs';
export function groupEducationHistory(rows){
  const groups=new Map();
  for(const row of rows||[]){
    const s=row.sessions;
    if(!row.session_id||!s||!/^\d{4}-\d{2}-\d{2}$/.test(s.session_date||'')||!validEducationScore(row.metric,row.score))continue;
    if(!groups.has(row.session_id))groups.set(row.session_id,{id:row.session_id,date:s.session_date,title:s.title||'',scores:{}});
    groups.get(row.session_id).scores[row.metric]=row.score;
  }
  return [...groups.values()].sort((a,b)=>b.date.localeCompare(a.date)||String(a.id).localeCompare(String(b.id)));
}
export async function loadStudentEducationHistory(db,studentId){
  if(!studentId)throw new Error('الطالب غير محدد');
  const {data,error}=await db.from('educational_assessments').select('session_id,metric,score,sessions!inner(session_date,title)').eq('student_id',studentId).order('updated_at',{ascending:false}).limit(120);
  if(error)throw error;
  return groupEducationHistory(data);
}
