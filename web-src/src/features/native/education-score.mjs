export const EDUCATION_GENERAL='general';
export const EDUCATION_DETAILS=Object.freeze([['commitment','الالتزام'],['listening','الاستماع والانتباه'],['participation','المشاركة والتفاعل'],['behavior','السلوك'],['comprehension','الاستيعاب']].map(Object.freeze));
const keys=new Set([EDUCATION_GENERAL,...EDUCATION_DETAILS.map(([key])=>key)]);
const labels=['غير مقيّم','يحتاج متابعة','مقبول','جيد','جيد جدًا','ممتاز'];
export function validEducationScore(metric,score){return keys.has(metric)&&Number.isInteger(score)&&score>=1&&score<=5;}
export function educationScoreLabel(score){return validEducationScore(EDUCATION_GENERAL,score)?labels[score]:labels[0];}
export function educationEligible(attendance){return attendance==='present'||attendance==='late';}
export function educationBulkCandidates(attendance,scores){return Object.keys(attendance).filter(id=>educationEligible(attendance[id])&&!Object.hasOwn(scores[id]??{},EDUCATION_GENERAL));}
