import { validEducationScore } from './education-score.mjs';

export async function saveEducationRating(db,sessionId,studentId,metric,score,onlyUnrated=false){
  if(!sessionId||!studentId||!validEducationScore(metric,score))throw new Error('درجة أو معيار غير صالح');
  const {data,error}=await db.rpc('rc_save_education_score_v12',{p_session_id:sessionId,p_student_id:studentId,p_metric:metric,p_score:score,p_only_unrated:onlyUnrated===true});
  if(error)throw error;
  if(data?.ok!==true||!validEducationScore(metric,data.score))throw new Error('لم يؤكد الخادم حفظ التقييم');
  return data.score;
}

export async function loadEducationRatings(db,sessionId,studentId){
  const {data,error}=await db.from('educational_assessments').select('metric,score').eq('session_id',sessionId).eq('student_id',studentId);
  if(error)throw error;
  return Object.fromEntries((data||[]).filter(row=>validEducationScore(row.metric,row.score)).map(row=>[row.metric,row.score]));
}

export function educationOperation(owner,sessionId,studentId,metric,score,onlyUnrated=false){
 if(!owner||!sessionId||!studentId||!validEducationScore(metric,score))throw new Error('بيانات تقييم غير صالحة');
 const key=`edu:${owner}:${sessionId}:${studentId}:${metric}`;
 return {type:'education',key,dedupeKey:key,payload:{owner,session_id:sessionId,student_id:studentId,metric,score,only_unrated:onlyUnrated===true}};
}
export function pendingEducationScores(ops,owner,sessionId,studentId,confirmed={}){
 const scores={...confirmed};
 if(!owner)return scores;
 for(const op of ops||[]){
  const p=op.payload;
  if(op.type!=='education'||p?.owner!==owner||p.session_id!==sessionId||p.student_id!==studentId||!validEducationScore(p.metric,p.score))continue;
  if(p.only_unrated&&Object.hasOwn(scores,p.metric))continue;
  scores[p.metric]=p.score;
 }
 return scores;
}
export async function replayEducation(db,op,owner,sessionId){
 const p=op?.payload;
 if(op?.type!=='education'||!owner||p?.owner!==owner||!sessionId)throw new Error('عملية تقييم لا تخص الحساب الحالي أو الجلسة غير متاحة');
 return saveEducationRating(db,sessionId,p.student_id,p.metric,p.score,p.only_unrated);
}
