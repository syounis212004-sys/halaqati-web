const labels={hifz:'الحفظ',sard:'السرد',tathbit:'التثبيت',review:'المراجعة'};
const types={hifz:['new_hifz','hifz'],sard:['sard'],tathbit:['tathbit','review_far'],review:['review','review_near','review_far']};
const positive=v=>v!=null&&Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
const number=v=>v!=null&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const date=v=>String(v||'').slice(0,10);
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
export function studentPhaseSummary({plan,studentId,phases=[],states=[],records=null,today}){
 const byState=new Map(states.filter(s=>s.student_id===studentId).map(s=>[s.phase_id,s]));
 const rows=phases.filter(p=>p.plan_id===plan.id&&['active','completed'].includes(p.status)&&types[p.phase_type]&&byState.get(p.id)?.status!=='skipped').map(p=>{
  const s=byState.get(p.id)||{},start=date(s.start_date_override||p.start_date),end=date(s.end_date_override||p.end_date),frozen=number(s.frozen_completed_pages);
  const base=positive(s.target_pages_override)??positive(p.target_pages)??(p.goal_mode==='juz'&&positive(p.target_units)!=null?Number(p.target_units)*20:null);
  const target=positive(s.frozen_target_pages)??(base==null?null:base+(number(s.carry_shortfall_pages)||0));
  const closed=s.status==='completed'||p.status==='completed'||frozen!==null;
  const active=!closed&&start<=today&&today<=end;
  let actual=null,doneToday=null;
  if(Array.isArray(records)){
   const unique=new Map(records.filter(r=>r.id&&r.student_id===studentId).map(r=>[r.id,r]));
   const accepted=[...unique.values()].filter(r=>{
    const se=Array.isArray(r.sessions)?r.sessions[0]:r.sessions,d=date(r.session_date||se?.session_date),sd=r.selection_data||{},phaseTag=r.phase_id||sd.smart_plan_phase_id,planTag=r.plan_id||sd.smart_plan_id||sd.plan_id;
    return !!d&&start<=d&&d<=end&&d<=today&&se?.status!=='cancelled'&&(!se?.halaqa_id||se.halaqa_id===plan.halaqa_id)&&(!planTag||planTag===plan.id)&&(!phaseTag||phaseTag===p.id)&&types[p.phase_type].includes(r.activity_type)&&['good','very_good','excellent'].includes(r.evaluation)&&number(r.pages_count)!==null;
   });
   actual=round(accepted.reduce((n,r)=>n+Number(r.pages_count),0));doneToday=round(accepted.filter(r=>date(r.session_date||(Array.isArray(r.sessions)?r.sessions[0]:r.sessions)?.session_date)===today).reduce((n,r)=>n+Number(r.pages_count),0));
  }
  const done=closed&&frozen!==null&&frozen>0?frozen:actual??(frozen===0?null:frozen),pct=done!==null&&target!==null?round(done/target*100):null;
  let daily=null;
  if(active&&done!==null&&target!==null){
   const weekdays=new Set(p.schedule_weekdays||[]),now=new Date(today+'T00:00:00Z');
   if(Number.isFinite(now.getTime())&&weekdays.has(now.getUTCDay())){
    let days=0;for(const d=new Date(now);date(d.toISOString())<=end&&days<370;d.setUTCDate(d.getUTCDate()+1)){if(weekdays.has(d.getUTCDay()))days++;if((d-now)/86400000>370)break;}
    daily=round(Math.max(0,target-done)/Math.max(1,days));
   }else daily=0;
  }
  return {id:p.id,type:p.phase_type,label:labels[p.phase_type],start,end,active,closed,target,done,doneToday,pct,daily,frozen,actual,surplus:done!=null&&target!=null?round(Math.max(0,done-target)):null,discrepancy:frozen!==null&&actual!==null&&Math.abs(frozen-actual)>.05};
 }).sort((a,b)=>a.start.localeCompare(b.start));
 return {rows,current:rows.find(r=>r.active)||rows.filter(r=>r.start<=today).at(-1)||rows[0]||null};
}
