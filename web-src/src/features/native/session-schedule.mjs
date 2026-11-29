export const WEEKDAYS=[[7,'الأحد'],[1,'الاثنين'],[2,'الثلاثاء'],[3,'الأربعاء'],[4,'الخميس'],[5,'الجمعة'],[6,'السبت']];
export function scheduleDays(program,configured){return WEEKDAYS.map(([n])=>n).filter(n=>Array.isArray(configured)?configured.includes(n):program||n!==6);}
export function automaticEnabled(program,configured){return typeof configured==='boolean'?configured:!program;}
export function allowsAutomatic(date,scope){
  if(!scope||scope.active===false||scope.archived_at||!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const d=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)return false;
  const program=!!scope.halaqa_type&&scope.halaqa_type!=='regular';
  return automaticEnabled(program,scope.auto_session_enabled)&&scheduleDays(program,scope.session_weekdays).includes(d.getUTCDay()||7);
}
