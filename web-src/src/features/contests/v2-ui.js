/* Competition V2 candidate: server-authorized, account-bound online views.
   Legacy announcements and the existing application-wide offline machinery are unchanged. */
(function(){
'use strict';
const R=window.RC50,C=R?.contests,L=window.ContestV2Rules;
if(!C||!L||C.v2)return;
const e=R.e,legacyBody=C.bodyFor,account=()=>state?.user?.id||state?.profile?.id||null;
const V=C.v2={owner:null,legacy:false,filter:'active',contests:[],selected:null,day:null,rows:[],results:[],next:null,resultVersion:null,notice:'',busy:false,selection:new Set(),pending:null,setup:null};
const labels={active:'نشطة',upcoming:'قادمة',paused:'معلقة',in_review:'قيد المراجعة',finalized:'معتمدة',archived:'مؤرشفة',cancelled:'ملغاة',pending:'بانتظار الاعتماد',rejected:'مرفوضة',qualified:'محقق للشروط',in_mosque:'في المسجد',outside_mosque:'خارج المسجد',not_prayed:'لم يصلِّ',unrecorded:'غير مرصودة',excused:'بعذر',condition_unmet:'لم يحقق الشروط',suspended:'معلّقة',none:'إزالة الحكم',not_enrolled:'غير مشارك'};
const actions={approve:'اعتماد المسابقة',reject:'رفض الطلب',pause:'إيقاف مؤقت',resume:'استئناف',cancel:'إلغاء المسابقة',begin_review:'بدء أو تحديث المراجعة',signoff:'تأكيد اكتمال الرصد',finalize:'اعتماد النتائج',archive:'أرشفة',reopen:'إعادة فتح النتائج'};
const status=c=>c.run_status||c.approval_status;
const online=()=>navigator.onLine!==false;
function reset(owner){for(const id of ['cv2record','cv2create','cv2progress','cv2manage'])if(document.getElementById(id))R.closeSheet(id);Object.assign(V,{recording:null,createPending:null,management:null,correctionRows:[],loadedScope:null,freshView:false,owner,legacy:false,filter:'active',contests:[],selected:null,day:null,rows:[],results:[],next:null,resultVersion:null,notice:'',busy:false,selection:new Set(),pending:null,setup:null});}
function requireAccount(owner=V.owner){if(!owner||owner!==account())throw new Error('تغيّر الحساب النشط');}
async function rpc(name,args={},owner=V.owner){
 requireAccount(owner);if(!online())throw new Error('يلزم الاتصال بالإنترنت لهذه العملية على الويب');
 const response=await R.rpc(name,args);requireAccount(owner);return response;
}
const uid=()=>crypto.randomUUID();
const get=id=>document.getElementById(id)?.value||'';
const checked=name=>[...document.querySelectorAll('input[name="'+name+'"]:checked')].map(x=>x.value);
const msg=(id,text)=>{const el=document.getElementById(id);if(el){el.textContent=text;el.hidden=!text;}};
const err=ex=>String(ex?.message||'تعذر تنفيذ العملية');
const btn=(label,handler,kind)=>R.btn(label,'RC50.contests.v2.'+handler,kind);
const errorBox=(id)=>'<div id="'+id+'" class="rc114-notice danger" hidden role="alert"></div>';
const missing=ex=>/PGRST202|Could not find the function|42883/i.test(err(ex));
const dateInput=(id,label,value)=>'<label class="dn-field">'+e(label)+'<input type="date" id="'+id+'" value="'+e(value||'')+'"></label>';
const textInput=(id,label,value,type='text')=>'<label class="dn-field">'+e(label)+'<input type="'+type+'" id="'+id+'" value="'+e(value??'')+'"></label>';
const option=(value,label)=>'<option value="'+e(value)+'">'+e(label)+'</option>';
const checks=(name,items,chosen=[])=>items.map(x=>'<label class="dn-check"><input type="checkbox" name="'+name+'" value="'+e(x.id)+'" '+(chosen.includes(x.id)?'checked':'')+'><span>'+e(x.name)+'</span></label>').join('');
const prayerChecks=(name,prayers=Object.keys(L.PRAYERS),chosen=[])=>checks(name,prayers.map(id=>({id,name:L.PRAYERS[id]})),chosen);
V.useLegacy=()=>{V.legacy=true;V.selected=null;render()};
V.useV2=()=>{V.legacy=false;V.selected=null;render()};
V.filterBy=f=>{V.filter=f;V.selected=null;render()};
V.back=()=>{V.selected=null;V.rows=[];V.results=[];V.next=null;V.selection.clear();render()};
const notice=()=>{const s=V.notice;V.notice='';return s?'<p class="rc114-notice info" role="status">'+e(s)+'</p>':''};
function listHtml(role){
 const filters=[['active','نشطة'],['upcoming','قادمة'],['approval','اعتماد'],['archive','أرشيف']];
 const visible=V.contests.map((c,i)=>({c,i})).filter(({c})=>V.filter==='active'?['active','paused','in_review'].includes(status(c)):V.filter==='approval'?['pending','rejected'].includes(status(c)):V.filter==='archive'?['finalized','archived','cancelled'].includes(status(c)):status(c)==='upcoming');
 return notice()+'<div class="dn-actions">'+(['admin','teacher','supervisor','observer'].includes(role)?btn('إنشاء مسابقة صلاة','openCreate()'):'')+btn('الإعلانات السابقة','useLegacy()','tonal')+'</div>'+
 R.pills(filters,V.filter,'RC50.contests.v2.filterBy')+(visible.length?visible.map(({c,i})=>'<article class="dn-card rc114-card"><div class="rc114-head"><h3>'+e(c.name)+'</h3><span class="rc114-pill neutral">'+e(labels[status(c)]||status(c))+'</span></div><p>'+e(c.title)+'</p><small><bdi dir="ltr">'+e(c.starts_on)+' — '+e(c.ends_on)+'</bdi></small><div class="dn-actions">'+btn('عرض التفاصيل','open('+i+')')+'</div></article>').join(''):R.card(R.empty('لا مسابقات في هذا القسم')));
}
async function readPage(append=false){
 const c=V.selected;if(!c)return;const owner=V.owner,after=append?V.next:null,version=V.resultVersion;
 const final=['finalized','archived'].includes(status(c));
 V.rows=[];V.results=[];V.next=null;V.resultVersion=null;V.selection.clear();V.freshView=false;
 if(final){
  const page=await rpc('contest_v2_results',{p_contest:c.id,p_after_student:after,p_limit:100});
  if(!Array.isArray(page?.rows))throw new Error('رد نتائج غير صالح');
  if(append&&page.result_version!==version)throw new Error('تغيرت نسخة النتائج؛ حدّث الصفحة');
  const combined=page.rows;if(new Set(combined.map(x=>x.student_key)).size!==combined.length)throw new Error('تكررت نتائج؛ حدّث الصفحة');
  V.results=combined;V.resultVersion=page.result_version;V.next=page.next_after||null;
 }else if(['active','upcoming','paused','in_review'].includes(status(c))){
  const page=L.decodeDaily(await rpc('contest_v2_daily',{p_contest:c.id,p_day:V.day,p_after_student:after,p_limit:100}));
  const combined=page.rows;if(new Set(combined.map(x=>x.student_id+':'+x.prayer)).size!==combined.length)throw new Error('تكررت سجلات؛ حدّث الكشف');
  V.rows=combined;V.next=page.next_after||null;
 }
 requireAccount(owner);V.freshView=true;
}
V.open=async i=>{if(V.busy)return;V.selected=V.contests[i];if(!V.selected)return;V.day=[V.selected.server_day,V.selected.ends_on].sort()[0];if(V.day<V.selected.starts_on)V.day=V.selected.starts_on;V.busy=true;try{await readPage()}catch(ex){V.notice=err(ex)}finally{V.busy=false;render()}};
V.refresh=async()=>{if(V.busy)return;V.busy=true;try{await readPage()}catch(ex){V.rows=[];V.results=[];V.notice=err(ex)}finally{V.busy=false;render()}};
V.more=async()=>{if(V.busy||!V.next)return;V.busy=true;try{await readPage(true)}catch(ex){V.notice=err(ex)}finally{V.busy=false;render()}};
V.changeDay=()=>{const d=get('cv2day');if(d){V.day=d;V.refresh()}};
V.select=(i,checked)=>{if(checked&&V.selection.size>=100){const el=document.getElementById('cv2select'+i);if(el)el.checked=false;return;}if(checked)V.selection.add(i);else V.selection.delete(i);const el=document.getElementById('cv2bulkCount');if(el)el.textContent=String(V.selection.size)};
const editable=row=>Number.isInteger(row.fact_revision)&&row.status!=='suspended';
function detailHtml(){
 const c=V.selected,final=['finalized','archived'].includes(status(c));
 let html=notice()+'<div class="dn-actions">'+btn('العودة','back()','tonal')+btn('تحديث','refresh()','tonal')+'</div><article class="dn-card"><h3>'+e(c.name)+'</h3><p>'+e(labels[status(c)]||status(c))+'</p><p>'+e(c.title)+'</p>';
 for(const action of L.allowedActions(c))html+=btn(actions[action],'action(\''+action+'\')','tonal');
 if(c.can_manage||state?.profile?.role==='supervisor')html+=btn('الإدارة والتصحيحات','manage()','tonal');
 html+='</article>';
 if(final){
  html+='<h3>النتائج المعتمدة</h3>'+V.results.map((r,i)=>'<article class="dn-card"><h4>'+e(r.name_snapshot)+'</h4><p>النقاط: '+e(r.points)+' من '+e(r.counted)+(r.rank==null?'':' — المركز '+e(r.rank))+'</p>'+btn('التقويم','progress('+i+',true)','tonal')+(r.winner?btn('شهادة المركز','certificate('+i+',\'rank\')','tonal'):'')+(r.eligible&&r.points>0&&c.achievement_certificates?btn('شهادة الإنجاز','certificate('+i+',\'achievement\')','tonal'):'')+'</article>').join('');
 }else if(['active','upcoming','paused','in_review'].includes(status(c))){
  html+=dateInput('cv2day','اليوم',V.day)+btn('عرض اليوم','changeDay()','tonal')+'<div class="dn-actions">'+btn('رصد جماعي','bulk()')+'<span class="dn-muted">محدد: <span id="cv2bulkCount">'+V.selection.size+'</span></span></div>';
  let last=null;
  for(let i=0;i<V.rows.length;i++){const r=V.rows[i];if(last!==r.student_id){if(last!==null)html+='</article>';last=r.student_id;html+='<article class="dn-card"><h4>'+e(r.name)+'</h4>'+btn('تقدم الطالب','progress('+i+',false)','tonal');}
   html+='<div class="dn-actions" style="align-items:center"><span>'+e(L.PRAYERS[r.prayer])+': '+e(labels[r.status]||r.status)+'</span>'+(editable(r)?'<label class="dn-check"><input type="checkbox" id="cv2select'+i+'" '+(V.selection.has(i)?'checked':'')+' onchange="RC50.contests.v2.select('+i+',this.checked)">تحديد</label>'+btn('رصد','record('+i+')','tonal'):'')+'</div>';
  }if(last!==null)html+='</article>';
 }
 if(V.next)html+=btn('الصفحة التالية','more()','tonal');
 if(!V.rows.length&&!V.results.length)html+=R.card(R.empty('لا سجلات متاحة ضمن النطاق'));
 return html;
}
C.bodyFor=async role=>{
 const owner=account();if(V.owner!==owner)reset(owner);
 if(V.legacy)return btn('مسابقات الصلاة','useV2()','tonal')+await legacyBody(role);
 if(!online())return R.card(R.empty('مسابقات الصلاة على الويب تحتاج اتصالًا للتحقق من الصلاحيات'))+await legacyBody(role);
 try{
  const cap=await rpc('contest_v2_capabilities',{},owner);
  if(cap?.version!==1||cap.enabled!==true)return legacyBody(role);
  const list=await rpc('contest_v2_list',{},owner);
  if(!Array.isArray(list))throw new Error('قائمة غير صالحة');
  V.contests=list;
  if(V.selected){const old=V.selected;V.selected=list.find(c=>c.id===old.id)||null;if(!V.selected){V.rows=[];V.results=[];V.selection.clear();}else if(!V.freshView||status(old)!==status(V.selected)||old.result_version!==V.selected.result_version)await readPage();}requireAccount(owner);V.freshView=false;
  return V.selected?detailHtml():listHtml(role);
 }catch(ex){V.rows=[];V.results=[];V.selected=null;V.selection.clear();if(missing(ex))return legacyBody(role);return R.card(R.empty(err(ex)))+btn('الإعلانات السابقة','useLegacy()','tonal')+btn('إعادة المحاولة','useV2()');}
};
V.action=async wire=>{
 if(V.busy||!V.selected||!L.allowedActions(V.selected).includes(wire))return;
 const c=V.selected;let reason=null;
 if(!['approve','signoff','finalize'].includes(wire)){reason=prompt('سبب الإجراء');if(reason==null)return;reason=reason.trim();if(reason.length<3||reason.length>500){V.notice='اكتب سببًا من 3 إلى 500 حرف';render();return;}}
 else if(!confirm(actions[wire]+'؟'))return;
 const key=c.id+':'+wire+':'+String(reason)+':'+c.review_version;
 const op=V.pending?.key===key?V.pending.op:uid();V.pending={key,op};V.busy=true;
 try{
  if(['approve','reject'].includes(wire))await rpc('contest_v2_decide',{p_op_id:op,p_contest_id:c.id,p_decision:wire,p_reason:reason});
  else if(['signoff','finalize'].includes(wire))await rpc('contest_v2_'+wire,{p_op:op,p_contest:c.id,p_review:c.review_version});
  else if(['begin_review','reopen'].includes(wire))await rpc('contest_v2_'+wire,{p_op:op,p_contest:c.id,p_reason:reason});
  else await rpc('contest_v2_transition',{p_op:op,p_contest:c.id,p_action:wire,p_reason:reason});
  V.pending=null;V.selected=null;V.notice='تم تنفيذ القرار';
 }catch(ex){V.notice=err(ex)}finally{V.busy=false;render()}
};
V.record=i=>V.recordSheet([i]);V.bulk=()=>{const ids=[...V.selection];if(!ids.length){V.notice='اختر السجلات المطلوب رصدها';render();return;}V.recordSheet(ids)};
V.recordSheet=indices=>{
 if(V.recording?.payload){R.sheet('cv2record','إعادة إرسال الرصد','<p>هناك دفعة لم يتأكد حفظها؛ أعد إرسالها بنفس المعرفات.</p>'+errorBox('cv2recorderr'),R.btn('إغلاق',"RC50.closeSheet('cv2record')",'text')+btn('إعادة الإرسال','submitRecord()'));return;}
 const rows=indices.map(i=>V.rows[i]);if(rows.some(r=>!r||!editable(r)))return;
 V.recording={contest:V.selected.id,rows,payload:null,owner:V.owner};
 const choices=['in_mosque','outside_mosque','not_prayed',...(rows.every(r=>r.can_override===true)?['excused','condition_unmet','none']:[])];
 R.sheet('cv2record','رصد '+rows.length+' سجل', '<p>اختر حالة واحدة للسجلات المحددة. لن يُرسل أي سجل دون تأكيد.</p><label class="dn-field">الحالة<select id="cv2status">'+choices.map(x=>option(x,labels[x])).join('')+'</select></label>'+textInput('cv2mosque','اسم المسجد (عند الصلاة في المسجد)','')+errorBox('cv2recorderr'),R.btn('إلغاء',"RC50.closeSheet('cv2record')",'text')+btn('حفظ الرصد','submitRecord()'));
};
V.submitRecord=async()=>{
 const draft=V.recording;if(!draft||V.busy)return;
 try{
  requireAccount(draft.owner);
  if(!draft.payload){const status=get('cv2status'),kind=['excused','condition_unmet','none'].includes(status)?'override':'fact';
   draft.payload=draft.rows.map(r=>L.recordArgs(draft.contest,r,kind,status,status==='in_mosque'?get('cv2mosque'):null,uid()));
   for(const id of ['cv2status','cv2mosque'])document.getElementById(id).disabled=true;
  }
  V.busy=true;let results;
  if(draft.payload.length===1)results=[await rpc('contest_v2_record',draft.payload[0],draft.owner)];
  else results=await rpc('contest_v2_record_batch',{p_contest:draft.contest,p_items:draft.payload.map(x=>({op_id:x.p_op,student_id:x.p_student,day:x.p_day,prayer:x.p_prayer,kind:x.p_kind,status:x.p_status,mosque:x.p_mosque,expected_revision:x.p_expected}))},draft.owner);
  if(!Array.isArray(results)||results.length!==draft.payload.length)throw new Error('لم يؤكد الخادم جميع السجلات');
  let saved=0,review=0,failed=0;results.forEach((x,i)=>{if(x.status==='saved'&&x.revision===draft.payload[i].p_expected+1)saved++;else if(x.status==='correction_requested'&&x.correction_id)review++;else failed++});
  if(failed){msg('cv2recorderr','حُفظ '+saved+'، مراجعة '+review+'، غير مؤكّد '+failed+'. أعد إرسال نفس الدفعة دون تعديل.');return;}
  R.closeSheet('cv2record');V.recording=null;V.notice='حُفظ '+saved+'، أُرسل للمراجعة '+review;V.busy=false;await V.refresh();
 }catch(ex){msg('cv2recorderr',err(ex)+' — إعادة المحاولة تحفظ نفس معرّفات العمليات.')}finally{V.busy=false}
};
V.progress=async(i,final)=>{
 const row=final?V.results[i]:V.rows[i];if(!row)return;
 try{const d=await rpc('contest_v2_progress',{p_contest:V.selected.id,p_student:final?row.student_key:row.student_id});if(!d.available)throw new Error('التقدم غير متاح');
 R.sheet('cv2progress','تقدم الطالب','<p>النقاط: '+e(d.score?.points??'—')+' من '+e(d.score?.counted??'—')+'</p>'+(d.calendar||[]).map(x=>'<div class="dn-card">'+e(x.day)+' — '+e(L.PRAYERS[x.prayer])+' — '+e(labels[x.status]||x.status)+'</div>').join(''),R.btn('إغلاق',"RC50.closeSheet('cv2progress')",'text'));
 }catch(ex){V.notice=err(ex);render()}
};
V.certificate=async(i,kind)=>{
 const r=V.results[i],c=V.selected;if(!r||!c||V.busy)return;const issue=c.can_manage===true;
 if(issue&&!confirm('إصدار شهادة رسمية من النسخة المعتمدة؟'))return;
 V.busy=true;
 try{const d=await rpc(issue?'contest_v2_issue_certificate':'contest_v2_certificate',{p_contest:c.id,p_student:r.student_key,p_kind:kind,...(issue?{p_version:V.resultVersion}:{})});
 if(!d.available)throw new Error(d.reason==='rank_hidden'?'عرض الرتبة غير مفعّل':'الشهادة غير متاحة');
 V.notice='الشهادة الرسمية: '+d.record.certificate_number+' — تنزيل PDF عبر الويب غير متاح بعد';
 }catch(ex){V.notice=err(ex)}finally{V.busy=false;render()}
};
V.openCreate=async()=>{
 if(V.busy)return;if(V.createPending){R.sheet('cv2create','إعادة إرسال الطلب','<p>الطلب السابق لم يتأكد حفظه بعد.</p>'+errorBox('cv2createerr'),R.btn('إغلاق',"RC50.closeSheet('cv2create')",'text')+btn('إعادة الإرسال','submitCreate()'));return;}V.busy=true;
 try{V.setup=await rpc('contest_v2_setup');if(!V.setup.can_create)throw new Error('الإنشاء غير متاح');
 const d=new Date().toISOString().slice(0,10);V.createPending=null;
 R.sheet('cv2create','إنشاء مسابقة صلاة',textInput('cv2name','الاسم','')+textInput('cv2title','العنوان','')+textInput('cv2conditions','الشروط','')+textInput('cv2reward','الجوائز','')+
 dateInput('cv2start','البداية',d)+dateInput('cv2end','النهاية',d)+'<fieldset class="rc114-set"><legend>الصلوات</legend>'+prayerChecks('cv2prayer',Object.keys(L.PRAYERS),['fajr'])+'</fieldset>'+
 '<label class="dn-field">النطاق<select id="cv2scope" onchange="RC50.contests.v2.scopeChanged()">'+[['halaqa','حلقة'],['multiple_halaqas','عدة حلقات'],['center','مركز'],['association','جمعية']].map(x=>option(...x)).join('')+'</select></label><div id="cv2scopeItems"></div>'+btn('تحميل المشاركين','loadStudents()','tonal')+'<div id="cv2participants"></div>'+
 textInput('cv2mosques','المساجد المعتمدة مفصولة بفواصل (اختياري)','')+'<label class="dn-field">الأعذار<select id="cv2excuse">'+option('keep_in_denom','تبقى في المقام دون نقاط')+option('exclude_from_denom','تستبعد من المقام')+'</select></label>'+
 '<label class="dn-field">التعادل<select id="cv2tie">'+option('shared_rank','مراكز مشتركة')+option('streak_then_shared','الاستمرار ثم مشترك')+option('rate_then_shared','النسبة ثم مشترك')+'</select></label>'+
 textInput('cv2winners','عدد المكرمين',3,'number')+textInput('cv2initial','مهلة الرصد بالأيام',7,'number')+textInput('cv2edit','مهلة التعديل بالأيام',3,'number')+textInput('cv2review','المراجعة بالساعات',72,'number')+textInput('cv2rate','حد النسبة (اختياري)','','number')+textInput('cv2coverage','حد التغطية (اختياري)','','number')+dateInput('cv2late','آخر موعد انضمام (اختياري)','')+
 '<label class="dn-check"><input id="cv2rank" type="checkbox">إظهار ترتيب الابن</label><label class="dn-check"><input id="cv2achievement" type="checkbox">شهادة إنجاز للمؤهلين</label>'+errorBox('cv2createerr'),R.btn('إلغاء',"RC50.closeSheet('cv2create')",'text')+btn('إرسال للاعتماد','submitCreate()'));
 V.scopeChanged();
 }catch(ex){V.notice=err(ex);render()}finally{V.busy=false}
};
V.scopeChanged=()=>{
 const kind=get('cv2scope'),key=kind==='center'?'centers':kind==='association'?'associations':'halaqas',items=V.setup?.[key]||[];
 V.loadedScope=null;
 document.getElementById('cv2scopeItems').innerHTML=items.map(x=>'<label class="dn-check"><input type="'+(kind==='multiple_halaqas'?'checkbox':'radio')+'" name="cv2scopeid" value="'+e(x.id)+'">'+e(x.name)+'</label>').join('');
 document.getElementById('cv2participants').innerHTML='';
};
V.loadStudents=async()=>{
 if(V.busy)return;V.busy=true;
 try{const kind=get('cv2scope'),ids=checked('cv2scopeid').sort();const d=await rpc('contest_v2_setup',{p_scope_kind:kind,p_scope_ids:ids});V.loadedScope={kind,ids};
 document.getElementById('cv2participants').innerHTML='<p>المتاحون: '+e(d.participant_count)+'</p><label class="dn-check"><input type="checkbox" id="cv2all" checked '+(d.all_only?'disabled':'')+'>الجميع</label>'+(d.all_only?'':checks('cv2student',d.students||[]));
 }catch(ex){msg('cv2createerr',err(ex))}finally{V.busy=false}
};
V.submitCreate=async()=>{
 if(V.busy)return;
 try{
  if(!V.createPending){
   const kind=get('cv2scope'),ids=checked('cv2scopeid').sort();
   if(!V.loadedScope||kind!==V.loadedScope.kind||JSON.stringify(ids)!==JSON.stringify(V.loadedScope.ids))throw new Error('حمّل المشاركين للنطاق المختار أولًا');
   const int=id=>get(id)===''?null:Number(get(id)),mosques=get('cv2mosques').split(/[,،]/).map(x=>x.trim()).filter(Boolean);
   const d={name:get('cv2name'),title:get('cv2title'),conditions:get('cv2conditions'),reward:get('cv2reward'),startsOn:get('cv2start'),endsOn:get('cv2end'),prayers:checked('cv2prayer'),scopeKind:kind,scopeIds:ids,studentIds:document.getElementById('cv2all')?.checked?null:checked('cv2student'),timezone:'Asia/Gaza',mosques:mosques.length?[...new Set(mosques)]:null,excusePolicy:get('cv2excuse'),tiePolicy:get('cv2tie'),winners:int('cv2winners'),initialGrace:int('cv2initial'),editGrace:int('cv2edit'),reviewHours:int('cv2review'),minRate:int('cv2rate'),minCoverage:int('cv2coverage'),lateJoin:get('cv2late'),showRank:document.getElementById('cv2rank').checked,achievement:document.getElementById('cv2achievement').checked};
   V.createPending=creationArgsSafe(d);if(!confirm('إرسال الطلب إلى مسؤول النظام للاعتماد؟')){V.createPending=null;return;}
   document.querySelectorAll('#cv2create input,#cv2create select').forEach(x=>x.disabled=true);
  }
  V.busy=true;const result=await rpc('contest_v2_create',V.createPending);if(result?.approval_status!=='pending'||!result.id)throw new Error('لم يؤكد الخادم إنشاء الطلب');
  V.createPending=null;R.closeSheet('cv2create');V.filter='approval';V.notice='أُرسلت المسابقة للاعتماد';render();
 }catch(ex){msg('cv2createerr',err(ex))}finally{V.busy=false}
};
function creationArgsSafe(d){return L.creationArgs(d,uid(),state?.profile?.role==='observer')}
V.manage=async()=>{
 const c=V.selected;if(!c)return;
 try{const q=await rpc('contest_v2_corrections',{p_contest:c.id,p_after:null,p_limit:100});V.correctionRows=q.rows||[];
 let html='<h3>التصحيحات المعلقة</h3>'+V.correctionRows.map((x,i)=>'<article class="dn-card"><b>'+e(x.name_snapshot)+'</b><p>'+e(x.day)+' — '+e(L.PRAYERS[x.prayer])+' — '+e(labels[x.proposed_status]||x.proposed_status)+'</p>'+(x.can_decide?btn('اعتماد','decideCorrection('+i+',true)')+btn('رفض','decideCorrection('+i+',false)','tonal'):'')+'</article>').join('');
 if(c.can_manage){
  V.management=await rpc('contest_v2_manage',{p_contest:c.id});const m=V.management;
  if(m.available){
   html+='<h3>المشاركون</h3>'+m.participants.map((x,i)=>'<div class="dn-card">'+e(x.name)+(x.left_on?' — منسحب':x.live?btn('انسحاب','participant('+i+',false)','tonal'):'')+'</div>').join('')+'<h3>طلاب متاحون</h3>'+m.eligible.map((x,i)=>'<div class="dn-card">'+e(x.name)+btn('إضافة','participant('+i+',true)','tonal')+'</div>').join('');
   html+='<h3>التفويضات</h3>'+m.recorders.map((x,i)=>'<div class="dn-card">'+e(x.name)+' — '+e(x.from)+' / '+e(x.until)+(x.active?btn('سحب','revoke('+i+')','tonal'):' — مسحوب')+'</div>').join('');
   html+='<h4>تفويض راصد</h4><label class="dn-field">الراصد<select id="cv2actor">'+m.staff.map(x=>option(x.id,x.name)).join('')+'</select></label><label class="dn-field">الحلقة<select id="cv2h">'+m.scopes.filter(x=>x.id).map(x=>option(x.id,x.name)).join('')+'</select></label>'+prayerChecks('cv2assignPrayer',m.prayers,m.prayers)+dateInput('cv2from','من',m.starts_on)+dateInput('cv2until','إلى',m.ends_on)+btn('تعيين الراصد','assign()');
   html+='<h4>تعليق الصلوات</h4>'+dateInput('cv2suspendday','اليوم',c.server_day)+prayerChecks('cv2suspendPrayer',m.prayers,[])+btn('تعليق','suspend(true)','tonal')+btn('استئناف','suspend(false)','tonal');
  }
 }
 R.sheet('cv2manage','إدارة المسابقة',html+errorBox('cv2manageerr'),R.btn('إغلاق',"RC50.closeSheet('cv2manage')",'text'));
 }catch(ex){V.notice=err(ex);render()}
};
async function managementWrite(name,args){
 if(V.busy)return;V.busy=true;
 try{const key=JSON.stringify({name,args});const op=V.pending?.key===key?V.pending.op:uid();V.pending={key,op};await rpc(name,{p_op:op,...args});V.pending=null;R.closeSheet('cv2manage');V.notice='تم حفظ الإجراء';await V.manage();}
 catch(ex){msg('cv2manageerr',err(ex))}finally{V.busy=false}
}
V.decideCorrection=(i,approve)=>{const q=V.correctionRows?.[i];if(q&&confirm(approve?'اعتماد التصحيح؟':'رفض التصحيح؟'))managementWrite('contest_v2_review_correction',{p_correction:q.id,p_approve:approve,p_expected:q.current_revision})};
V.participant=(i,enroll)=>{const p=(enroll?V.management?.eligible:V.management?.participants)?.[i],reason=prompt('سبب الإجراء');if(p&&reason?.trim())managementWrite('contest_v2_participation',{p_contest:V.selected.id,p_students:[p.id],p_action:enroll?'enroll':'withdraw',p_reason:reason.trim()})};
V.assign=()=>{if(confirm('تأكيد تفويض الراصد؟'))managementWrite('contest_v2_assign_recorder',{p_contest:V.selected.id,p_actor:get('cv2actor'),p_halaqa:get('cv2h'),p_prayers:checked('cv2assignPrayer'),p_from:get('cv2from'),p_until:get('cv2until'),p_active:true})};
V.revoke=i=>{const a=V.management?.recorders?.[i];if(a&&confirm('سحب التفويض؟'))managementWrite('contest_v2_assign_recorder',{p_contest:V.selected.id,p_actor:a.actor_id,p_halaqa:a.halaqa_id,p_prayers:a.prayers,p_from:a.from,p_until:a.until,p_active:false})};
V.suspend=active=>{const reason=prompt('سبب الإجراء');if(reason?.trim())managementWrite('contest_v2_suspend',{p_contest:V.selected.id,p_day:get('cv2suspendday'),p_prayers:checked('cv2suspendPrayer'),p_active:active,p_reason:reason.trim()})};
})();
