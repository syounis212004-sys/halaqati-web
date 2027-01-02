import {scoreTilawahV2} from './tilawah-v2.mjs';
export const CATEGORIES=Object.freeze({word:'كلمة',letter:'حرف',harakah:'حركة',madd:'المدود',ghunnah:'الغنة',ikhfa_idgham:'الإخفاء والإدغام',qalqalah:'القلقلة',makharij:'المخارج والصفات',waqf:'الوقف والابتداء',tafkhim:'التفخيم والترقيق'});
const major=['word','letter','harakah'],keys=['jali_words','jali_letters','jali_harakat'];
const validId=id=>/^\d{1,3}:\d{1,3}:\d{1,3}$/.test(id||'')&&String(id).split(':').every((n,i)=>+n>0&&(i!==0||+n<=114));
const validMark=m=>m&&Object.hasOwn(CATEGORIES,m.category)&&validId(m.word_id)&&Number.isInteger(m.page)&&m.page>=1&&m.page<=604&&Number.isInteger(m.occurrences)&&m.occurrences>=1&&m.occurrences<=99;
export function addTilawahMarks(rows,ids,page,category){
 if(!Object.hasOwn(CATEGORIES,category)||!Number.isInteger(page)||page<1||page>604)throw Error('علامة غير صالحة');
 const next=rows.map(m=>m&&typeof m==='object'?structuredClone(m):m);
 for(const id of new Set(ids)){
  if(!validId(id))throw Error('موضع الكلمة غير صالح');
  const mark_id=id+':'+category,i=next.findIndex(m=>validMark(m)&&m.word_id===id&&m.category===category),old=next[i];
  if(old&&(old.page!==page||old.occurrences>=99))throw Error('موضع العلامة أو عدد التكرارات غير صالح');
  const row={...old,mark_id,word_id:id,page,class:major.includes(category)?'major':'minor',category,occurrences:(old?.occurrences||0)+1,correction_state:'open',note:old?.note||'',subtype:old?.subtype||'',previous_mark_id:old?.previous_mark_id??null};
  if(i<0)next.push(row);else next[i]=row;
 }
 if(next.length>512)throw Error('الحد الأقصى 512 علامة');return next;
}
export function toggleTilawahWord(rows,id,page,category,prevRefs){
 if(!Object.hasOwn(CATEGORIES,category)||!Number.isInteger(page)||page<1||page>604)throw Error('علامة غير صالحة');
 if(!validId(id))throw Error('موضع الكلمة غير صالح');
 const existing=rows.find(m=>validMark(m)&&m.word_id===id&&m.category===category);
 if(existing){
  if(existing.page!==page)throw Error('موضع العلامة غير متطابق');
  return rows.filter(m=>!(validMark(m)&&m.word_id===id&&m.category===category&&m.page===page));
 }
 const mark_id=id+':'+category,prev=prevRefs&&prevRefs[mark_id]||null;
 return addTilawahMarks(rows,[id],page,category).map(m=>validMark(m)&&m.mark_id===mark_id&&!m.previous_mark_id&&prev?{...m,previous_mark_id:prev}:m);
}
export function markTilawahSpan(rows,ids,page,category,prevRefs){
 if(!Object.hasOwn(CATEGORIES,category)||!Number.isInteger(page)||page<1||page>604)throw Error('علامة غير صالحة');
 const missing=[];
 for(const id of new Set(ids)){
  if(!validId(id))throw Error('موضع الكلمة غير صالح');
  const old=rows.find(m=>validMark(m)&&m.word_id===id&&m.category===category);
  if(old&&old.page!==page)throw Error('موضع العلامة غير متطابق');
  if(!old)missing.push(id);
 }
 if(!missing.length)return rows;
 const missSet=new Set(missing);
 return addTilawahMarks(rows,missing,page,category).map(m=>validMark(m)&&missSet.has(m.word_id)&&m.category===category&&!m.previous_mark_id&&prevRefs&&prevRefs[m.mark_id]?{...m,previous_mark_id:prevRefs[m.mark_id]}:m);
}
export const toggleTilawahCorrection=(rows,id)=>rows.map(m=>validMark(m)&&m.mark_id===id?{...m,correction_state:m.correction_state==='corrected'?'open':'corrected'}:m);
export const removeTilawahMark=(rows,id)=>rows.filter(m=>!(validMark(m)&&m.mark_id===id));
export const setTilawahOccurrences=(rows,id,count)=>{
 const n=Math.max(1,Math.min(99,Math.trunc(Number(count)||1)));
 return rows.map(m=>validMark(m)&&m.mark_id===id?{...m,occurrences:n}:m);
};
export function addTilawahMarksWithDetails(rows,ids,page,category,{note='',subtype=''}={}){
 const cleanNote=String(note??'').trim().slice(0,500),cleanSub=String(subtype??'').trim().slice(0,80);
 const next=addTilawahMarks(rows,ids,page,category);
 const idSet=new Set(ids);
 return next.map(m=>validMark(m)&&idSet.has(m.word_id)&&m.category===category?{...m,note:cleanNote||m.note||'',subtype:cleanSub||m.subtype||''}:m);
}
export const normalizeHomeworkDone=v=>typeof v==='boolean'?v:null;
export function makeTilawahV2(input,original,revision){
 if(original&&Number(original.version)!==2)throw Error('لا يمكن تحويل تقييم تاريخي');
 if(!revision||typeof input.ward_reviewed!=='boolean')throw Error('حدد مراجعة الورد صراحة');
 const marks=input.marks||[],known=marks.filter(validMark),totals={};
 if(marks.length>512)throw Error('الحد الأقصى 512 علامة');
 for(let i=0;i<keys.length;i++){const k=keys[i],n=input['manual_'+k];if(!Number.isInteger(n)||n<0||n>2147483647)throw Error('عدد الأخطاء غير صالح');totals[k]=Math.min(2147483647,n+known.filter(m=>m.category===major[i]).reduce((s,m)=>s+m.occurrences,0));totals['manual_'+k]=n;}
 if(![input.makharij,input.tajweed,input.waqf_ibtida].every(n=>Number.isInteger(n)&&n>=1&&n<=5))throw Error('حدد درجات التلاوة');
 const lahn_jali=Math.min(2147483647,keys.reduce((s,k)=>s+totals[k],0)),lahn_khafi=known.filter(m=>!major.includes(m.category)).reduce((s,m)=>s+m.occurrences,0),manual_issue_keys=[...new Set(input.manual_issue_keys||[])].sort();
 const homework_done=Object.hasOwn(input,'homework_done')?normalizeHomeworkDone(input.homework_done):normalizeHomeworkDone(original?.homework_done);
 return {...original,version:2,revision,base_revision:original?.revision??null,riwayah:'hafs',...totals,marks,makharij:input.makharij,tajweed:input.tajweed,waqf_ibtida:input.waqf_ibtida,ward_reviewed:input.ward_reviewed,homework_done,correction_adherence:input.correction_adherence??null,previous_lookup_status:input.previous_lookup_status||original?.previous_lookup_status||'unavailable',previous_issue_keys:input.previous_issue_keys||original?.previous_issue_keys||[],previous_record_id:input.previous_record_id??original?.previous_record_id??null,previous_marks:input.previous_marks||original?.previous_marks||[],followed_refs:input.followed_refs||original?.followed_refs||[],manual_issue_keys,issue_keys:[...new Set([...manual_issue_keys,...known.filter(m=>m.correction_state!=='corrected').map(m=>m.category)])].sort(),lahn_jali,lahn_khafi,overall_score:Math.round(scoreTilawahV2(input,lahn_jali)*10)/10,manual_teacher_assessment:true};
}
