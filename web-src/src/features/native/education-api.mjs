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
