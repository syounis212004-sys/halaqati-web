/* RC27.40 native screens: management — web twin of HalaqasManagementScreen (+ Members/Staff/Delete/Halaqa/Categories dialogs),
   SupervisionNativeScreen (+ SupervisorVisitDialog/ScorePicker) and UsersScreen (+ AccountStatusBadge, Role/Reject/Delete dialogs,
   GuardianLinkDialog) from ManagementScreens.kt / CoreScreens.kt. Replaces halaqasPage / supervisionPage / usersPage and reuses the
   legacy data layer (state, db, saveMasterLocal, deleteMasterLocal, loadAll, refreshAdminUsers). See docs/NATIVE_PORT_BRIEF.md. */
(function(){
'use strict';
const G=window.NGM={};
const h=s=>NX.h(s), ic=(n,s,c)=>NX.icon(n,s,c);
const $i=id=>document.getElementById(id);
const mst=()=>window.RC27&&RC27.master||null;
const allStudents=()=>(mst()&&mst().students)||state.students||[];
const stActive=s=>s&&s.status!=='withdrawn';
const isDesk=()=>document.documentElement.getAttribute('data-view')==='desktop';
const err=e=>{
  const msg=String((e&&e.message)||e||''),code=String((e&&e.code)||''),low=`${code} ${msg} ${String((e&&e.details)||'')}`.toLowerCase();
  if(code==='23503'||/\b23503\b/.test(low)||low.includes('violates foreign key constraint')||low.includes('still referenced')){
    return /still referenced|update or delete on table/i.test(low)
      ?'لا يمكن الحذف لأن هذا السجل مرتبط ببيانات أخرى (طلاب أو جلسات أو تقارير)'
      :'القيمة المرجعية غير موجودة أو تم حذفها';
  }
  if(code==='23505'||/\b23505\b/.test(low)||low.includes('duplicate key value'))return 'هذا السجل مسجّل مسبقاً';
  return msg;
};
const todayStr=()=>typeof today==='function'?today():new Date().toISOString().slice(0,10);
const monthStr=()=>typeof monthStart==='function'?monthStart():todayStr().slice(0,8)+'01';
const addMonthStr=()=>{const d=new Date();d.setMonth(d.getMonth()+1);return d.toISOString().slice(0,10)};
const online=()=>navigator.onLine!==false;
const hasDb=()=>typeof db!=='undefined'&&!!db;
const num=v=>{const n=Number(v);return Number.isFinite(n)?(Math.round(n*10)/10).toString():'0'};
function soft(page){if(state.page===page&&!document.querySelector('dialog[open]'))try{render()}catch(_e){}}
function setTitle(t){const e=$i('pageTitle');if(e)e.textContent=t}
async function chk(p){const r=await p;if(r&&r.error)throw r.error;return r}
const stop='event.stopPropagation();';
/* RC86: rows saved by an older version hold the literal text "null"; never show it. */
const cs=v=>v==null||String(v).trim()==='null'?'':String(v).trim();
const isLogo=v=>!!safeImgSrc(v);
/* RC86: a logo is compressed to a 384px JPEG under about 100 KB (same limit as the app). */
function compressLogo(file){return window.RC86.photo(file,{size:384,square:false})}
const hqPair=t=>t==='training'?['#1451A3','#3F8EE0']:t==='course'?['#B5471C','#E88A4B']:(t==='tajweed'||t==='tilawah')?['#0B6B7A','#2BB3C0']:t==='other'?['#5B3FA3','#8E6BE0']:['#084F39','#0B6E4F'];
function endNotice(x){
  if((x.halaqa_type||'regular')==='regular'||!cs(x.ends_on))return '';
  const d=Math.round((new Date(String(x.ends_on).slice(0,10)+'T00:00:00')-new Date(new Date().toISOString().slice(0,10)+'T00:00:00'))/864e5);
  if(d>7)return '';
  return NX.notice(d<0?`انتهى تاريخ هذا البرنامج منذ ${-d} يومًا. أنهِه بالأرشفة أو مدّد تاريخه.`:d===0?'ينتهي هذا البرنامج اليوم.':`ينتهي هذا البرنامج بعد ${d} أيام.`,d<0?'warning':'info');
}

/* ================= shared small components ================= */
const smallStat=(label,value)=>`<div class="ngm-stat"><b>${h(value)}</b><span>${h(label)}</span></div>`;
const chipGrid=items=>`<div class="ngm-chipgrid">${items.map(i=>NX.chip(i.label,{...i,check:i.check===true})).join('')}</div>`;
const tile=(icon)=>`<span class="ngm-tile">${ic(icon,24)}</span>`;
const li=(inner,cls='')=>`<div class="ngm-li ${cls}">${inner}</div>`;
const closeDlg=id=>NX.closeDialog(id);

/* ============================================================
   1) HalaqasManagementScreen
   ============================================================ */
const HQ={arch:false,sel:null,mem:null,memAt:0,msg:null};
const typeCanon=t=>t==='tajweed'?'tilawah':(t==='other'?'course':(t||'regular'));
const TYPE_LABEL=t=>({tajweed:'التلاوة والتجويد',tilawah:'التلاوة والتجويد',training:'دورة تأهيلية',course:'دورة',other:'برنامج'}[t]||'حلقة أساسية');
const isArch=x=>!!x&&!!x.archived_at&&String(x.archived_at)!=='null';
const memRows=()=>HQ.mem||(window.RC27&&RC27.memberships)||[];

function loadMem(force){
  if(!hasDb()||!online())return;
  if(!force&&Date.now()-HQ.memAt<15000)return;
  HQ.memAt=Date.now();
  Promise.resolve(db.from('student_halaqa_memberships').select('student_id,halaqa_id,status,membership_type,joined_at').limit(10000)).then(r=>{
    if(r&&!r.error){HQ.mem=r.data||[];soft('halaqas')}
  }).catch(()=>{});
}
function hqData(x){
  const hid=x.id,sts=allStudents().filter(stActive);
  const addIds=new Set(memRows().filter(m=>m.halaqa_id===hid&&(m.status||'active')==='active').map(m=>m.student_id));
  const primary=sts.filter(s=>s.halaqa_id===hid);
  const list=[...primary,...sts.filter(s=>addIds.has(s.id)&&s.halaqa_id!==hid)];
  const cats=(state.categories||[]).filter(c=>c.halaqa_id===hid&&c.active!==false);
  const tIds=(state.halaqaTeachers||[]).filter(t=>t.halaqa_id===hid).map(t=>t.teacher_id);
  const sIds=typeof supervisorIdsForHalaqa==='function'?supervisorIdsForHalaqa(hid):(state.halaqaSupervisors||[]).filter(t=>t.halaqa_id===hid).map(t=>t.supervisor_id);
  const nm=(ids,role,fb)=>(state.users||[]).filter(u=>ids.includes(u.id)&&(!role||u.role===role||true)).map(u=>u.full_name||fb).join('، ');
  const tNames=nm(tIds,'teacher','محفّظ'),sNames=nm(sIds,'supervisor','مشرف');
  const tathbit=list.filter(s=>s.track_code==='tathbit').length;
  return {primary,list,addIds,cats,tIds,sIds,tNames,sNames,tathbit,general:list.length-tathbit};
}
function hqMeta(x){
  if((x.halaqa_type||'regular')==='regular')return '';
  const lab=(list,k)=>(list.find(e=>e[0]===k)||[0,k==='open'?'مستوى مفتوح':k==='general_hifz'?'حفظ عام':k])[1];
  return [cs(x.program_specialization)&&lab(SPECS,x.program_specialization),cs(x.program_level)&&lab(LEVELS,x.program_level),cs(x.program_stage)&&lab(STAGES,x.program_stage),cs(x.assessment_type)&&x.assessment_type!=='none'&&lab(ASSESS,x.assessment_type)].filter(v=>v&&v!=='null').join(' · ');
}
function hqKebab(x){
  const arc=isArch(x),act=x.active!==false;
  return NX.kebab([
    {label:'تعديل الحلقة',icon:'Edit',onclick:()=>G.hqEdit(x.id)},
    {label:isLogo(x.logo_path)?'تغيير شعار الحلقة':'إضافة شعار للحلقة',icon:'AddPhotoAlternate',onclick:()=>G.logo(x.id)},
    {label:'تعيين الطاقم',icon:'GroupAdd',onclick:()=>G.staff(x.id)},
    {label:act?'إيقاف الحلقة':'تفعيل الحلقة',icon:act?'PauseCircle':'PlayCircle',onclick:()=>G.toggleActive(x.id)},
    {label:arc?'استعادة الحلقة من الأرشيف':'أرشفة الحلقة',icon:arc?'Restore':'Archive',onclick:()=>G.archive(x.id)},
    {label:'خيارات متقدمة: حذف نهائي',icon:'DeleteForever',danger:true,onclick:()=>G.del(x.id)}
  ],{title:'إجراءات الحلقة'});
}
function hqStatus(x){return isArch(x)?NX.pill('مؤرشفة','neutral'):x.active!==false?NX.pill('نشطة','success'):NX.pill('موقوفة','neutral')}
function hqHead(x,big){
  const type=x.halaqa_type||'regular',meta=hqMeta(x),g=hqPair(type),admin=isOwner();
  const place=[cs(x.location),cs(x.schedule_text)].filter(Boolean).join(' · ')||'المكان والبرنامج غير محددين';
  const logo=isLogo(x.logo_path)?`<img class="ngm-logo" src="${safeImgSrc(x.logo_path)}" alt="">`:`<span class="ngm-logo ngm-logo-ph">${ic('Groups',32)}</span>`;
  const cam=admin?`<button type="button" class="ngm-cam" aria-label="إضافة أو تغيير شعار الحلقة" onclick="${stop}NGM.logo('${h(x.id)}')">${ic('AddPhotoAlternate',17)}</button>`:'';
  return `<div class="ngm-hqhead" style="--g1:${g[0]};--g2:${g[1]}"><i class="ngm-waves" aria-hidden="true"></i>
    <div class="ngm-logowrap">${logo}${cam}</div>
    <div class="ngm-grow"><${big?'h3':'div'} class="ngm-hn">${h(x.name||'حلقة')}</${big?'h3':'div'}><span class="ngm-tp">${h(TYPE_LABEL(type))}</span>${meta?`<div class="ngm-hm">${h(meta)}</div>`:''}<div class="ngm-hm">${h(place)}</div></div>
    <span class="ngm-hs">${hqStatus(x)}</span>${admin?`<span class="ngm-hk">${hqKebab(x)}</span>`:''}</div>`;
}
function hqCard(x,sel){
  const d=hqData(x),admin=isOwner(),type=x.halaqa_type||'regular';
  const teacherFallback=state.profile?.role==='teacher'?'حسب الربط':'غير معيّنين';
  return `<div class="ngm-card ngm-hqcard ngm-hq2 ${sel?'sel':''}" data-id="${h(x.id)}" onclick="NGM.hqSel('${h(x.id)}')">
    ${hqHead(x,false)}
    <div class="ngm-full ngm-hqbody">
      <div class="ngm-sub2">${ic('SupervisorAccount',20)}<span>المشرفون: ${h(d.sNames||'غير معيّنين')}</span></div>
      <div class="ngm-sub2">${ic('Person',20)}<span>المحفّظون: ${h(d.tNames||teacherFallback)}</span></div>
      ${endNotice(x)}
      <div class="ngm-stats ngm-stats-g"><div class="ngm-gs" style="--g1:#0F766E;--g2:#115E59"><b>${h(d.list.length)}</b><span>الطلاب</span></div><div class="ngm-gs" style="--g1:#B45309;--g2:#92400E"><b>${h(d.cats.length)}</b><span>الفئات</span></div><div class="ngm-gs" style="--g1:#0369A1;--g2:#075985"><b>${h(d.sIds.length)}</b><span>المشرفون</span></div></div>
      ${d.addIds.size?`<div class="ngm-lab ngm-pri">الانتساب: أساسي ${d.primary.length} · إضافي ${d.addIds.size}</div>`:''}
      <div class="ngm-lab">المسارات: حفظ عام ${d.general} · تثبيت ${d.tathbit}</div>
      ${(type!=='regular'||x.allow_secondary_members!==false)?NX.btn(type==='regular'?'الطلاب المنتسبون':'إدارة المشاركين في البرنامج',{kind:'tonal',full:true,icon:'GroupAdd',onclick:stop+`NGM.members('${x.id}')`}):''}
      <div class="ngm-btnrow">${NX.btn('الفئات',{kind:'outlined',cls:'ngm-grow',onclick:stop+`NGM.cats('${x.id}')`})}${admin?NX.btn('تعديل',{kind:'tonal',icon:'Edit',cls:'ngm-grow',onclick:stop+`NGM.hqEdit('${x.id}')`}):''}</div>
    </div>
    <div class="ngm-brief">${d.list.length} طالب · ${d.cats.length} فئة</div>
  </div>`;
}
function hqDetail(x){
  if(!x)return `<div class="ngm-detail-empty">${NX.empty('اختر حلقة لعرض تفاصيلها',{icon:'Groups'})}</div>`;
  const d=hqData(x),admin=isOwner(),type=x.halaqa_type||'regular',meta=hqMeta(x);
  const tot=Math.max(1,d.list.length);
  const teacherFallback=state.profile?.role==='teacher'?'حسب الربط':'غير معيّنين';
  const dates=type!=='regular'&&(x.starts_on||x.ends_on)?`${h(String(x.starts_on||'—').slice(0,10))} ← ${h(String(x.ends_on||'—').slice(0,10))}`:'';
  const cats=d.cats.map(c=>{const n=allStudents().filter(s=>stActive(s)&&s.category_id===c.id).length;const ages=[c.min_age,c.max_age].filter(v=>v!=null&&v!=='').join('–');return `<div class="ngm-catrow"><b>${h(c.name||'فئة')}</b><span>${[ages?`العمر ${h(ages)} سنة`:'',`${n} طالب`].filter(Boolean).join(' · ')}</span></div>`}).join('');
  return `<div class="ngm-d">
    ${hqHead(x,true)}${endNotice(x)}
    ${NX.metrics([NX.metric('الطلاب',d.list.length,{icon:'School'}),NX.metric('الفئات',d.cats.length,{icon:'Groups'}),NX.metric('المشرفون',d.sIds.length,{icon:'Verified'}),NX.metric('المحفّظون',d.tIds.length,{icon:'Person'})],4)}
    <dl class="ngm-dl">
      <div><dt>المكان</dt><dd>${h(cs(x.location)||'غير محدد')}</dd></div>
      <div><dt>البرنامج</dt><dd>${h(cs(x.schedule_text)||'غير محدد')}</dd></div>
      ${dates?`<div><dt>مدة البرنامج</dt><dd>${dates}</dd></div>`:''}
      <div><dt>المشرفون</dt><dd>${h(d.sNames||'غير معيّنين')}</dd></div>
      <div><dt>المحفّظون</dt><dd>${h(d.tNames||teacherFallback)}</dd></div>
      ${cs(x.description)?`<div class="wide"><dt>الوصف</dt><dd>${h(cs(x.description))}</dd></div>`:''}
    </dl>
    ${d.addIds.size?`<div class="ngm-lab ngm-pri">الانتساب: أساسي ${d.primary.length} · إضافي ${d.addIds.size}</div>`:''}
    <div class="ngm-tracks"><div><span>حفظ عام</span><b>${d.general}</b>${NX.progress(d.general/tot*100)}</div><div><span>تثبيت</span><b>${d.tathbit}</b>${NX.progress(d.tathbit/tot*100)}</div></div>
    <div class="ngm-d-sec"><h4>الفئات</h4>${cats||`<div class="ngm-sub">لا توجد فئات بعد</div>`}</div>
    <div class="ngm-d-actions">
      ${(type!=='regular'||x.allow_secondary_members!==false)?NX.btn(type==='regular'?'الطلاب المنتسبون':'إدارة المشاركين في البرنامج',{kind:'tonal',icon:'GroupAdd',onclick:`NGM.members('${x.id}')`}):''}
      ${NX.btn('الفئات',{kind:'outlined',onclick:`NGM.cats('${x.id}')`})}
      ${admin?NX.btn('تعديل',{kind:'tonal',icon:'Edit',onclick:`NGM.hqEdit('${x.id}')`}):''}
      ${admin?NX.btn('تعيين الطاقم',{kind:'outlined',icon:'GroupAdd',onclick:`NGM.staff('${x.id}')`}):''}
      ${NX.btn('طلاب الحلقة',{kind:'text',icon:'School',onclick:`typeof goToHalaqaStudents==='function'&&goToHalaqaStudents('${x.id}')`})}
    </div></div>`;
}

window.halaqasPage=function(){
  setTitle(isOwner()?'إدارة الحلقات والفئات':'الحلقات والفئات');
  if(!roleCanManage())return `<div class="ngm">${NX.empty('لا توجد حلقات متاحة.',{icon:'Groups'})}</div>`;
  loadMem(false);
  const admin=isOwner(),canCreate=admin||(window.HalaqatiPhase1?window.HalaqatiPhase1.canCreateHalaqa(state.profile):false),all=state.halaqas||[];
  const hasArch=admin&&all.some(isArch);
  if(!hasArch)HQ.arch=false;
  const vis=all.filter(x=>HQ.arch?isArch(x):!isArch(x));
  if(!vis.some(x=>x.id===HQ.sel))HQ.sel=vis[0]?.id||null;
  const chips=hasArch?chipGrid([{label:'الحلقات الحالية',selected:!HQ.arch,onclick:'NGM.arch(false)'},{label:'الأرشيف',selected:HQ.arch,onclick:'NGM.arch(true)'}]):'';
  const body=!vis.length?NX.empty(HQ.arch?'لا توجد حلقات مؤرشفة':'لا توجد حلقات بعد',{icon:'Groups'})
    :`<div class="ngm-split"><div class="ngm-grid" id="ngmHqGrid">${vis.map(x=>hqCard(x,x.id===HQ.sel)).join('')}</div><aside class="ngm-aside" id="ngmHqAside">${hqDetail(vis.find(x=>x.id===HQ.sel))}</aside></div>`;
  return `<div class="ngm ngm-hq">
    <div class="ngm-bar"><div class="ngm-bar-t"><b>${isOwner()?'إدارة الحلقات والفئات':'الحلقات والفئات'}</b><small>${vis.length} ${HQ.arch?'حلقة مؤرشفة':'حلقة'}</small></div>${canCreate?NX.btn('إضافة حلقة',{icon:'Add',onclick:'NGM.hqEdit()'}):''}</div>
    ${HQ.msg?NX.notice(h(HQ.msg),/^تعذر/.test(HQ.msg)?'error':'success'):''}
    ${chips}${body}</div>`;
};
G.arch=v=>{HQ.arch=!!v;HQ.sel=null;render()};
G.hqSel=id=>{
  HQ.sel=id;
  document.querySelectorAll('#ngmHqGrid .ngm-hqcard').forEach(c=>c.classList.toggle('sel',c.dataset.id===id));
  const a=$i('ngmHqAside');if(a)a.innerHTML=hqDetail((state.halaqas||[]).find(x=>x.id===id));
};
const hqFind=id=>(state.halaqas||[]).find(x=>x.id===id);
async function reloadAll(){try{if(typeof loadAll==='function')await loadAll(true)}catch(_e){}HQ.memAt=0;try{await render()}catch(_e){}}

G.toggleActive=async function(id){
  const x=hqFind(id);if(!x)return;
  try{await saveMasterLocal('halaqa',id,{active:x.active===false});HQ.msg=null;render()}
  catch(e){HQ.msg=err(e)||'تعذر تحديث حالة الحلقة';render()}
};
G.archive=async function(id){
  const x=hqFind(id);if(!x)return;const was=isArch(x);
  if(!online()||!hasDb()){HQ.msg='تعذر تحديث أرشيف الحلقة: يلزم اتصال بالإنترنت';return render()}
  try{
    await chk(db.from('halaqas').update({active:was,archived_at:was?null:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id));
    x.active=was;x.archived_at=was?null:new Date().toISOString();
    HQ.msg=was?'تمت استعادة الحلقة':'تمت أرشفة الحلقة دون حذف تاريخها';await reloadAll()
  }catch(e){HQ.msg=err(e)||'تعذر تحديث أرشيف الحلقة';render()}
};

/* ---------- HalaqaDialog ---------- */
let F=null;
const SPECS=[['hifz','حفظ'],['intensive_hifz','حفظ مكثف'],['tathbit','تثبيت'],['tilawah','تلاوة'],['tajweed_theory','تجويد نظري'],['tajweed_applied','تجويد تطبيقي'],['noorani','القاعدة النورانية'],['ijazah','إجازة'],['qiraat','قراءات'],['teacher_training','تأهيل محفظين'],['reading_support','علاج ضعف القراءة'],['selected_surahs','سور/أجزاء محددة'],['general','برنامج عام']];
const ASSESS=[['none','بدون تقييم'],['attendance','حضور والتزام'],['rubric','تقييم مهاري'],['exam','اختبار'],['ijazah','إجازة/سند']];
const STAGES=[['','غير محددة'],['reading_foundations','أساسيات القراءة'],['noorani','القاعدة النورانية'],['golden_rule','القاعدة الذهبية'],['introductory','تمهيدية'],['qualifying','تأهيلية'],['advanced','متقدمة'],['sanad_preparation','إعداد للسند'],['sanad_ijazah','السند والإجازة'],['qiraat','القراءات']];
const LEVELS=[['beginner','مبتدئ'],['intermediate','متوسط'],['advanced','متقدم'],['mixed','مختلط']];
const defSpec=t=>t==='tajweed'?'tajweed_applied':t==='tilawah'?'tilawah':t==='training'?'teacher_training':'general';
const hqValid=()=>F&&F.name.trim().length>=2&&(F.type==='regular'||F.ends>=F.starts);
G.hqEdit=function(id){
  const canCreate=isOwner()||(window.HalaqatiPhase1?window.HalaqatiPhase1.canCreateHalaqa(state.profile):false);
  if(id?!isOwner():!canCreate)return toast(id?'تعديل الحلقة لمسؤول النظام فقط':'ليس لديك صلاحية إنشاء حلقة');
  const c=id?hqFind(id):null;
  F={id:c?.id||'',cur:c,name:c?.name||'',location:cs(c?.location),schedule:cs(c?.schedule_text),description:cs(c?.description),logo:isLogo(c?.logo_path)?c.logo_path:null,
    type:typeCanon(c?.halaqa_type||'regular'),kind:cs(c?.program_kind),spec:cs(c?.program_specialization),level:c?.program_level||'mixed',assess:c?.assessment_type||'none',
    stage:cs(c?.program_stage),days:Array.isArray(c?.session_weekdays)?c.session_weekdays.slice():null,auto:typeof c?.auto_session_enabled==='boolean'?c.auto_session_enabled:null,affects:!!c?.affects_primary_plan,starts:String(c?.starts_on||'').slice(0,10)||todayStr(),ends:String(c?.ends_on||'').slice(0,10)||addMonthStr(),saving:false,error:''};
  hqDlg();
};
function hqDlg(){
  const prog=F.type!=='regular';
  const types=[['regular','أساسية'],['tilawah','التلاوة والتجويد'],['training','تأهيلية'],['course','دورة']];
  const scheduleRules=window.HalaqatiSessionSchedule,selectedDays=scheduleRules.scheduleDays(prog,F.days);
  const progBlock=prog?`
    ${NX.select('التخصص',SPECS.map(([value,label])=>({value,label})),{value:F.spec||defSpec(F.type),onchange:"NGM.hqSet('spec',this.value)"})}
    ${NX.field('طبيعة البرنامج / ملاحظة تعريفية',{value:F.kind,oninput:"NGM.hqSet('kind',this.value,1)"})}
    ${NX.select('المرحلة التعليمية',STAGES.map(([value,label])=>({value,label})),{value:F.stage,onchange:"NGM.hqSet('stage',this.value)"})}
    <div class="ngm-fl"><span>المستوى</span>${chipGrid(LEVELS.map(([k,l])=>({label:l,selected:F.level===k,onclick:`NGM.hqSet('level','${k}')`})))}</div>
    ${NX.select('نمط التقييم',ASSESS.map(([value,label])=>({value,label})),{value:F.assess,onchange:"NGM.hqSet('assess',this.value)"})}
    <label class="ngm-switch"><span><b>يؤثر على الخطة الأساسية</b><small>فعّله فقط إذا كان إنجاز هذا البرنامج يجب أن يدخل في تقدم خطة الطالب الأساسية.</small></span><input type="checkbox" class="nx-switch" ${F.affects?'checked':''} onchange="NGM.hqSet('affects',this.checked,1)"></label>
    <div class="ngm-two">${NX.field('بداية البرنامج',{type:'date',value:F.starts,onchange:"NGM.hqSet('starts',this.value)"})}${NX.field('نهاية البرنامج',{type:'date',value:F.ends,onchange:"NGM.hqSet('ends',this.value)"})}</div>`:'';
  const body=`<div class="ngm-form">
    <div class="ngm-logorow">${F.logo?`<img class="ngm-logo" src="${safeImgSrc(F.logo)}" alt="">`:`<span class="ngm-logo ngm-logo-ph">${ic('Groups',32)}</span>`}
      <label class="nx-btn nx-outlined ngm-filebtn">${F.logo?'تغيير الشعار':'إضافة شعار'}<input type="file" accept="image/*" hidden onchange="NGM.hqLogo(this)"></label>${F.logo?NX.btn('إزالة',{kind:'text',onclick:"NGM.hqLogoClear()"}):''}</div>
    <small class="ngm-sub">يُضغط الشعار تلقائيًا إلى أقل من 100 كيلوبايت.</small>
    ${NX.field('اسم الحلقة',{value:F.name,oninput:"NGM.hqSet('name',this.value,1)"})}
    <div class="ngm-fl"><span>نوع الحلقة / البرنامج</span>${chipGrid(types.map(([k,l])=>({label:l,selected:F.type===k,onclick:`NGM.hqSet('type','${k}')`})))}</div>
    ${progBlock}
    <label class="ngm-switch"><span><b>إنشاء جلسة اليوم تلقائيًا</b><small>حسب أيام العمل المحددة؛ يبقى الإنشاء اليدوي متاحًا.</small></span><input type="checkbox" class="nx-switch" ${scheduleRules.automaticEnabled(prog,F.auto)?'checked':''} onchange="NGM.hqSet('auto',this.checked,1)"></label>
    <div class="ngm-fl"><span>أيام العمل الأسبوعية</span>${chipGrid(scheduleRules.WEEKDAYS.map(([k,l])=>({label:l,selected:selectedDays.includes(k),onclick:`NGM.hqDay(${k})`})))}</div>
    <div class="ngm-two">${NX.field('المكان',{value:F.location,oninput:"NGM.hqSet('location',this.value,1)"})}${NX.field('البرنامج',{value:F.schedule,oninput:"NGM.hqSet('schedule',this.value,1)"})}</div>
    ${NX.field('الوصف',{html:`<textarea rows="3" oninput="NGM.hqSet('description',this.value,1)">${h(F.description)}</textarea>`})}
    ${prog?NX.notice('طلاب هذه الدورة يمكن إضافتهم كعضوية إضافية دون نقلهم من حلقتهم الأساسية.','info'):''}
    <div class="ngm-err" id="ngmHqErr">${h(F.error)}</div></div>`;
  NX.dialog('ngmHq',F.cur?'تعديل الحلقة':'إضافة حلقة',body,{cls:'ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',id:'ngmHqCancel',disabled:F.saving,onclick:"NX.closeDialog('ngmHq')"})}${NX.btn(F.saving?'جاري الحفظ':'حفظ',{id:'ngmHqSave',disabled:F.saving||!hqValid(),onclick:'NGM.hqSave()'})}`});
}
G.hqSet=function(k,v,quiet){
  if(!F)return;F[k]=v;
  if(k==='starts'&&F.ends<v)F.ends=v;
  if(quiet){const b=$i('ngmHqSave');if(b)b.disabled=F.saving||!hqValid();return}
  hqDlg();
};
G.hqDay=function(day){if(!F)return;const days=new Set(window.HalaqatiSessionSchedule.scheduleDays(F.type!=='regular',F.days));days.has(day)?days.delete(day):days.add(day);F.days=[...days];hqDlg()};
G.hqLogo=async function(inp){
  const f=inp.files&&inp.files[0];if(!f||!F)return;
  try{F.logo=await compressLogo(f);F.error='';hqDlg()}catch(e){F.error=err(e)||'تعذر قراءة الصورة';hqDlg()}
};
G.hqLogoClear=function(){if(F){F.logo=null;hqDlg()}};
/* the card badge: change the logo directly, without opening the whole edit form */
let LG=null;
G.logo=function(id){
  if(!isOwner())return toast('إضافة الشعار لمسؤول النظام فقط');
  const x=hqFind(id);if(!x)return;LG={id,name:x.name||'الحلقة',logo:isLogo(x.logo_path)?x.logo_path:null,saving:false,error:''};logoDlg();
};
function logoDlg(){
  const body=`<div class="ngm-form"><div class="ngm-logorow">${LG.logo?`<img class="ngm-logo" src="${safeImgSrc(LG.logo)}" alt="">`:`<span class="ngm-logo ngm-logo-ph">${ic('Groups',32)}</span>`}
    <label class="nx-btn nx-outlined ngm-filebtn">${LG.logo?'تغيير الشعار':'إضافة شعار'}<input type="file" accept="image/*" hidden onchange="NGM.lgPick(this)"></label>${LG.logo?NX.btn('إزالة',{kind:'text',onclick:"NGM.lgClear()"}):''}</div>
    <small class="ngm-sub">يُضغط الشعار تلقائيًا إلى أقل من 100 كيلوبايت.</small>${LG.error?`<div class="ngm-err">${h(LG.error)}</div>`:''}</div>`;
  NX.dialog('ngmLogo','شعار '+LG.name,body,{cls:'ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmLogo')"})}${NX.btn(LG.saving?'جاري الحفظ…':'حفظ',{disabled:LG.saving,onclick:'NGM.lgSave()'})}`});
}
G.lgPick=async function(inp){const f=inp.files&&inp.files[0];if(!f||!LG)return;try{LG.logo=await compressLogo(f);LG.error=''}catch(e){LG.error=err(e)||'تعذر قراءة الصورة'}logoDlg()};
G.lgClear=function(){if(LG){LG.logo=null;logoDlg()}};
G.lgSave=async function(){
  if(!LG||LG.saving)return;LG.saving=true;logoDlg();
  try{await saveMasterLocal('halaqa',LG.id,{logo_path:LG.logo||null});NX.closeDialog('ngmLogo');toast(LG.logo?'حُفظ شعار الحلقة':'أُزيل شعار الحلقة');LG=null;render()}
  catch(e){LG.saving=false;LG.error=err(e)||'تعذر حفظ الشعار';logoDlg()}
};
G.hqSave=async function(){
  if(!F||F.saving||!hqValid())return;
  F.saving=true;F.error='';hqDlg();
  const prog=F.type!=='regular',old=F.cur,t=s=>String(s||'').trim()||null;
  const obj={name:F.name.trim(),location:t(F.location),schedule_text:t(F.schedule),description:t(F.description),halaqa_type:F.type,
    program_kind:prog?t(F.kind):null,program_specialization:prog?(F.spec||defSpec(F.type)):null,program_level:prog?F.level:null,program_stage:prog?(F.stage||null):null,session_weekdays:F.days,auto_session_enabled:F.auto,assessment_type:prog?F.assess:null,
    affects_primary_plan:prog&&F.affects,starts_on:prog?F.starts:null,ends_on:prog?F.ends:null,allow_secondary_members:true,active:old?old.active!==false:true,logo_path:F.logo||null};
  if(!F.id&&state.profile?.association_id)obj.association_id=state.profile.association_id;
  try{
    if(F.id&&!isOwner())throw new Error('تعديل الحلقة لمسؤول النظام فقط');
    if(!F.id&&state.profile?.role==='teacher'){
      if(!online()||!hasDb())throw new Error('إنشاء حلقة للمحفّظ يحتاج اتصالًا بالإنترنت');
      await chk(db.from('halaqas').insert(obj));
      NX.closeDialog('ngmHq');HQ.msg=null;toast('تم إنشاء الحلقة وتعيينك محفّظًا عليها تلقائيًا');F=null;await reloadAll();
      return;
    }
    await saveMasterLocal('halaqa',F.id,obj);
    NX.closeDialog('ngmHq');HQ.msg=null;toast(F.id?'تم حفظ تعديل الحلقة':'تم إنشاء الحلقة');F=null;render()
  }catch(e){F.saving=false;F.error=err(e)||'تعذر حفظ الحلقة';hqDlg()}
};

