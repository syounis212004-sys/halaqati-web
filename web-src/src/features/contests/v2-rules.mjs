import {validate,normalizeDate} from './rules.mjs';
export const PRAYERS={fajr:'الفجر',dhuhr:'الظهر',asr:'العصر',maghrib:'المغرب',isha:'العشاء'};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const requireValue=(ok,msg)=>{if(!ok)throw new Error(msg)};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&normalizeDate(v)===v&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const unique=v=>Array.isArray(v)&&new Set(v).size===v.length;
const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
export function recordArgs(contest,row,kind,status,mosque,op){
 requireValue(uuid(contest)&&uuid(row.student_id)&&uuid(op)&&date(row.day)&&Object.hasOwn(PRAYERS,row.prayer),'سجل رصد غير صالح');
 requireValue(kind==='fact'||kind==='override','نوع غير صالح');
 requireValue(row.status!=='suspended'&&Number.isInteger(row.fact_revision)&&row.fact_revision>=0,'الرصد غير متاح');
 requireValue(kind!=='override'||row.can_override===true,'الأعذار غير متاحة');
 const expected=kind==='fact'?row.fact_revision:row.override_revision;
 requireValue(Number.isInteger(expected)&&expected>=0,'حدّث السجل أولًا');
 requireValue((kind==='fact'?['in_mosque','outside_mosque','not_prayed']:['excused','condition_unmet','none']).includes(status),'حالة غير صالحة');
 const value=typeof mosque==='string'?mosque.trim():null;
 requireValue(status==='in_mosque'?!!value&&value.length<=120:!value,'تحقق من المسجد');
 return {p_op:op,p_contest:contest,p_student:row.student_id,p_day:row.day,p_prayer:row.prayer,p_kind:kind,p_status:status,p_mosque:status==='in_mosque'?value:null,p_expected:expected};
}
export function creationArgs(d,op,donor=false){
 const s=normalizeDate(d.startsOn),e=normalizeDate(d.endsOn);
 requireValue(uuid(op)&&Object.keys(validate(d)).length===0&&date(s)&&date(e)&&e>=s&&(Date.parse(e)-Date.parse(s))/86400000<=364,'بيانات المسابقة أو المدة غير صالحة');
 requireValue(['halaqa','multiple_halaqas','center','association'].includes(d.scopeKind)&&unique(d.scopeIds)&&d.scopeIds.length>=1&&d.scopeIds.length<=500&&d.scopeIds.every(uuid)&&(d.scopeKind==='multiple_halaqas'||d.scopeIds.length===1),'نطاق غير صالح');
 requireValue(d.studentIds===null||(!donor&&unique(d.studentIds)&&d.studentIds.length>=1&&d.studentIds.length<=10000&&d.studentIds.every(uuid)),'اختيار مشاركين غير صالح');
 requireValue(unique(d.prayers)&&d.prayers.length>=1&&d.prayers.length<=5&&d.prayers.every(p=>Object.hasOwn(PRAYERS,p)),'اختر الصلوات');
 requireValue(['keep_in_denom','exclude_from_denom'].includes(d.excusePolicy)&&['shared_rank','streak_then_shared','rate_then_shared'].includes(d.tiePolicy),'قواعد غير صالحة');
 requireValue(integer(d.winners,1,5000)&&integer(d.initialGrace,0,365)&&integer(d.editGrace,0,365)&&integer(d.reviewHours,1,8760),'حدود رقمية غير صالحة');
 requireValue([d.minRate,d.minCoverage].every(v=>v==null||integer(v,0,100)),'النسبة خارج النطاق');
 const late=d.lateJoin||null;
 requireValue(!late||(date(late)&&late>=s&&late<=e),'موعد الانضمام غير صالح');
 const mosques=d.mosques??null;
 requireValue(mosques===null||(unique(mosques)&&mosques.length>0&&mosques.length<=100&&mosques.every(m=>typeof m==='string'&&m.trim().length>=1&&m.trim().length<=120)),'قائمة المساجد غير صالحة');
 return {p_op_id:op,p_meta:{name:d.name.trim(),title:d.title.trim(),conditions:d.conditions.trim(),reward:d.reward.trim()},p_scope_kind:d.scopeKind,p_scope_ids:[...d.scopeIds].sort(),p_student_ids:d.studentIds===null?null:[...d.studentIds].sort(),p_rules:{starts_on:s,ends_on:e,timezone:d.timezone||'Asia/Gaza',prayers:[...d.prayers].sort(),approved_mosques:mosques,excuse_policy:d.excusePolicy,tie_policy:d.tiePolicy,winners_count:d.winners,initial_grace_days:d.initialGrace,edit_grace_days:d.editGrace,review_hours:d.reviewHours,min_rate:d.minRate??null,min_coverage:d.minCoverage??null,late_join_until:late,show_rank_to_guardian:!!d.showRank,achievement_certificates:!!d.achievement}};
}
export function decodeDaily(page){
 requireValue(page&&Array.isArray(page.rows)&&(page.next_after==null||uuid(page.next_after)),'صفحة رصد غير صالحة');
 const keys=new Set();
 for(const row of page.rows){
  requireValue(uuid(row.student_id)&&date(row.day)&&Object.hasOwn(PRAYERS,row.prayer),'سجل غير صالح');
  const key=row.student_id+':'+row.prayer;requireValue(!keys.has(key),'سجل مكرر');keys.add(key);
 }
 return page;
}
export function allowedActions(c){
 const status=c.run_status||c.approval_status, out=[];
 if(c.can_manage===true){
  if(status==='pending')out.push('approve','reject');
  if(['active','upcoming','paused'].includes(status)){
   if(c.server_day>c.ends_on)out.push('begin_review');
   else if(status==='paused')out.push('resume');
   else if(c.server_day>=c.starts_on)out.push('pause');
   out.push('cancel');
  }
  if(status==='in_review')out.push('begin_review','finalize');
  if(status==='finalized')out.push('archive','reopen');
  if(status==='archived')out.push('reopen');
 }
 if(status==='in_review'&&c.can_signoff===true)out.push('signoff');
 return out;
}
