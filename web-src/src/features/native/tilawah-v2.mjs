const rating=v=>Number.isInteger(v)&&v>=0&&v<=5;
const count=v=>Number.isSafeInteger(v)&&v>=0;
export function scoreTilawahV2(a,major){
 const ratings=[a.makharij,a.tajweed,a.waqf_ibtida];
 if(a.correction_adherence!=null)ratings.push(a.correction_adherence);
 if(!ratings.every(rating)||typeof a.ward_reviewed!=='boolean'||!count(major))throw new Error('Invalid tilawah V2 score');
 return Math.min(100,Math.max(0,90*ratings.reduce((s,n)=>s+n,0)/(ratings.length*5)+(a.ward_reviewed?10:0)-8*major));
}
export function summarizeTilawahV2(a){
 if(Number(a?.version)!==2)return null;
 const counts=[a.jali_words,a.jali_letters,a.jali_harakat];
 return {score:typeof a.overall_score==='number'&&Number.isFinite(a.overall_score)?a.overall_score:null,major:counts.every(count)?counts.reduce((s,n)=>s+n,0):null,marks:Array.isArray(a.marks)?a.marks.filter(m=>m&&typeof m==='object').map(m=>({...m})):[]};
}