/* ---------- HalaqaStaffDialog ---------- */
let ST=null;
G.staff=function(id){
  if(!isOwner())return toast('تعيين الطاقم لمسؤول النظام فقط');
  const x=hqFind(id);if(!x)return;
  const d=hqData(x);
  ST={id,name:x.name||'الحلقة',t:new Set(d.tIds),s:new Set(d.sIds),saving:false,error:''};staffDlg();
};
function staffDlg(){
  const users=(state.users||[]).filter(u=>u.approval_status==='approved'&&u.active!==false);
  const T=users.filter(u=>u.role==='teacher'),S=users.filter(u=>u.role==='supervisor');
  const row=(u,kind,set,fb)=>`<label class="ngm-li ngm-check"><input type="checkbox" class="ngm-cb" ${set.has(u.id)?'checked':''} onchange="NGM.stSet('${kind}','${u.id}',this.checked)"><span class="ngm-grow"><b>${h(u.full_name||fb)}</b><small>${h(u.email||'')}</small></span></label>`;
  const body=`<div class="ngm-form">
    <h4 class="ngm-h4">المحفّظون</h4>${T.length?T.map(u=>row(u,'t',ST.t,'محفّظ')).join(''):'<p class="ngm-sub">لا توجد حسابات محفّظين معتمدة.</p>'}
    ${NX.divider()}
    <h4 class="ngm-h4">المشرفون</h4>${S.length?S.map(u=>row(u,'s',ST.s,'مشرف')).join(''):'<p class="ngm-sub">لا توجد حسابات مشرفين معتمدة.</p>'}
    <p class="ngm-sub">أول مشرف محدد يُحفظ أيضًا كمشرف رئيسي للحلقة للتوافق مع البيانات القديمة.</p>
    ${ST.error?`<div class="ngm-err">${h(ST.error)}</div>`:''}</div>`;
  NX.dialog('ngmStaff','طاقم '+ST.name,body,{cls:'ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmStaff')"})}${NX.btn(ST.saving?'جاري الحفظ…':'حفظ التعيينات',{disabled:ST.saving,onclick:'NGM.stSave()'})}`});
}
G.stSet=(k,id,on)=>{const s=ST[k];on?s.add(id):s.delete(id)};
G.stSave=async function(confirmed){
  if(!ST||ST.saving)return;
  /* RC86: a teacher works in ONE regular halaqa (any number of programs). Adding him to another regular halaqa moves him; ask first. */
  const regular=hid=>{const x=hqFind(hid);return !x||(x.halaqa_type||'regular')==='regular'};
  const cur=new Set((state.halaqaTeachers||[]).filter(l=>l.halaqa_id===ST.id).map(l=>l.teacher_id));
  const moving=regular(ST.id)?[...ST.t].filter(t=>!cur.has(t)).map(t=>{
    const l=(state.halaqaTeachers||[]).find(k=>k.teacher_id===t&&k.halaqa_id!==ST.id&&regular(k.halaqa_id));
    if(!l)return null;const u=(state.users||[]).find(w=>w.id===t);return `${u?.full_name||'المحفّظ'} من «${hqFind(l.halaqa_id)?.name||'حلقة أخرى'}»`}).filter(Boolean):[];
  if(moving.length&&confirmed!==true){
    return NX.dialog('ngmMove','نقل محفّظ بين حلقتين',`<p class="nx-confirm-text">المحفّظ يعمل في حلقة عادية واحدة فقط، لذلك سيُنقل:</p><ul class="ngm-movelist">${moving.map(m=>`<li>${h(m)}</li>`).join('')}</ul><p class="nx-confirm-text">إلى «${h(ST.name)}». يبقى له كل ما يشارك فيه من برامج.</p>`,{cls:'ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmMove')"})}${NX.btn('نقل وحفظ',{onclick:"NX.closeDialog('ngmMove');NGM.stSave(true)"})}`});
  }
  if(!online()||!hasDb()){ST.error='تعذر تحديث طاقم الحلقة: يلزم اتصال بالإنترنت';return staffDlg()}
  ST.saving=true;ST.error='';staffDlg();
  const hid=ST.id,wT=[...ST.t],wS=[...ST.s];
  const oT=new Set((state.halaqaTeachers||[]).filter(x=>x.halaqa_id===hid).map(x=>x.teacher_id));
  const oS=new Set((state.halaqaSupervisors||[]).filter(x=>x.halaqa_id===hid).map(x=>x.supervisor_id));
  try{
    for(const t of [...oT].filter(i=>!wT.includes(i)))await chk(db.from('halaqa_teachers').delete().eq('halaqa_id',hid).eq('teacher_id',t));
    const addT=wT.filter(i=>!oT.has(i));
    if(addT.length)await chk(db.from('halaqa_teachers').upsert(addT.map((teacher_id,i)=>({halaqa_id:hid,teacher_id,is_primary:i===0&&oT.size===0})),{onConflict:'halaqa_id,teacher_id'}));
    for(const s of [...oS].filter(i=>!wS.includes(i)))await chk(db.from('halaqa_supervisors').delete().eq('halaqa_id',hid).eq('supervisor_id',s));
    const addS=wS.filter(i=>!oS.has(i));
    if(addS.length)await chk(db.from('halaqa_supervisors').upsert(addS.map(supervisor_id=>({halaqa_id:hid,supervisor_id,created_by:state.user?.id})),{onConflict:'halaqa_id,supervisor_id'}));
    await chk(db.from('halaqas').update({supervisor_id:wS[0]||null,updated_at:new Date().toISOString()}).eq('id',hid));
    NX.closeDialog('ngmStaff');toast('تم تحديث طاقم الحلقة');ST=null;await reloadAll()
  }catch(e){ST.saving=false;ST.error=err(e)||'تعذر تحديث طاقم الحلقة';staffDlg()}
};

/* ---------- HalaqaMembersDialog ---------- */
let MB=null;
G.members=function(id){
  const x=hqFind(id);if(!x)return;
  MB={id,name:x.name||'الحلقة',q:'',busy:null,error:'',ids:new Set(memRows().filter(m=>m.halaqa_id===id&&(m.status||'active')==='active').map(m=>m.student_id).filter(Boolean))};
  const body=`<div class="ngm-form"><p class="ngm-sub">الطالب الأساسي يبقى في حلقته الأصلية، ويمكن إضافته هنا كعضو إضافي دون تكرار سجله أو نقل خطته.</p>
    ${NX.search('','بحث عن طالب',{oninput:'NGM.mbQ(this.value)'})}<div id="ngmMbErr"></div><div class="ngm-mblist" id="ngmMbList"></div></div>`;
  NX.dialog('ngmMembers','مشاركو '+MB.name,body,{cls:'ngm-dlg',onClose:()=>{MB=null},footer:NX.btn('إغلاق',{kind:'text',onclick:"NX.closeDialog('ngmMembers')"})});
  mbRender();
};
function mbRender(){
  if(!MB)return;
  const canEdit=roleCanManage(),norm=typeof normalizeNameJs==='function'?normalizeNameJs:v=>String(v||'').toLowerCase(),q=norm(MB.q);
  const rows=allStudents().filter(s=>stActive(s)&&(!q||norm(s.full_name).includes(q))).sort((a,b)=>(a.halaqa_id!==MB.id)-(b.halaqa_id!==MB.id)||String(a.full_name||'').localeCompare(String(b.full_name||''),'ar'));
  const list=$i('ngmMbList');
  if(list)list.innerHTML=rows.length?rows.map(s=>{
    const primary=s.halaqa_id===MB.id,on=primary||MB.ids.has(s.id);
    const state_=primary?'طالب أساسي في هذه الحلقة':MB.ids.has(s.id)?'مشارك إضافي':'غير مشارك';
    const ctl=primary?NX.pill('أساسي','success'):canEdit?`<input type="checkbox" class="nx-switch" ${MB.ids.has(s.id)?'checked':''} ${MB.busy?'disabled':''} onchange="NGM.mbToggle('${s.id}',this.checked)">`:NX.pill(on?'مشارك':'—','info');
    return `<div class="ngm-li ngm-mem ${on?'on':''}"><div class="ngm-grow"><b>${h(s.full_name||'')}</b><small>${state_}</small></div>${ctl}</div>`}).join(''):NX.empty('لا يوجد طلاب مطابقون',{icon:'SearchOff'});
  const e=$i('ngmMbErr');if(e)e.innerHTML=MB.error?NX.notice(h(MB.error),'error'):'';
}
G.mbQ=v=>{if(MB){MB.q=v;mbRender()}};
G.mbToggle=async function(sid,wanted){
  if(!MB||MB.busy)return;const before=new Set(MB.ids);
  wanted?MB.ids.add(sid):MB.ids.delete(sid);MB.busy=sid;MB.error='';mbRender();
  try{
    if(!online()||!hasDb())throw new Error('تعذر تعديل انتساب الطالب: يلزم اتصال بالإنترنت');
    const now=new Date().toISOString(),day=todayStr();
    if(wanted){const r=await db.rpc('rc_enroll_student_v12',{p_student_id:sid,p_halaqa_id:MB.id,p_student:null,p_program_ids:[]});if(r.error)throw r.error;if(r.data?.ok!==true)throw Error('لم يؤكد الخادم العضوية')}
    else await chk(db.from('student_halaqa_memberships').update({status:'withdrawn',ended_at:day,updated_at:now}).eq('student_id',sid).eq('halaqa_id',MB.id));
    const rows=memRows().filter(m=>!(m.student_id===sid&&m.halaqa_id===MB.id));rows.push({student_id:sid,halaqa_id:MB.id,status:wanted?'active':'withdrawn',membership_type:'participant'});HQ.mem=rows;
    MB.busy=null;mbRender();soft2()
  }catch(e){MB.ids=before;MB.busy=null;MB.error=err(e)||'تعذر تعديل انتساب الطالب';mbRender()}
};
function soft2(){const a=$i('ngmHqAside'),g=$i('ngmHqGrid');if(!g)return;const sel=HQ.sel;const vis=(state.halaqas||[]).filter(x=>HQ.arch?isArch(x):!isArch(x));g.innerHTML=vis.map(x=>hqCard(x,x.id===sel)).join('');if(a)a.innerHTML=hqDetail(vis.find(x=>x.id===sel))}

/* ---------- DeleteHalaqaDialog ---------- */
let DL=null;
G.del=function(id){
  if(!isOwner())return toast('حذف الحلقات لمسؤول النظام فقط');
  const x=hqFind(id);if(!x)return;DL={id,name:x.name||'',typed:''};
  const body=`<div class="ngm-form">${NX.notice('الأفضل استخدام «أرشفة الحلقة» للحفاظ على الطلاب والتسميعات والتقارير التاريخية. استخدم الحذف النهائي فقط إذا كنت متأكدًا أن تاريخ الحلقة لم يعد مطلوبًا.','warning')}
    <p class="ngm-p">الحذف النهائي قد يزيل البيانات المرتبطة بهذه الحلقة ولا يمكن التراجع عنه بعد مزامنته مع الخادم.</p>
    <p class="ngm-p"><b>اكتب اسم الحلقة للتأكيد: ${h(DL.name)}</b></p>
    ${NX.field('اسم الحلقة',{oninput:'NGM.delTyped(this.value)'})}
    ${online()?'':`<p class="ngm-offline">أنت دون اتصال: سيُحفظ طلب الحذف محليًا ويُرسل إلى الخادم عند عودة الاتصال.</p>`}</div>`;
  NX.dialog('ngmDel','حذف الحلقة نهائيًا',body,{cls:'nx-small-dlg ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmDel')"})}${NX.btn('حذف نهائي',{kind:'danger',id:'ngmDelOk',disabled:true,icon:'DeleteForever',onclick:'NGM.delGo()'})}`});
};
G.delTyped=v=>{if(!DL)return;DL.typed=v;const b=$i('ngmDelOk');if(b)b.disabled=!(v.trim()===DL.name.trim()&&DL.name.trim())};
G.delGo=async function(){
  if(!DL||DL.typed.trim()!==DL.name.trim())return;const id=DL.id,name=DL.name;
  try{await deleteMasterLocal('halaqa',id,{cascade:true});NX.closeDialog('ngmDel');DL=null;HQ.msg=null;toast(`تم تسجيل حذف الحلقة «${name}» وسيتم تطبيقه تلقائياً عند المزامنة`);render()}
  catch(e){HQ.msg=err(e)||'تعذر حذف الحلقة';NX.closeDialog('ngmDel');render()}
};

/* ---------- CategoriesDialog ---------- */
let CT=null;
G.cats=function(id){
  const x=hqFind(id);if(!x)return;
  CT={id,name:x.name||'الحلقة',edit:null,fn:'',min:'',max:'',error:''};catDlg();
};
function catDlg(){
  const canEdit=roleCanManage();
  const rows=(state.categories||[]).filter(c=>c.halaqa_id===CT.id&&c.active!==false);
  const list=rows.map(c=>{
    const n=allStudents().filter(s=>stActive(s)&&s.category_id===c.id).length;
    const ages=[c.min_age,c.max_age].filter(v=>v!=null&&v!=='').join('–');
    return `<div class="ngm-card ngm-catcard"><div class="ngm-grow"><b>${h(c.name||'فئة')}</b><small>${[ages?`العمر ${h(ages)} سنة`:'',`${n} طالب`].filter(Boolean).join(' · ')}</small></div>
      ${canEdit?`${NX.iconBtn('Edit',{title:'تعديل الفئة',onclick:`NGM.catEdit('${c.id}')`})}${NX.iconBtn('DeleteOutline',{title:'حذف الفئة',cls:'ngm-danger-ic',onclick:`NGM.catDel('${c.id}')`})}`:''}</div>`}).join('');
  const form=canEdit?`${NX.divider()}<h4 class="ngm-h4">${CT.edit?'تعديل الفئة':'إضافة فئة'}</h4>
    ${NX.field('اسم الفئة',{value:CT.fn,oninput:"NGM.catSet('fn',this.value)"})}
    <div class="ngm-two">${NX.field('من عمر',{value:CT.min,inputmode:'numeric',oninput:"NGM.catSet('min',this.value.replace(/\\D/g,'').slice(0,3))"})}${NX.field('إلى عمر',{value:CT.max,inputmode:'numeric',oninput:"NGM.catSet('max',this.value.replace(/\\D/g,'').slice(0,3))"})}</div>
    ${CT.edit?NX.btn('إلغاء التعديل',{kind:'text',onclick:'NGM.catReset()'}):''}
    <div class="ngm-err">${h(CT.error)}</div>`:'';
  NX.dialog('ngmCat','فئات '+CT.name,`<div class="ngm-form">${list||NX.empty('لا توجد فئات بعد. أضف الفئة الأولى.',{icon:'Groups'})}${form}</div>`,{cls:'ngm-dlg',footer:`${NX.btn('إغلاق',{kind:'text',onclick:"NX.closeDialog('ngmCat')"})}${canEdit?NX.btn(CT.edit?'حفظ التعديل':'إضافة',{id:'ngmCatOk',disabled:CT.fn.trim().length<2,onclick:'NGM.catSave()'}):''}`});
}
G.catSet=(k,v)=>{CT[k]=v;if(k==='fn'){const b=$i('ngmCatOk');if(b)b.disabled=v.trim().length<2}};
G.catReset=()=>{CT.edit=null;CT.fn='';CT.min='';CT.max='';CT.error='';catDlg()};
G.catEdit=cid=>{const c=(state.categories||[]).find(x=>x.id===cid);if(!c)return;CT.edit=cid;CT.fn=c.name||'';CT.min=c.min_age==null?'':String(c.min_age);CT.max=c.max_age==null?'':String(c.max_age);CT.error='';catDlg()};
G.catSave=async function(){
  const name=CT.fn.trim();if(name.length<2)return;
  const cl=v=>v===''?null:Math.max(0,Math.min(100,parseInt(v,10)||0)),min=cl(CT.min),max=cl(CT.max);
  if(min!=null&&max!=null&&max<min){CT.error='أعلى عمر يجب أن يكون أكبر من أو يساوي أقل عمر';return catDlg()}
  const norm=typeof normalizeNameJs==='function'?normalizeNameJs:v=>String(v||'').toLowerCase();
  if((state.categories||[]).some(c=>c.halaqa_id===CT.id&&c.active!==false&&c.id!==CT.edit&&norm(c.name)===norm(name))){CT.error='هذه الفئة موجودة بالفعل';return catDlg()}
  try{
    const obj={halaqa_id:CT.id,name,min_age:min,max_age:max,active:true};
    if(!CT.edit)obj.created_by=state.user?.id;
    await saveMasterLocal('category',CT.edit||'',obj);
    toast(CT.edit?'تم حفظ تعديل الفئة':'تمت إضافة الفئة');CT.edit=null;CT.fn='';CT.min='';CT.max='';CT.error='';catDlg();soft2();soft('halaqas')
  }catch(e){CT.error=err(e)||'تعذر إضافة الفئة';catDlg()}
};
G.catDel=function(cid){
  const c=(state.categories||[]).find(x=>x.id===cid);if(!c)return;
  NX.confirm('حذف الفئة',`سيتم إزالة الفئة «${h(c.name||'الفئة')}» وفك ربط الطلاب بها. سجلات التسميع والحضور للطلاب لن تُحذف.`,'حذف',async()=>{
    try{await deleteMasterLocal('category',cid);if(CT&&CT.edit===cid){CT.edit=null;CT.fn='';CT.min='';CT.max=''}if(CT)catDlg();soft2()}
    catch(e){if(CT){CT.error=err(e)||'تعذر حذف الفئة';catDlg()}}
  },{danger:true});
};

/* ============================================================
   2) SupervisionNativeScreen
   ============================================================ */
const SV={sel:'all',visits:null,att:null,at:0,err:'',loading:false};
function svSessions(){return (mst()&&mst().sessions)||state.sessions||[]}
function planCovers(p,s,td){
  if(p.status==='archived')return false;
  if(p.start_date&&p.start_date>td)return false;
  if(p.end_date&&p.end_date<td)return false;
  if(p.halaqa_id!==s.halaqa_id)return false;
  const sc=p.scope_type||'student';
  const inScope=sc==='halaqa'?true:sc==='category'?!!p.category_id&&p.category_id===s.category_id:p.student_id===s.id;
  if(!inScope)return false;
  if(p.plan_type!=='hifz'||sc==='student')return true;
  return !!(p.settings&&p.settings.student_ranges&&p.settings.student_ranges[s.id]);
}
const eligible=hid=>{const x=hqFind(hid);return !(x&&typeof rc27IsProgram==='function'&&rc27IsProgram(x))};
function loadSv(force){
  if(!hasDb()||!online()){return}
  if(!force&&Date.now()-SV.at<20000)return;
  SV.at=Date.now();SV.loading=SV.visits==null;
  const td=todayStr(),ids=svSessions().filter(s=>s.session_date===td&&s.status!=='cancelled').map(s=>s.id).filter(Boolean);
  const jobs=[Promise.resolve(db.from('supervisor_visits').select('*').order('visit_date',{ascending:false}).limit(300)),
    ids.length?Promise.resolve(db.from('attendance_records').select('student_id,status').in('session_id',ids).limit(3000)):Promise.resolve({data:[]})];
  Promise.all(jobs).then(([v,a])=>{
    if(v.error)SV.err=err(v.error)||'تعذر تحميل المتابعة';else{SV.visits=v.data||[];SV.err=''}
    if(!a.error)SV.att=a.data||[];
    SV.loading=false;soft('supervision')
  }).catch(e=>{SV.err=err(e)||'تعذر تحميل المتابعة';SV.loading=false;soft('supervision')});
}
function svCompute(){
  const td=todayStr(),ms=monthStr(),sel=SV.sel;
  const sess=svSessions().filter(s=>sel==='all'||s.halaqa_id===sel);
  const monthSess=sess.filter(s=>s.session_date>=ms&&s.session_date<=td&&s.status!=='cancelled');
  const students=allStudents().filter(s=>stActive(s)&&(sel==='all'||s.halaqa_id===sel));
  const plans=state.smartPlans||[];
  const has=new Map(students.map(s=>[s.id,plans.some(p=>planCovers(p,s,td))]));
  const without=students.filter(s=>!has.get(s.id)&&eligible(s.halaqa_id)).length;
  const cnt={};monthSess.forEach(s=>{cnt[s.halaqa_id]=(cnt[s.halaqa_id]||0)+1});
  const monthly=new Map(((mst()&&mst().monthly)||state.monthly||[]).map(m=>[m.student_id,m]));
  const goals=(mst()&&mst().goals)||state.goals||[];
  const ids=new Set(students.map(s=>s.id));
  const absent=new Set([...(SV.att||[]).filter(a=>a.status==='absent'&&ids.has(a.student_id)).map(a=>a.student_id),...(((mst()&&mst().dailySummary)||state.dailySummary||[]).filter(r=>r.attendance_status==='absent'&&ids.has(r.student_id)).map(r=>r.student_id))]);
  const rows=students.map(s=>{
    const reasons=[];let score=0;
    if(absent.has(s.id)){reasons.push('غائب اليوم');score+=50}
    if(!has.get(s.id)&&eligible(s.halaqa_id)){reasons.push('لا توجد خطة ذكية فعالة');score+=30}
    const g=goals.find(x=>x.student_id===s.id&&String(x.period_start||'').slice(0,7)===ms.slice(0,7))||goals.find(x=>x.student_id===s.id&&(!x.period_start||x.period_start<=td)&&(!x.period_end||x.period_end>=td));
    const target=Number(g?.target_hifz_pages||0);
    if(target>0){const held=cnt[s.halaqa_id]||0,days=Math.max(1,Number(g.expected_session_days||20)),exp=target*Math.min(1,held/days),act=Number(monthly.get(s.id)?.hifz_pages||0),gap=Math.max(0,exp-act);
      if(gap>=.5){reasons.push(`متأخر ${num(gap)} ص عن وتيرة الشهر`);score+=Math.min(20,Math.ceil(gap*4))}}
    return reasons.length?{s,reasons,score}:null;
  }).filter(Boolean).sort((a,b)=>b.score-a.score||String(a.s.full_name||'').localeCompare(String(b.s.full_name||''),'ar')).slice(0,10);
  const visits=(SV.visits||[]).filter(v=>sel==='all'||v.halaqa_id===sel);
  return {monthSess:monthSess.length,without,rows,visits};
}
const scoreText=(v,k)=>v[k]==null||v[k]===''?'—':`${v[k]}/5`;
const SHORTCUTS=[['الجلسات اليومية','الحضور والتسميع','sessions'],['الخطط الذكية','المقرر والتأخر والتعويض','plans'],['التقارير','تقارير الحلقة والمسارات','reports'],['الترتيب','النقاط والإنجازات','ranking'],['الطلاب','ملفات الطلاب','students'],['الإعلانات','التواصل مع أولياء الأمور','community']];

window.supervisionPage=function(){
  setTitle('متابعة المحفّظ');
  if(!roleCanManage())return `<div class="ngm">${NX.empty('هذه الصفحة للمشرفين والمحفّظين.',{icon:'Groups'})}</div>`;
  loadSv(false);
  const c=svCompute(),halaqas=(state.halaqas||[]).filter(x=>x.active!==false&&!isArch(x));
  if(SV.sel!=='all'&&!halaqas.some(x=>x.id===SV.sel))SV.sel='all';
  const hn=id=>(state.halaqas||[]).find(x=>x.id===id)?.name||'حلقة';
  const sel=halaqas.length?`<div class="ngm-svsel">${NX.select('الحلقة',[{value:'all',label:'كل الحلقات'},...halaqas.map(x=>({value:x.id,label:x.name||'حلقة'}))],{value:SV.sel,onchange:'NGM.svSel(this.value)'})}</div>`:'';
  const follow=c.rows.length?c.rows.map(r=>`<div class="ngm-follow">
      <div class="ngm-row"><span class="ngm-grow ngm-name1">${h(r.s.full_name||'')}</span>${NX.pill('درجة '+r.score,'warning')}</div>
      <div class="ngm-reasons">${r.reasons.map(x=>NX.pill(h(x),'warning')).join('')}</div>
      <div class="ngm-row">${NX.btn('فتح ملف الطالب',{kind:'text',onclick:`studentProfile('${r.s.id}')`})}${NX.btn('الخطة',{kind:'text',onclick:"go('plans')"})}</div></div>`).join('')
    :`<div class="ngm-allgood">${ic('CheckCircle',20)}<span>لا توجد حالات عاجلة في البيانات الحالية.</span></div>`;
  const visits=c.visits.map(v=>`<div class="ngm-card ngm-visit"><div class="ngm-row"><b class="ngm-grow">${h(hn(v.halaqa_id))}</b><small>${h(String(v.visit_date||'').slice(0,10))}</small></div>
      <div class="ngm-sub2">التنظيم ${scoreText(v,'organization_score')} · التدريس ${scoreText(v,'teaching_score')} · المتابعة ${scoreText(v,'followup_score')}</div>
      ${v.notes?`<p class="ngm-p">${h(v.notes)}</p>`:''}${v.action_items?`<div class="ngm-sub">المتابعة: ${h(v.action_items)}</div>`:''}</div>`).join('');
  return `<div class="ngm ngm-sv">
    ${SV.err?NX.notice(h(SV.err),'error'):''}${!online()?NX.notice('أنت دون اتصال: الزيارات والغياب اليومي يحتاجان اتصالاً بالإنترنت.','warning'):''}
    ${SV.loading&&!state.students?.length?NX.skeleton(3):''}${sel}
    <div class="ngm-svgrid">
      <div class="ngm-sv-stats ngm-stats">${smallStat('جلسات الشهر',c.monthSess)}${smallStat('بلا خطة',c.without)}${smallStat('الزيارات',c.visits.length)}</div>
      <section class="ngm-card ngm-sv-follow"><div class="ngm-row"><div class="ngm-grow"><div class="ngm-ct">يحتاج متابعة الآن</div><div class="ngm-sub">مرتبة حسب الأولوية التشغيلية</div></div><span class="ngm-count ${c.rows.length?'warn':''}">${c.rows.length}</span></div>${follow}</section>
      <section class="ngm-card ngm-sv-short"><div class="ngm-ct">اختصارات العمل</div>${SHORTCUTS.map(([t,s,r])=>`<button type="button" class="ngm-short" onclick="go('${r}')"><span class="ngm-grow"><b>${t}</b><small>${s}</small></span>${ic('ChevronLeft',22)}</button>`).join('')}</section>
      <section class="ngm-sv-visits"><div class="ngm-row ngm-vh"><div class="ngm-ct ngm-grow">زيارات المشرف</div>${roleCanAdmin()?NX.btn('إضافة زيارة',{icon:'Add',onclick:'NGM.visit()'}):''}</div>
        ${!c.visits.length&&!SV.loading?NX.empty('لا توجد زيارات مسجلة للحلقة المختارة',{icon:'Fact'}):`<div class="ngm-visitgrid">${visits}</div>`}</section>
    </div></div>`;
};
G.svSel=v=>{SV.sel=v;render()};

/* ---------- SupervisorVisitDialog ---------- */
let VD=null;
G.visit=function(){
  if(!roleCanAdmin())return;
  const hs=(state.halaqas||[]).filter(x=>x.active!==false&&!isArch(x));
  VD={halaqa:SV.sel!=='all'?SV.sel:(hs[0]?.id||''),org:3,teach:3,follow:3,notes:'',actions:'',saving:false,error:'',hs};visitDlg();
};
function scorePicker(label,key){return `<div class="ngm-fl"><span>${label}: ${VD[key]}/5</span><div class="ngm-scores">${[1,2,3,4,5].map(n=>NX.chip(String(n),{selected:VD[key]===n,check:false,onclick:`NGM.vSet('${key}',${n})`})).join('')}</div></div>`}
function visitDlg(){
  const body=`<div class="ngm-form">${NX.select('الحلقة',VD.hs.map(x=>({value:x.id,label:x.name||'حلقة'})),{value:VD.halaqa,onchange:"NGM.vSet('halaqa',this.value,1)"})}
    ${scorePicker('التنظيم','org')}${scorePicker('التدريس','teach')}${scorePicker('المتابعة','follow')}
    ${NX.field('ملاحظات',{html:`<textarea rows="2" oninput="NGM.vSet('notes',this.value,1)">${h(VD.notes)}</textarea>`})}
    ${NX.field('بنود المتابعة',{html:`<textarea rows="2" oninput="NGM.vSet('actions',this.value,1)">${h(VD.actions)}</textarea>`})}
    <div class="ngm-err">${h(VD.error)}</div></div>`;
  NX.dialog('ngmVisit','زيارة إشرافية',body,{cls:'ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmVisit')"})}${NX.btn(VD.saving?'جاري الحفظ…':'حفظ',{disabled:VD.saving||!VD.halaqa,onclick:'NGM.vSave()'})}`});
}
G.vSet=(k,v,quiet)=>{VD[k]=v;if(!quiet)visitDlg()};
G.vSave=async function(){
  if(!VD||VD.saving||!VD.halaqa)return;VD.saving=true;VD.error='';visitDlg();
  try{
    if(!online()||!hasDb())throw new Error('تسجيل الزيارة يحتاج اتصالاً بالإنترنت');
    if(!state.user?.id)throw new Error('الجلسة غير صالحة');
    const t=s=>String(s||'').trim()||null;
    await chk(db.from('supervisor_visits').insert({halaqa_id:VD.halaqa,supervisor_id:state.user.id,visit_date:todayStr(),organization_score:VD.org,teaching_score:VD.teach,followup_score:VD.follow,notes:t(VD.notes),action_items:t(VD.actions)}));
    NX.closeDialog('ngmVisit');VD=null;toast('تم حفظ الزيارة');loadSv(true)
  }catch(e){VD.saving=false;VD.error=err(e)||'تعذر حفظ الزيارة';visitDlg()}
};

/* ============================================================
   3) UsersScreen
   ============================================================ */
const U={status:'pending',q:'',busy:null,msg:null};
const roleAr=v=>({admin:'مسؤول النظام',observer:'مانح',supervisor:'مشرف الحلقات',teacher:'محفّظ الحلقة',guardian:'ولي أمر',student:'طالب'}[v]||'غير محدد');
const uActive=u=>u.active!==false;
function uBadge(u){
  if(u.role==='admin')return NX.pill('مسؤول','info',{cls:'ngm-badge'});
  if(u.approval_status==='pending')return NX.pill('بانتظار الاعتماد','warning',{cls:'ngm-badge'});
  if(u.approval_status==='rejected')return NX.pill('مرفوض','danger',{cls:'ngm-badge'});
  if(!uActive(u))return NX.pill('موقوف','danger',{cls:'ngm-badge'});
  return NX.pill('نشط','success',{cls:'ngm-badge'});
}
const uRequestedRole=u=>u.requested_role||u.role||'guardian';
const uActs=u=>{
  if(u.approval_status==='pending'||u.approval_status==='rejected'){
    if(uRequestedRole(u)==='guardian')return ['review_link','delete'];
    return u.approval_status==='pending'?['approve','reject','delete']:['approve_again','delete'];
  }
  return ['toggle',u.frozen?'unfreeze':'freeze','role',...(['teacher','supervisor'].includes(u.role)?['photo']:[]),'delete'];
};
const ACT={review_link:['طلبات الربط','FamilyRestroom','outlined'],approve:['اعتماد','Check','tonal'],reject:['رفض','Cancel','outlined'],approve_again:['اعتماد من جديد','Check','tonal'],toggle:null,role:['تغيير الصلاحية','ManageAccounts','outlined'],freeze:['تجميد','PauseCircle','outlined'],unfreeze:['فك التجميد','PlayCircle','outlined'],photo:['صورة','AccountCircle','outlined'],delete:['حذف نهائي','DeleteForever','outlined']};
function uBtn(k,u,small){
  let [label,icon,kind]=k==='toggle'?[uActive(u)?'إيقاف':'تفعيل',uActive(u)?'PauseCircle':'PlayCircle','outlined']:ACT[k];
  if(k==='approve'&&U.busy===u.id)label='جاري…';
  return NX.btn(label,{kind,icon:k==='delete'||small?icon:undefined,small,cls:k==='delete'?'ngm-del':'',disabled:!!U.busy||adminUsersReadOnly(),onclick:`NGM.uAct('${k}','${u.id}')`});
}
const uFiltered=()=>{
  const q=U.q.trim().toLowerCase();
  return (state.users||[]).filter(u=>(U.status==='all'||u.approval_status===U.status)&&(!q||String(u.full_name||'').toLowerCase().includes(q)||String(u.email||'').toLowerCase().includes(q)));
};
function uList(){
  const rows=uFiltered();
  if(!rows.length)return NX.empty('لا توجد حسابات في هذا التصنيف',{icon:'AccountCircle'});
  const cards=rows.map(u=>{
    const admin=u.role==='admin',open=!!(U.open&&U.open[u.id]);
    return `<details class="ngm-card ngm-ucard ngm-uacc" ${open?'open':''} ontoggle="NGM.uOpen('${u.id}',this.open)"><summary>${uAv(u)}<span class="ngm-grow"><span class="ngm-name">${h(u.full_name||'مستخدم')}</span><span class="ngm-sub">${admin?'مسؤول النظام':h(roleAr(u.role))}</span></span>${uBadge(u)}<span class="ngm-uchev">${ic('ExpandMore',22)}</span></summary>
      <div class="ngm-ubody"><div class="ngm-sub ngm-mail1">${h(u.email||'—')}${u.phone?' · '+h(u.phone):''}</div>
      <div class="ngm-lab">${admin?'':`الطلب: ${roleAr(uRequestedRole(u))}`}</div>
      ${u.rejection_reason?`<div class="ngm-reject">سبب الرفض: ${h(u.rejection_reason)}</div>`:''}
      ${admin?'':`<div class="ngm-uacts ngm-uacts-s">${uActs(u).map(k=>uBtn(k,u,true)).join('')}</div>`}</div></details>`}).join('');
  const trs=rows.map(u=>{
    const admin=u.role==='admin';
    return `<tr><td><div class="ngm-ucell">${u.avatar_path?uAv(u):NX.avatar(u.full_name||'م')}<div><b>${h(u.full_name||'مستخدم')}</b><small>${h(u.phone||'')}</small></div></div></td>
      <td class="ngm-mail">${h(u.email||'—')}</td>
      <td>${admin?'مسؤول النظام':`<div>${roleAr(u.role)}</div><small>الطلب: ${roleAr(uRequestedRole(u))}</small>`}${u.rejection_reason?`<small class="ngm-reject">سبب الرفض: ${h(u.rejection_reason)}</small>`:''}</td>
      <td>${uBadge(u)}</td><td><div class="ngm-racts">${admin?'—':uActs(u).map(k=>uBtn(k,u,true)).join('')}</div></td></tr>`}).join('');
  return `<div class="ngm-phone">${cards}</div><div class="ngm-desk ngm-tablewrap"><table class="ngm-table"><thead><tr><th>المستخدم</th><th>البريد</th><th>الصلاحية</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>${trs}</tbody></table></div>`;
}
window.usersPage=async function(){
  setTitle('الحسابات والصلاحيات');
  if(!canManageUsers())return `<div class="ngm">${NX.empty('إدارة الحسابات والصلاحيات متاحة لمسؤول النظام فقط.',{icon:'AccountCircle'})}</div>`;
  try{await refreshAdminUsers({force:false,silent:true})}catch(_e){}
  const users=state.users||[],cnt=k=>users.filter(u=>u.approval_status===k).length;
  const ro=adminUsersReadOnly();
  const retry=NX.btn('إعادة المحاولة',{kind:'text',small:true,onclick:'NGM.uRetry()'});
  const roNote=ro?NX.notice(users.length?`<b>عرض محفوظ للقراءة فقط:</b> تعذر تحديث الحسابات من الخادم. آخر تحديث: ${h(state.adminUsersUpdatedAt||'غير معروف')}. ${retry}`:`<b>تعذر تحميل الحسابات من الخادم.</b> لا توجد نسخة محلية محفوظة. ${retry}`,'warning'):'';
  const msg=U.msg?NX.notice(h(U.msg),/^تعذر/.test(U.msg)||U.msg.includes('غير صالح')?'error':'success'):'';
  const chips=chipGrid([['pending','بانتظار الاعتماد'],['approved','معتمدة'],['rejected','مرفوضة'],['all','الكل']].map(([k,l])=>({label:l,selected:U.status===k,onclick:`NGM.uStatus('${k}')`})));
  return `<div class="ngm ngm-users">
    <div class="ngm-desk ngm-umetrics">${NX.metrics([NX.metric('بانتظار الاعتماد',cnt('pending'),{icon:'Schedule',onclick:"NGM.uStatus('pending')"}),NX.metric('معتمدة',cnt('approved'),{icon:'Verified',onclick:"NGM.uStatus('approved')"}),NX.metric('مرفوضة',cnt('rejected'),{icon:'Cancel',onclick:"NGM.uStatus('rejected')"}),NX.metric('الكل',users.length,{icon:'Groups',onclick:"NGM.uStatus('all')"})],4)}</div>
    <div class="ngm-utools">${NX.search(U.q,'بحث بالاسم أو البريد',{oninput:'NGM.uQ(this.value)',cls:'ngm-usearch'})}<div class="ngm-uchips">${chips}</div>${NX.btn('ربط ولي الأمر بالطالب',{kind:'outlined',icon:'FamilyRestroom',cls:'ngm-ulink',onclick:'NGM.gl()'})}</div>
    ${roNote}${msg}<div id="ngmUList">${uList()}</div></div>`;
};
U.open=U.open||{};
G.uOpen=(id,o)=>{U.open[id]=!!o};
G.uStatus=k=>{U.status=k;render()};
G.uQ=v=>{U.q=v;const e=$i('ngmUList');if(e)e.innerHTML=uList()};
G.uRetry=async()=>{try{await refreshAdminUsers({force:true,silent:false})}catch(_e){}render()};
async function uRun(id,fn,success){
  if(adminUsersReadOnly())return toast('تعديل الحسابات يحتاج اتصالاً مباشراً بالخادم');
  U.busy=id;render();
  try{await fn();U.msg=success;toast(success);try{await refreshAdminUsers({force:true,silent:true})}catch(_e){}}
  catch(e){U.msg=err(e)||'تعذر تنفيذ العملية'}
  finally{U.busy=null;render()}
}
const uFind=id=>(state.users||[]).find(u=>u.id===id);
G.uAct=function(k,id){
  const u=uFind(id);if(!u||U.busy)return;
  const req=uRequestedRole(u);
  if(k==='review_link')return go('approvals');
  if(req==='guardian'&&['approve','approve_again','reject'].includes(k))return;
  const approve=()=>chk(db.from('profiles').update({role:req,requested_role:req,approval_status:'approved',active:true,approved_at:new Date().toISOString(),approved_by:state.user?.id,rejection_reason:null}).eq('id',id));
  if(k==='approve')uRun(id,approve,'تم اعتماد الحساب');
  else if(k==='approve_again')uRun(id,approve,'تم اعتماد الحساب من جديد');
  else if(k==='toggle')uRun(id,()=>chk(db.from('profiles').update({active:!uActive(u)}).eq('id',id)),uActive(u)?'تم إيقاف الحساب':'تم تفعيل الحساب');
  else if(k==='freeze')uRun(id,()=>chk(db.from('profiles').update({frozen:true}).eq('id',id)),'تم تجميد الحساب');
  else if(k==='unfreeze')uRun(id,()=>chk(db.from('profiles').update({frozen:false,frozen_reason:null}).eq('id',id)),'تم فك تجميد الحساب');
  else if(k==='photo')uPhoto(id);
  else if(k==='reject')uReject(u);else if(k==='role')uRole(u);else if(k==='delete')uDelete(u);
};
/* RC53: staff photo (small JPEG data URL in profiles.avatar_path, same idea as the student photo). */
function uPhoto(id){const inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.onchange=async()=>{const f=inp.files&&inp.files[0];if(!f)return;try{const data=await window.RC86.photo(f,{size:384,square:true});uRun(id,()=>chk(db.from('profiles').update({avatar_path:data}).eq('id',id)),'تم تحديث الصورة')}catch(e){toast(err(e)||'تعذر قراءة الصورة')}};inp.click()}
const uAv=u=>safeImgSrc(u.avatar_path)?`<img class="s3-av" alt="" src="${safeImgSrc(u.avatar_path)}">`:`<span class="ngm-uic ngm-uinit">${h((window.RC86&&RC86.initial)?RC86.initial(u.full_name):'؟')}</span>`;
function uReject(u){
  NX.dialog('ngmRej','رفض حساب '+(u.full_name||''),NX.field('سبب الرفض (اختياري)',{html:'<textarea id="ngmRejReason" rows="3"></textarea>'}),{cls:'nx-small-dlg ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmRej')"})}${NX.btn('رفض الحساب',{kind:'danger',onclick:`NGM.uRejectGo('${u.id}')`})}`});
}
G.uRejectGo=function(id){
  const user=uFind(id);
  if(!user||uRequestedRole(user)==='guardian'||user.approval_status!=='pending')return;
  const reason=($i('ngmRejReason')?.value||'').trim();NX.closeDialog('ngmRej');
  uRun(id,()=>chk(db.from('profiles').update({approval_status:'rejected',active:false,rejection_reason:reason||null}).eq('id',id)),'تم رفض طلب الحساب');
};
let RL=null;
const RL_ROLES=()=>['guardian','teacher','supervisor','observer'].concat(window.__rc85Owner?['admin']:[]);
function uRole(u){RL={id:u.id,name:u.full_name||'',role:RL_ROLES().includes(u.role)?u.role:'guardian'};roleDlg()}
function roleDlg(){
  NX.dialog('ngmRole','صلاحية '+RL.name,`<div class="ngm-rolelist">${RL_ROLES().map(v=>NX.chip(v==='admin'?'مسؤول جمعية':roleAr(v),{selected:RL.role===v,onclick:`NGM.rSet('${v}')`})).join('')}</div>${RL.role==='admin'?'<p class="nx-t-body-s" style="margin-top:8px">يدير جمعية كاملة. بعد الحفظ عيّنه على جمعية من «الهيكل الإداري».</p>':''}`,{cls:'nx-small-dlg ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmRole')"})}${NX.btn('حفظ',{onclick:'NGM.rGo()'})}`});
}
G.rSet=v=>{RL.role=v;roleDlg()};
G.rGo=function(){
  const {id,role}=RL;NX.closeDialog('ngmRole');
  uRun(id,()=>chk(db.from('profiles').update({role,requested_role:role}).eq('id',id).neq('role','admin')),'تم تغيير الصلاحية');
};
let UD=null;
function uDelete(u){
  UD={id:u.id,typed:''};
  NX.dialog('ngmUDel','حذف الحساب نهائيًا',`<div class="ngm-form"><p class="ngm-p ngm-offline-red">سيتم حذف حساب «${h(u.full_name||'')}» نهائيًا. اكتب حذف للتأكيد.</p>${NX.field('اكتب: حذف',{oninput:'NGM.udTyped(this.value)'})}</div>`,{cls:'nx-small-dlg ngm-dlg',footer:`${NX.btn('إلغاء',{kind:'text',onclick:"NX.closeDialog('ngmUDel')"})}${NX.btn('حذف نهائي',{kind:'danger',id:'ngmUDelOk',disabled:true,onclick:'NGM.udGo()'})}`});
}
G.udTyped=v=>{UD.typed=v;const b=$i('ngmUDelOk');if(b)b.disabled=v.trim()!=='حذف'};
G.udGo=function(){
  if(!UD||UD.typed.trim()!=='حذف')return;const id=UD.id;NX.closeDialog('ngmUDel');
  uRun(id,async()=>{
    const u=uFind(id);if(!u||u.role==='admin'||id===state.user?.id)throw new Error('لا يمكن حذف حساب مسؤول النظام');
    const r=await db.rpc('admin_delete_account',{target_user:id});
    if(r.error)throw new Error(String(r.error.message||'').includes('admin_delete_account')?'شغّل ترحيل v2.17 في Supabase أولاً':r.error.message);
    if(r.data===false)throw new Error('تعذر حذف الحساب نهائياً');
    state.users=(state.users||[]).filter(x=>x.id!==id);try{await loadAll()}catch(_e){}
  },'تم حذف الحساب نهائيًا');
};

/* ---------- Multi-Guardian Link Dialog (rc_admin_link_guardian + rc_unlink_guardian) ---------- */
let GL=null;
G.gl=async function(studentId){
  const sts=allStudents().filter(stActive).sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||''),'ar'));
  const initSid=studentId&&sts.some(s=>s.id===studentId)?studentId:(sts[0]?.id||'');
  GL={sid:initSid,gid:null,q:'',reason:'',guardians:(state.guardianAccounts||[]).slice(),links:[],sts,loading:true,saving:false,error:'',msg:''};glDlg();
  try{
    if(hasDb()&&online()){
      const r=await db.rpc('list_guardian_accounts');
      if(!r.error&&Array.isArray(r.data)){GL.guardians=r.data;state.guardianAccounts=r.data}
    }
    await glCurrent();
  }catch(e){GL.error=err(e)||'تعذر تحميل بيانات الربط'}
  GL.loading=false;glDlg();
};
async function glCurrent(){
  GL.links=[];GL.gid=null;GL.q='';
  if(!GL.sid||!hasDb()||!online())return;
  const r=await db.from('student_guardians').select('guardian_id,is_primary,relation').eq('student_id',GL.sid);
  if(r.error)throw r.error;
  const norm=window.HalaqatiPhase1?.normalizeGuardianLinks;
  GL.links=norm?norm(r.data||[],GL.guardians):(r.data||[]).map(x=>({guardian_id:x.guardian_id,is_primary:!!x.is_primary,relation:x.relation||'ولي أمر',full_name:GL.guardians.find(a=>a.id===x.guardian_id)?.full_name||'ولي أمر',email:GL.guardians.find(a=>a.id===x.guardian_id)?.email||'',phone:GL.guardians.find(a=>a.id===x.guardian_id)?.phone||''}));
}
function glMatches(){
  const linked=new Set((GL.links||[]).map(l=>String(l.guardian_id)));
  const norm=typeof normalizeNameJs==='function'?normalizeNameJs:v=>String(v||'').toLowerCase(),q=norm(GL.q);
  return GL.guardians.filter(g=>!linked.has(String(g.id))&&(!q||norm(g.full_name).includes(q)||String(g.email||'').toLowerCase().includes(String(GL.q).toLowerCase())||String(g.phone||'').includes(GL.q))).slice(0,8);
}
function glResults(){
  const linkedHtml=GL.links.length?`<div class="p1-glist">${GL.links.map(l=>`<div class="p1-grow"><div class="p1-gmeta"><b>${h(l.full_name)}</b><small>${h([l.email,l.phone].filter(Boolean).join(' · ')||l.relation)}</small></div><div class="p1-gacts">${l.is_primary?'<span class="p1-gbadge">أساسي</span>':NX.btn('تعيين أساسي',{kind:'text',small:true,disabled:GL.saving,onclick:`NGM.glPrimary('${h(l.guardian_id)}')`})}${NX.btn('فصل',{kind:'danger',small:true,disabled:GL.saving,onclick:`NGM.glUnlink('${h(l.guardian_id)}')`})}</div></div>`).join('')}</div>`:'<p class="p1-danger-note">لا يوجد أولياء أمور مرتبطون بهذا الطالب بعد.</p>';
  const sel=GL.guardians.find(g=>g.id===GL.gid);
  return `<div class="nx-t-title-s">أولياء الأمور المرتبطون (${GL.links.length})</div>${linkedHtml}<hr class="nx-divider"><div class="nx-t-title-s">إضافة ولي أمر إضافي</div>`
    +(GL.gid?`<div class="ngm-glsel">${ic('FamilyRestroom',20)}<span>${h(sel?.full_name||'ولي الأمر المحدد')}</span>${NX.btn('إلغاء التحديد',{kind:'text',small:true,onclick:'NGM.glClear()'})}</div>`:'')
    +glMatches().map(g=>`<button type="button" class="ngm-li ngm-glrow ${g.id===GL.gid?'on':''}" onclick="NGM.glPick('${g.id}')"><span class="ngm-grow"><b>${h(g.full_name||g.email||'ولي أمر')}</b><small>${h([g.email,g.phone].filter(Boolean).join(' · '))}</small></span>${g.id===GL.gid?ic('Check',20):''}</button>`).join('');
}
function glDlg(){
  const body=`<div class="ngm-form">${GL.loading?NX.skeleton(2):''}${GL.error?NX.notice(h(GL.error),'error'):''}${GL.msg?NX.notice(h(GL.msg),'success'):''}
    ${NX.select('الطالب',GL.sts.map(s=>({value:s.id,label:s.full_name||''})),{value:GL.sid,onchange:'NGM.glStudent(this.value)'})}
    ${NX.search(GL.q,'ابحث عن ولي أمر لإضافته بالاسم أو البريد',{oninput:'NGM.glQ(this.value)'})}
    ${NX.field('سبب الربط أو الفصل (اختياري)',{value:GL.reason||'',oninput:'NGM.glReason(this.value)'})}
    <div class="ngm-glres" id="ngmGlRes">${glResults()}</div></div>`;
  NX.dialog('ngmGl','إدارة أولياء أمور الطالب',body,{cls:'ngm-dlg',footer:`${NX.btn('إغلاق',{kind:'text',disabled:GL.saving,onclick:"NX.closeDialog('ngmGl')"})}${NX.btn(GL.saving?'جاري الحفظ…':'إضافة ولي الأمر',{disabled:GL.loading||GL.saving||!GL.sid||!GL.gid,onclick:'NGM.glSave()'})}`});
}
G.glStudent=async function(id){GL.sid=id;GL.msg='';GL.error='';GL.loading=true;glDlg();try{await glCurrent()}catch(e){GL.error=err(e)}GL.loading=false;glDlg()};
G.glQ=v=>{GL.q=v;if(GL.gid&&GL.guardians.find(g=>g.id===GL.gid)?.full_name!==v)GL.gid=null;const e=$i('ngmGlRes');if(e)e.innerHTML=glResults()};
G.glReason=v=>{GL.reason=v};
G.glPick=id=>{const g=GL.guardians.find(x=>x.id===id);GL.gid=id;GL.q=g?.full_name||'';glDlg()};
G.glClear=()=>{GL.gid=null;GL.q='';glDlg()};
G.glSave=async function(){
  if(!GL||GL.saving||!GL.sid||!GL.gid)return;GL.saving=true;GL.error='';GL.msg='';glDlg();
  try{
    if(!online()||!hasDb())throw new Error('ربط ولي الأمر يحتاج اتصالاً بالإنترنت');
    const r=await db.rpc('rc_admin_link_guardian',{p_student_id:GL.sid,p_guardian_id:GL.gid,p_reason:(GL.reason||'').trim()||'ربط مباشر من مسؤول النظام'});
    if(r.error)throw r.error;
    if(r.data&&r.data.ok===false)throw new Error(r.data.error||'تعذر ربط ولي الأمر');
    GL.gid=null;GL.q='';GL.reason='';
    await glCurrent();
    GL.msg='تمت إضافة ارتباط ولي الأمر بنجاح';U.msg=GL.msg;toast(GL.msg);
  }catch(e){GL.error=err(e)||'تعذر ربط ولي الأمر'}
  GL.saving=false;glDlg();
};
G.glPrimary=async function(gid){
  if(!GL||GL.saving||!GL.sid||!gid)return;GL.saving=true;GL.error='';GL.msg='';glDlg();
  try{
    if(!online()||!hasDb())throw new Error('تحديث ولي الأمر الأساسي يحتاج اتصالاً بالإنترنت');
    await chk(db.rpc('set_student_primary_guardian',{p_student_id:GL.sid,p_guardian_id:gid}));
    const s=(state.students||[]).find(x=>x.id===GL.sid);if(s)s._guardian_id=gid;
    await glCurrent();
    GL.msg='تم تحديث ولي الأمر الأساسي';toast(GL.msg);
  }catch(e){GL.error=err(e)||'تعذر تحديث ولي الأمر الأساسي'}
  GL.saving=false;glDlg();
};
G.glUnlink=function(gid){
  if(!GL||GL.saving||!GL.sid||!gid)return;
  const g=GL.links.find(x=>String(x.guardian_id)===String(gid));
  const reason=(GL.reason||'').trim()||'فصل الارتباط من مسؤول النظام';
  NX.confirm('فصل ولي الأمر',`هل تريد فصل ارتباط «${g?.full_name||'ولي الأمر'}» عن هذا الطالب؟`,'فصل الارتباط',async()=>{
    if(!GL||GL.saving)return;
    GL.saving=true;GL.error='';GL.msg='';glDlg();
    try{
      if(!online()||!hasDb())throw new Error('فصل الارتباط يحتاج اتصالاً بالإنترنت');
      const r=await db.rpc('rc_unlink_guardian',{p_student_id:GL.sid,p_guardian_id:gid,p_reason:reason});
      if(r.error)throw r.error;
      if(r.data&&r.data.ok===false)throw new Error(r.data.error||'تعذر فصل الارتباط');
      await glCurrent();
      GL.msg=`تم فصل ارتباط ${g?.full_name||'ولي الأمر'}`;toast(GL.msg);
    }catch(e){GL.error=err(e)||'تعذر فصل ارتباط ولي الأمر'}
    GL.saving=false;glDlg();
  },{danger:true});
};
})();
