/* Halaqati web RC114 — contests («المسابقات»), mirrors Android ContestsScreens.kt.
   Donor / teacher / supervisor create and see their own contests; the admin creates (approved at once) and decides requests;
   everyone attached to a halaqa reads the approved ones. Every call is an existing RPC (migrations 20261125 / 20261126).
   Lists and halaqa pickers are read from the server on every open (nothing is cached). Rules live in contests/rules.mjs. */
(function(){
  'use strict';
  const R=window.RC50,L=window.ContestRules;
  if(!R||!L||window.__rc114Contests)return;window.__rc114Contests=true;
  const e=R.e,role=()=>state?.profile?.role;
  const C=R.contests={tab:'mine',filter:null,adminFilter:'pending',items:[],halaqas:[],notice:null,busy:false,decide:null};
  const ROLES=['observer','teacher','supervisor','admin','guardian'];
  const STAFF_CREATORS=['teacher','supervisor'];
  const KIND={pending:'warning',approved:'success',rejected:'danger'};

  const contestError=(err,fallback)=>{
    const m=String(err&&err.message||err||'');
    if(/contest_|Could not find the function|PGRST202/i.test(m))return 'ميزة المسابقات لم تُفعَّل على الخادم بعد. حاول لاحقًا أو تواصل مع مدير النظام.';
    return m.trim()||fallback;
  };
  const offline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
  const list=async name=>{const d=await R.rpc(name);return Array.isArray(d)?d:[]};
  const norm=o=>({...o,status:L.statusOf(o.status)});
  const dateText=v=>{const p=L.parseDate(v);return p?L.formatDate(p.y,p.m,p.d):String(v||'')};
  const notice=()=>{const n=C.notice;C.notice=null;return n?`<div class="rc114-notice ${e(n.kind)}" role="status">${e(n.text)}</div>`:''};
  const flash=(text,kind)=>{C.notice={text,kind:kind||'success'}};

  // ---------- card ----------
  const card=(c,i,o)=>{
    const meta=[c.halaqa_name?'الحلقة: '+c.halaqa_name:(c.halaqa_id==null?'الحلقة: لم تُحدَّد بعد':null),o.showDonor&&c.donor_name?`${L.creatorLabel(c.creator_role)}: ${c.donor_name}`:null].filter(Boolean);
    const dates=[c.starts_on?'من '+dateText(c.starts_on):'',c.ends_on?'إلى '+dateText(c.ends_on):''].filter(Boolean).join(' ');
    return `<article class="dn-card rc114-card" aria-label="${e(c.name)}">
      <div class="rc114-head"><h3>${e(c.name)}</h3>${o.showStatus?`<span class="rc114-pill ${KIND[c.status]}">${e(L.STATUS_LABEL[c.status])}</span>`:''}</div>
      <p class="rc114-title">${e(c.title)}</p>
      ${meta.map(m=>`<small class="dn-muted">${e(m)}</small>`).join('')}
      <h4>الشروط</h4><p class="rc114-text">${e(c.conditions)}</p>
      <h4>المكافأة</h4><p class="rc114-text">${e(c.reward)}</p>
      ${dates?`<small class="dn-muted"><bdi dir="ltr">${e(dates)}</bdi></small>`:''}
      ${c.status==='rejected'&&c.reject_reason?`<div class="rc114-notice danger">سبب الرفض: ${e(c.reject_reason)}</div>`:''}
      ${o.actions?`<div class="dn-actions">${o.actions(c,i)}</div>`:''}</article>`;
  };
  const filterBar=(items,cur,fn)=>{
    const opts=[['all',`الكل (${items.length})`],...L.STATUSES.map(s=>[s,`${L.STATUS_LABEL[s]} (${items.filter(c=>c.status===s).length})`])];
    return R.pills(opts,cur||'all',fn);
  };
  const empty=t=>R.card(R.empty(t));

  // ---------- views ----------
  C.mineHtml=async()=>{
    const items=(await list('contest_my')).map(norm);C.items=items;
    const sel=C.filter||null,shown=L.filterByStatus(items,sel);
    const r=role();
    return `${notice()}<div class="dn-actions rc114-top">${R.btn('مسابقة جديدة','RC50.contests.openForm()')}</div>
      ${r==='observer'?'':`<p class="dn-muted">${r==='admin'?'تُعتمد مسابقتك فورًا':'تصل مسابقتك إلى مدير النظام للاعتماد'}، ثم تظهر لأصحاب الحلقة.</p>`}
      ${items.length?filterBar(items,sel,'RC50.contests.setFilter'):''}
      ${!items.length?empty('لم تضف أي مسابقة بعد. أضف مسابقتك الأولى وسترسل إلى مدير النظام للمراجعة.'):!shown.length?empty('لا توجد مسابقات بهذه الحالة'):shown.map((c,i)=>card(c,i,{showStatus:true})).join('')}`;
  };
  C.visibleHtml=async()=>{
    const items=(await list('contest_visible')).map(norm);
    return `${notice()}${items.length?items.map((c,i)=>card(c,i,{showDonor:true})).join(''):empty('لا توجد مسابقات معتمدة لحلقتك الآن')}`;
  };
  C.adminHtml=async()=>{
    const items=(await list('contest_admin_list')).map(norm);C.items=items;
    const sel=C.adminFilter==='all'?null:C.adminFilter,shown=L.filterByStatus(items,sel),pend=items.filter(c=>c.status==='pending').length;
    const actions=(c,i)=>c.status==='pending'?R.btn(c.halaqa_id==null?'تحديد الحلقة واعتماد':'اعتماد',`RC50.contests.openDecide(${i},true)`)+R.btn('رفض',`RC50.contests.openDecide(${i},false)`,'tonal'):'';
    const idx=new Map(items.map((c,i)=>[c.id,i]));
    return `${notice()}<div class="dn-actions rc114-top">${R.btn('مسابقة جديدة','RC50.contests.openForm()')}</div>
      ${items.length?`<div class="rc114-notice ${pend?'warning':'info'}" role="status">${pend?'بانتظار قرارك: '+pend:'لا توجد مسابقات بانتظار القرار'}</div>${filterBar(items,C.adminFilter,'RC50.contests.setAdminFilter')}`:''}
      ${!items.length?empty('لا توجد مسابقات بعد'):!shown.length?empty('لا توجد مسابقات بهذه الحالة'):shown.map(c=>card(c,idx.get(c.id),{showStatus:true,showDonor:true,actions})).join('')}`;
  };
  /** Embeddable body for a role (used by the contribute page). */
  C.bodyFor=async r=>{
    if(r==='admin')return C.adminHtml();
    if(r==='observer')return C.mineHtml();
    if(STAFF_CREATORS.includes(r))return R.seg([['mine','مسابقاتي'],['visible','مسابقات حلقاتي']],C.tab,'RC50.contests.setTab')+(C.tab==='visible'?await C.visibleHtml():await C.mineHtml());
    return C.visibleHtml();
  };
  /** One-line summary for the staff tab of the contribute page. */
  C.summary=async r=>{
    try{
      if(r==='admin'){const n=(await list('contest_admin_list')).map(norm).filter(c=>c.status==='pending').length;return n?`بانتظار قرارك: ${n}`:'لا توجد مسابقات بانتظار قرارك'}
      const mine=(await list('contest_my')).map(norm);
      return mine.length?`مسابقاتك: ${mine.filter(c=>c.status==='approved').length} معتمدة، ${mine.filter(c=>c.status==='pending').length} بانتظار المدير`:'لم تُنشئ مسابقة بعد';
    }catch(_err){return ''}
  };

  R.page('contests',{title:'المسابقات',roles:ROLES,render:async()=>{
    return V2.renderPage();
  }});
  C.setTab=t=>{C.tab=t;C.filter=null;render()};
  C.setFilter=v=>{C.filter=v==='all'?null:v;render()};
  C.setAdminFilter=v=>{C.adminFilter=v;render()};

  // ---------- date field: typing works, the native picker only fills the text ----------
  const dateField=(id,label,hint)=>`<div class="dn-field rc114-fld"><label for="${id}">${e(label)}</label>
    <div class="rc114-date"><input id="${id}" type="text" inputmode="numeric" dir="ltr" autocomplete="off" placeholder="01-12-2026" aria-describedby="${id}H ${id}E" oninput="RC50.contests.dateInput('${id}')">
      <button type="button" class="dn-btn tonal rc114-cal" aria-label="اختيار ${e(label)} من التقويم" onclick="RC50.contests.pickDate('${id}')">تقويم</button>
      <input id="${id}P" class="rc114-nativedate" type="date" tabindex="-1" aria-hidden="true" onchange="RC50.contests.picked('${id}',this.value)"></div>
    <small id="${id}H" class="dn-muted">${e(hint)}</small><small id="${id}E" class="rc114-err" role="alert"></small></div>`;
  C.pickDate=id=>{
    const p=document.getElementById(id+'P');if(!p)return;
    const cur=L.parseDate(document.getElementById(id)?.value);
    if(cur)p.value=`${String(cur.y).padStart(4,'0')}-${String(cur.m).padStart(2,'0')}-${String(cur.d).padStart(2,'0')}`;
    if(id==='cfEnd'){const s=L.parseDate(document.getElementById('cfStart')?.value);p.min=s?`${s.y}-${String(s.m).padStart(2,'0')}-${String(s.d).padStart(2,'0')}`:''}
    try{p.showPicker?p.showPicker():(p.focus(),p.click())}catch(_err){p.focus()}
  };
  C.picked=(id,v)=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v||'');if(!m)return;const t=document.getElementById(id);t.value=L.formatDate(+m[1],+m[2],+m[3]);C.dateInput(id)};
  C.dateInput=id=>{const el=document.getElementById(id),er=document.getElementById(id+'E');if(el&&el.getAttribute('aria-invalid')){el.removeAttribute('aria-invalid');if(er)er.textContent=''}};

  // ---------- halaqa picker (always read from the server when a form opens) ----------
  const halaqaRadios=(name,hs,sel,dis)=>`<fieldset class="rc114-set"><legend>الحلقة المستهدفة</legend>${hs.map(h=>`<label class="dn-check"><input type="radio" name="${name}" value="${e(h.id)}" ${String(sel)===String(h.id)?'checked':''} ${dis?'disabled':''}><span>${e(h.name)}</span></label>`).join('')}</fieldset>`;
  const fetchHalaqas=async()=>{try{return await list('contest_donor_halaqas')}catch(err){return {error:err}}};
  const picked=name=>document.querySelector(`input[name="${name}"]:checked`)?.value||null;

  // ---------- create ----------
  C.openForm=async()=>{
    if(C.busy)return;C.busy=true;
    const hs=await fetchHalaqas();C.busy=false;
    const r=role(),failed=!Array.isArray(hs),arr=failed?[]:hs,state0=L.pickerState(arr.map(h=>h.id));
    C.halaqas=arr;
    let pick='';
    if(failed)pick=`<div class="rc114-notice danger" role="alert">${e(contestError(hs.error,'تعذر تحميل الحلقات'))}</div>`;
    else if(state0==='none')pick=`<div class="rc114-notice info">${e(L.noHalaqaMessage(r))}</div>`;
    else if(state0==='single')pick=`<fieldset class="rc114-set"><legend>الحلقة المستهدفة</legend><span class="rc114-pill neutral">${e(arr[0].name)}</span></fieldset>`;
    else pick=halaqaRadios('cfHalaqa',arr,'',false)+`<small id="cfHalaqaE" class="rc114-err" role="alert"></small>`;
    const blocked=r!=='observer'&&(failed||state0==='none');
    const f=(id,label,rows)=>`<div class="dn-field rc114-fld"><label for="${id}">${e(label)}</label>${rows?`<textarea id="${id}" rows="${rows}" aria-describedby="${id}E"></textarea>`:`<input id="${id}" type="text" aria-describedby="${id}E">`}<small id="${id}E" class="rc114-err" role="alert"></small></div>`;
    R.sheet('dnContest','مسابقة جديدة',`${f('cfName','اسم المسابقة')}${f('cfTitle','العنوان')}${f('cfCond','الشروط',3)}${f('cfReward','المكافأة',2)}
      ${dateField('cfStart','تاريخ البداية (اختياري)','اختر من التقويم أو اكتب 01-12-2026')}${dateField('cfEnd','تاريخ النهاية (اختياري)','اختر من التقويم أو اكتب 31-12-2026')}
      ${pick}<p class="dn-muted">${r==='admin'?'تُعتمد مسابقتك فورًا وتظهر لأصحاب الحلقة.':'تصل المسابقة إلى مدير النظام، وتظهر لأصحاب الحلقة بعد اعتمادها.'}</p><div id="cfServer" class="rc114-notice danger" role="alert" hidden></div>`,
      R.btn('إلغاء','RC50.closeSheet(\'dnContest\')','text')+`<button type="button" id="cfSend" class="dn-btn" ${blocked?'disabled aria-disabled="true"':''} onclick="RC50.contests.submit()">إرسال للمراجعة</button>`);
  };
  const showErrors=(errs,map)=>{
    Object.entries(map).forEach(([k,id])=>{const el=document.getElementById(id),er=document.getElementById(id+'E');
      if(errs[k]){el?.setAttribute('aria-invalid','true');if(er)er.textContent=errs[k]}else{el?.removeAttribute('aria-invalid');if(er)er.textContent=''}});
    const first=document.querySelector('#dnContest [aria-invalid="true"]');first?.focus();
  };
  C.submit=async()=>{
    if(C.busy)return;
    const g=id=>document.getElementById(id)?.value||'';
    const draft={name:g('cfName'),title:g('cfTitle'),conditions:g('cfCond'),reward:g('cfReward'),startsOn:g('cfStart'),endsOn:g('cfEnd')};
    const errs=L.validate(draft);
    const ids=C.halaqas.map(h=>h.id);let hid=ids.length===1?ids[0]:picked('cfHalaqa');
    const needs=L.pickerState(ids)==='choose'&&!hid;
    showErrors(errs,{name:'cfName',title:'cfTitle',conditions:'cfCond',reward:'cfReward',startsOn:'cfStart',endsOn:'cfEnd'});
    const he=document.getElementById('cfHalaqaE');if(he)he.textContent=needs?'اختر الحلقة التي تستهدفها المسابقة':'';
    if(Object.keys(errs).length||needs){if(needs&&!Object.keys(errs).length)document.querySelector('input[name="cfHalaqa"]')?.focus();return}
    if(offline())return serverMsg('cfServer','إرسال المسابقة يحتاج اتصالاً بالإنترنت');
    const btn=document.getElementById('cfSend');C.busy=true;R.busy(btn,true);btn.textContent='جارٍ الإرسال…';
    try{
      await R.rpc('contest_submit',L.buildSubmitArgs(draft,hid));
      R.closeSheet('dnContest');
      flash(role()==='admin'?'أُنشئت المسابقة واعتُمدت، وأُبلغ أصحاب الحلقة':'أُرسلت المسابقة إلى مدير النظام للمراجعة');
      C.busy=false;render();
    }catch(err){C.busy=false;R.busy(btn,false);btn.textContent='إرسال للمراجعة';serverMsg('cfServer',contestError(err,'تعذر إرسال المسابقة'))}
  };
  const serverMsg=(id,t)=>{const el=document.getElementById(id);if(el){el.textContent=t;el.hidden=false}};

  // ---------- admin decision ----------
  C.openDecide=async(i,approve)=>{
    const c=C.items[i];if(!c||c.status!=='pending'||C.busy)return;
    C.decide={c,approve};
    if(!approve){
      R.sheet('dnDecide','رفض المسابقة',`<p><b>${e(c.name)}</b></p><div class="dn-field rc114-fld"><label for="dcReason">سبب الرفض (يظهر لصاحب المسابقة)</label><textarea id="dcReason" rows="3" aria-describedby="dcReasonE"></textarea><small id="dcReasonE" class="rc114-err" role="alert"></small></div><div id="dcServer" class="rc114-notice danger" role="alert" hidden></div>`,
        R.btn('إلغاء','RC50.closeSheet(\'dnDecide\')','text')+`<button type="button" id="dcSend" class="dn-btn" onclick="RC50.contests.decideSend()">رفض</button>`);
      return;
    }
    C.busy=true;const hs=await fetchHalaqas();C.busy=false;
    const arr=Array.isArray(hs)?hs:[];C.halaqas=arr;
    const linkable=c.creator_role==='donor';
    R.sheet('dnDecide','اعتماد المسابقة',`<p><b>${e(c.name)}</b></p>
      ${Array.isArray(hs)?(arr.length?halaqaRadios('dcHalaqa',arr,c.halaqa_id||'',false):'<div class="rc114-notice warning">لا توجد حلقات لعرضها. تحقق من الاتصال ثم أعد المحاولة.</div>'):`<div class="rc114-notice danger" role="alert">${e(contestError(hs.error,'تعذر تحميل الحلقات'))}</div>`}
      <small id="dcHalaqaE" class="rc114-err" role="alert"></small>
      ${linkable?`<label class="dn-check" id="dcLinkRow"><input type="checkbox" id="dcLink" ${c.halaqa_id==null?'checked':''}><span>ربط المانح ${e(c.donor_name||'')} بهذه الحلقة</span></label>`:''}
      <p class="dn-muted">بعد الاعتماد تظهر المسابقة لمحفّظي الحلقة ومشرفيها وأولياء أمور طلابها وطلابها للقراءة فقط.</p><div id="dcServer" class="rc114-notice danger" role="alert" hidden></div>`,
      R.btn('إلغاء','RC50.closeSheet(\'dnDecide\')','text')+`<button type="button" id="dcSend" class="dn-btn" onclick="RC50.contests.decideSend()">اعتماد</button>`);
  };
  C.decideSend=async()=>{
    const d=C.decide;if(!d||C.busy)return;const {c,approve}=d;
    const reason=document.getElementById('dcReason')?.value||'',hid=approve?picked('dcHalaqa'):null;
    const err=L.decisionError(c.status,approve?'approved':'rejected',reason,hid);
    const set=(id,t)=>{const el=document.getElementById(id);if(el)el.textContent=t||''};
    if(err==='reason'){set('dcReasonE','اكتب سبب الرفض (3 أحرف على الأقل)');document.getElementById('dcReason')?.focus();return}
    if(err==='halaqa'){set('dcHalaqaE','اختر الحلقة قبل الاعتماد');document.querySelector('input[name="dcHalaqa"]')?.focus();return}
    if(err)return serverMsg('dcServer','تم البت في المسابقة سابقًا');
    if(offline())return serverMsg('dcServer','القرار يحتاج اتصالاً بالإنترنت');
    const btn=document.getElementById('dcSend');C.busy=true;R.busy(btn,true);
    try{
      const link=!!document.getElementById('dcLink')?.checked&&(hid!==c.halaqa_id||c.halaqa_id==null);
      const ok=await R.rpc('contest_decide',L.buildDecideArgs(c.id,approve,reason,hid,link));
      R.closeSheet('dnDecide');
      if(ok===true)flash(approve?'اعتُمدت المسابقة وأُبلغ صاحبها وأصحاب الحلقة':'رُفضت المسابقة وأُبلغ المانح');else flash('تم البت في هذه المسابقة سابقًا','danger');
      C.busy=false;render();
    }catch(ex){C.busy=false;R.busy(btn,false);serverMsg('dcServer',contestError(ex,'تعذر تنفيذ القرار'))}
  };

  // ---------- Prayer Competitions V2 (Pro, G02 / DEC-06) beside preserved RC114 archive ----------
  const V2_RPC={
    capabilities:'contest_v2_capabilities',list:'contest_v2_list',setup:'contest_v2_setup',
    create:'contest_v2_create',get:'contest_v2_get',overview:'contest_v2_overview',
    delta:'contest_v2_delta',record:'contest_v2_record',recordBatch:'contest_v2_record_batch',
    results:'contest_v2_results',progress:'contest_v2_progress',decide:'contest_v2_decide',
    assignRecorder:'contest_v2_assign_recorder',corrections:'contest_v2_corrections',
    reviewCorrection:'contest_v2_review_correction',suspend:'contest_v2_suspend',
    beginReview:'contest_v2_begin_review',signoff:'contest_v2_signoff',
    finalize:'contest_v2_finalize',reopen:'contest_v2_reopen',transition:'contest_v2_transition',
  };
  const v2Rpc=async(key,args)=>{
    const fn=V2_RPC[key];if(!fn)throw new Error('عملية غير مدعومة');
    if(typeof db!=='undefined'&&db&&typeof db.rpc==='function'){
      const res=await db.rpc(fn,args||{});
      if(res&&res.error){
        const er=new Error(res.error.message||'تعذر التنفيذ');
        er.code=res.error.code;er.details=res.error.details;er.hint=res.error.hint;er.status=res.status;
        throw er;
      }
      return res?res.data:null;
    }
    return R.rpc(fn,args||{});
  };
  const ownerId=()=>String((typeof state!=='undefined'&&(state?.user?.id||state?.profile?.id))||'');
  const draftKey=()=>`halaqati_pv2_draft_${ownerId()||'guest'}`;
  const loadStoredDraft=()=>{try{const raw=sessionStorage.getItem(draftKey());return raw?JSON.parse(raw):null}catch(_e){return null}};
  const saveStoredDraft=d=>{try{if(d)sessionStorage.setItem(draftKey(),JSON.stringify(d));else sessionStorage.removeItem(draftKey())}catch(_e){}};
  const addDaysIso=(isoDay,delta)=>{
    const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDay||''));
    const base=m?Date.UTC(+m[1],+m[2]-1,+m[3]):Date.now();
    return new Date(base+delta*86400000).toISOString().slice(0,10);
  };
  const V2=R.contestsV2={
    owner:'',gen:0,mode:null,caps:null,capsErr:null,listFilter:'active',items:[],
    selected:null,detailTab:'daily',day:'',rows:[],dirty:{},bulkMosque:'',search:'',
    results:[],resultVersion:null,overview:null,corrections:[],corrNext:null,
    notice:null,busy:false,conflict:false,setup:null,roster:null,wizard:null,
    pendingAction:null,pendingOverride:null,
  };
  const syncAccount=()=>{
    const cur=ownerId();
    if(cur!==V2.owner){
      V2.gen+=1;V2.owner=cur;V2.mode=null;V2.caps=null;V2.capsErr=null;V2.items=[];
      V2.selected=null;V2.rows=[];V2.dirty={};V2.bulkMosque='';V2.search='';
      V2.results=[];V2.resultVersion=null;V2.overview=null;V2.corrections=[];V2.corrNext=null;
      V2.notice=null;V2.busy=false;V2.conflict=false;V2.setup=null;V2.roster=null;V2.wizard=null;
      V2.pendingAction=null;V2.pendingOverride=null;
    }
  };
  const nextTok=()=>{syncAccount();return {gen:++V2.gen,owner:V2.owner}};
  const isStale=t=>!t||t.gen!==V2.gen||t.owner!==ownerId();
  const v2Flash=(text,kind)=>{V2.notice={text,kind:kind||'success'}};
  const v2NoticeHtml=()=>{const n=V2.notice;V2.notice=null;return n?`<div class="rc114-notice ${e(n.kind)}" role="${n.kind==='danger'?'alert':'status'}">${e(n.text)}</div>`:''};
  const statusOfV2=c=>{const rs=String(c?.run_status||'').trim();return rs&&rs!=='null'?rs:String(c?.approval_status||'pending').trim()};
  const pillKindV2=s=>['active','finalized'].includes(s)?'success':['rejected','cancelled'].includes(s)?'danger':['pending','in_review','paused','upcoming'].includes(s)?'warning':'neutral';
  const modeBarHtml=()=>`<div class="pv2-modes" role="tablist" aria-label="نوع المسابقات">
    <button type="button" role="tab" aria-selected="${V2.mode==='v2'}" class="pv2-mode ${V2.mode==='v2'?'on':''}" onclick="RC50.contestsV2.setMode('v2')">مسابقات الصلاة (V2)</button>
    <button type="button" role="tab" aria-selected="${V2.mode==='rc114'}" class="pv2-mode ${V2.mode==='rc114'?'on':''}" onclick="RC50.contestsV2.setMode('rc114')">الأرشيف / المسابقات العامة (RC114)</button>
  </div>`;
  const ensureCaps=async(tok)=>{
    if(V2.caps!==null)return V2.caps;
    try{
      const data=await v2Rpc('capabilities');
      if(isStale(tok))return null;
      V2.caps={version:Number(data?.version||0),enabled:!!(data&&data.version===1&&data.enabled===true),server_time:data?.server_time||null};
      V2.capsErr=null;
    }catch(err){
      if(isStale(tok))return null;
      V2.caps={version:0,enabled:false,server_time:null};
      V2.capsErr=L.translateContestV2Error(err,'مسابقات الصلاة (V2) غير متاحة حاليًا.');
    }
    return V2.caps;
  };
  V2.setMode=m=>{syncAccount();V2.mode=m;V2.selected=null;V2.notice=null;render()};
  V2.setListFilter=f=>{syncAccount();V2.listFilter=f;render()};
  V2.setDetailTab=t=>{syncAccount();V2.detailTab=t;V2.notice=null;render()};
  V2.backToList=()=>{syncAccount();V2.selected=null;V2.dirty={};V2.conflict=false;V2.rows=[];V2.notice=null;render()};
  V2.refresh=()=>{syncAccount();V2.caps=null;render()};
  V2.renderPage=async()=>{
    const tok=nextTok();
    const caps=await ensureCaps(tok);
    if(isStale(tok))return '';
    if(!V2.mode)V2.mode=caps&&caps.enabled?'v2':'rc114';
    if(V2.mode==='rc114'){
      let body;
      try{body=await C.bodyFor(role())}catch(err){body=R.card(R.empty(contestError(err,'تعذر تحميل المسابقات')))+R.btn('إعادة المحاولة','render()')}
      if(isStale(tok))return '';
      const info=(!caps||!caps.enabled)&&V2.capsErr?`<div class="rc114-notice info" role="status">${e(V2.capsErr)} يتم عرض الأرشيف والمسابقات العامة (RC114).</div>`:'';
      return modeBarHtml()+info+body;
    }
    if(!caps||!caps.enabled){
      const msg=V2.capsErr||'مسابقات الصلاة (V2) غير مفعّلة على الخادم حاليًا.';
      return modeBarHtml()+`<div class="rc114-notice warning" role="status">${e(msg)} يمكنك استخدام الأرشيف والمسابقات العامة (RC114) في الأعلى.</div>`
        +`<div class="dn-actions">${R.btn('إعادة الفحص',"RC50.contestsV2.refresh()")}${R.btn('فتح الأرشيف (RC114)',"RC50.contestsV2.setMode('rc114')",'tonal')}</div>`;
    }
    if(V2.selected)return modeBarHtml()+await renderDetail(tok);
    return modeBarHtml()+await renderList(tok);
  };

  // ---------- V2 List ----------
  const filterGroup=c=>{
    const rs=String(c?.run_status||'').trim(),ap=String(c?.approval_status||'').trim();
    if(ap==='pending'||ap==='rejected')return 'requests';
    if(rs==='upcoming')return 'upcoming';
    if(['finalized','archived','cancelled'].includes(rs))return 'archive';
    return 'active';
  };
  const renderList=async(tok)=>{
    let listErr=null;
    try{
      const data=await v2Rpc('list');
      if(isStale(tok))return '';
      V2.items=Array.isArray(data)?data:[];
    }catch(err){
      if(isStale(tok))return '';
      V2.items=[];listErr=L.translateContestV2Error(err,'تعذر تحميل مسابقات الصلاة');
    }
    const counts={active:0,upcoming:0,requests:0,archive:0};
    for(const c of V2.items)counts[filterGroup(c)]++;
    const shown=V2.items.filter(c=>filterGroup(c)===V2.listFilter);
    const canCreate=['admin','teacher','supervisor','observer'].includes(role());
    const tabs=[['active',`نشطة (${counts.active})`],['upcoming',`قادمة (${counts.upcoming})`],['requests',`الطلبات (${counts.requests})`],['archive',`الأرشيف (${counts.archive})`]];
    return `${v2NoticeHtml()}
      <div class="pv2-bar">
        <div class="dn-actions">${canCreate?R.btn('+ مسابقة صلاة جديدة','RC50.contestsV2.openWizard()'):''}${R.btn('تحديث','RC50.contestsV2.refresh()','tonal')}</div>
      </div>
      ${listErr?`<div class="rc114-notice danger" role="alert">${e(listErr)}</div>`:''}
      ${R.pills(tabs,V2.listFilter,'RC50.contestsV2.setListFilter')}
      ${!shown.length?empty('لا توجد مسابقات صلاة في هذا القسم حاليًا.'):shown.map(c=>{
        const st=statusOfV2(c),idx=V2.items.indexOf(c);
        const dates=[c.starts_on?dateText(c.starts_on):'',c.ends_on?dateText(c.ends_on):''].filter(Boolean).join(' ← ');
        return `<article class="dn-card rc114-card pv2-card st-${e(st)}" aria-label="${e(c.name||'')}">
          <div class="rc114-head"><h3>${e(c.name||'مسابقة صلاة')}</h3><span class="rc114-pill ${pillKindV2(st)}">${e(L.CONTEST_V2_STATUS_LABEL[st]||st)}</span></div>
          ${c.title&&c.title!==c.name?`<p class="rc114-title">${e(c.title)}</p>`:''}
          ${dates?`<div class="pv2-meta"><bdi dir="ltr">${e(dates)}</bdi></div>`:''}
          ${c.reject_reason?`<div class="rc114-notice danger">سبب الرفض: ${e(c.reject_reason)}</div>`:''}
          <div class="pv2-card-btn">${R.btn('فتح المسابقة',`RC50.contestsV2.openContest(${idx})`)}</div>
        </article>`;
      }).join('')}`;
  };
  V2.openContest=async(idx)=>{
    const c=V2.items[idx];if(!c||!c.id)return;
    const tok=nextTok();
    V2.selected=c;V2.detailTab=statusOfV2(c)==='pending'?'manage':['finalized','archived'].includes(statusOfV2(c))?'results':'daily';
    V2.day=String(c.server_day||L.gazaTodayIso());
    if(c.starts_on&&V2.day<c.starts_on)V2.day=c.starts_on;
    if(c.ends_on&&V2.day>c.ends_on)V2.day=c.ends_on;
    V2.dirty={};V2.conflict=false;V2.rows=[];V2.results=[];V2.overview=null;V2.corrections=[];V2.corrNext=null;
    if(!isStale(tok))render();
  };

  // ---------- V2 Detail ----------
  const fetchDelta=async(tok,contestId,day)=>{
    const collect=async(start)=>{
      const pages=[];let cursor=start,guard=0;
      while(guard++<20){
        const p=await v2Rpc('delta',{p_contest:contestId,p_day:day,p_cursor:cursor,p_limit:100});
        if(isStale(tok))return null;
        if(p&&p.fallback_required)return {retry:true};
        pages.push(p);
        if(!p||!p.has_more||!p.cursor||p.cursor===cursor)break;
        cursor=p.cursor;
      }
      return {pages};
    };
    const res=await collect(null);
    if(!res||isStale(tok))return null;
    if(res.retry){const r2=await collect(null);return r2&&r2.pages?L.mergeContestV2DeltaPages(r2.pages):[]}
    return L.mergeContestV2DeltaPages(res.pages);
  };
  const fetchResults=async(tok,contestId)=>{
    const out=[],seen=new Set();let after=null,ver=null,guard=0;
    while(guard++<50){
      const p=await v2Rpc('results',{p_contest:contestId,p_after_student:after,p_limit:200});
      if(isStale(tok))return null;
      const pv=p&&p.result_version!=null?Number(p.result_version):null;
      if(guard===1)ver=pv;else if(pv!==ver)throw new Error('تغيّرت نسخة النتائج أثناء التحميل؛ حدّث الصفحة.');
      for(const r of Array.isArray(p?.rows)?p.rows:[]){
        const k=String(r.student_key||'');
        if(k&&!seen.has(k)){seen.add(k);out.push(r)}
      }
      const next=p&&p.next_after&&p.next_after!=='null'?String(p.next_after):null;
      if(!next||next===after)break;
      after=next;
    }
    return {rows:out,version:ver};
  };
  const renderDetail=async(tok)=>{
    const cid=V2.selected.id;
    try{
      const fresh=await v2Rpc('get',{p_contest:cid});
      if(isStale(tok))return '';
      if(fresh&&fresh.id===cid)V2.selected=fresh;
    }catch(err){
      if(isStale(tok))return '';
      v2Flash(L.translateContestV2Error(err,'تعذر تحديث بيانات المسابقة'),'warning');
    }
    const c=V2.selected,st=statusOfV2(c);
    const tabs=[['daily','كشف الـ 5 صلوات'],['results','النتائج والترتيب'],['manage','المراجعة والحوكمة']];
    const header=`<div class="pv2-head-row">
      <div><h2>${e(c.name||'مسابقة صلاة')}</h2><span class="rc114-pill ${pillKindV2(st)}">${e(L.CONTEST_V2_STATUS_LABEL[st]||st)}</span></div>
      <div class="dn-actions">${R.btn('رجوع للقائمة','RC50.contestsV2.backToList()','tonal')}</div>
    </div>
    ${c.starts_on||c.ends_on?`<div class="pv2-meta"><bdi dir="ltr">${e([c.starts_on?dateText(c.starts_on):'',c.ends_on?dateText(c.ends_on):''].filter(Boolean).join(' ← '))}</bdi></div>`:''}
    ${c.reject_reason?`<div class="rc114-notice danger">سبب الرفض: ${e(c.reject_reason)}</div>`:''}
    ${R.pills(tabs,V2.detailTab,'RC50.contestsV2.setDetailTab')}`;
    let body='';
    if(V2.detailTab==='daily')body=await renderDaily(tok,c,st);
    else if(V2.detailTab==='results')body=await renderResults(tok,c,st);
    else body=await renderManage(tok,c,st);
    if(isStale(tok))return '';
    return v2NoticeHtml()+header+body;
  };

  // ---------- Daily 5-Prayer Recording Grid ----------
  const cycleStatus=cur=>cur==='in_mosque'?'outside_mosque':cur==='outside_mosque'?'not_prayed':'in_mosque';
  const cellKey=(sid,prayer)=>`${sid}:${prayer}`;
  const isCellEditable=r=>r&&r.fact_revision!=null&&r.status!=='suspended';
  const renderDaily=async(tok,c,st)=>{
    const day=V2.day||L.gazaTodayIso();
    let deltaErr=null;
    if(!V2.rows.length||Object.keys(V2.dirty).length===0){
      try{
        const rows=await fetchDelta(tok,c.id,day);
        if(isStale(tok))return '';
        V2.rows=Array.isArray(rows)?rows:[];
      }catch(err){
        if(isStale(tok))return '';
        deltaErr=L.translateContestV2Error(err,'تعذر تحميل كشف اليوم');
      }
    }
    const q=V2.search.trim().toLowerCase();
    const groups=new Map();
    for(const r of V2.rows){
      const sid=String(r.student_id||'');if(!sid)continue;
      if(q&&!String(r.name||'').toLowerCase().includes(q))continue;
      if(!groups.has(sid))groups.set(sid,{id:sid,name:r.name||'طالب',cells:[]});
      groups.get(sid).cells.push(r);
    }
    const dirtyCount=Object.keys(V2.dirty).length;
    const canSuspend=!!c.can_manage&&['active','paused'].includes(st);
    return `<div class="pv2-daybar">
      <div class="dn-field"><label for="pv2Day">يوم الكشف (توقيت غزة)</label><input id="pv2Day" type="date" dir="ltr" value="${e(day)}" ${c.starts_on?`min="${e(c.starts_on)}"`:''} ${c.ends_on?`max="${e(c.ends_on)}"`:''} onchange="RC50.contestsV2.changeDay(this.value)"></div>
      <div class="dn-field"><label for="pv2Search">بحث بالطالب</label><input id="pv2Search" type="search" value="${e(V2.search)}" placeholder="اسم الطالب…" oninput="RC50.contestsV2.setSearch(this.value)"></div>
      <div class="dn-actions">${R.btn('تحديث الكشف','RC50.contestsV2.reloadDaily()','tonal')}${canSuspend?R.btn('تعليق صلاة/يوم','RC50.contestsV2.openSuspend()','text'):''}</div>
    </div>
    ${V2.conflict?`<div class="rc114-notice danger" role="alert">حدث تعارض في رقم المراجعة (40001). حدّث كشف اليوم للحصول على آخر البيانات ثم أعد حفظ تعديلاتك.</div>`:''}
    ${deltaErr?`<div class="rc114-notice danger" role="alert">${e(deltaErr)}</div>`:''}
    <div class="pv2-legend">
      <span class="rc114-pill success">في المسجد</span>
      <span class="rc114-pill warning">خارج المسجد / بعذر</span>
      <span class="rc114-pill danger">لم يصلِّ</span>
      <span class="rc114-pill">اضغط على الخانة لتبديل الحالة</span>
    </div>
    ${dirtyCount?`<div class="pv2-savebar" role="status">
      <span>تعديلات غير محفوظة: ${dirtyCount}</span>
      <div class="dn-actions">
        <input id="pv2BulkMosque" type="text" maxlength="120" value="${e(V2.bulkMosque)}" placeholder="اسم المسجد للخانات في المسجد…" oninput="RC50.contestsV2.setBulkMosque(this.value)" aria-label="اسم المسجد الافتراضي">
        ${R.btn('حفظ الكشف (دفعة واحدة)','RC50.contestsV2.saveBatch()')}
        ${R.btn('إلغاء التعديلات','RC50.contestsV2.discardDirty()','text')}
      </div>
    </div>`:''}
    ${!groups.size?empty('لا توجد سجلات رصد متاحة لهذا اليوم ضمن نطاقك.'):`<div class="pv2-grid-wrap">${Array.from(groups.values()).map(g=>{
      const hasDirtyMosque=g.cells.some(r=>{const d=V2.dirty[cellKey(r.student_id,r.prayer)];return d&&d.status==='in_mosque'});
      return `<section class="pv2-student" aria-label="${e(g.name)}">
        <div class="pv2-student-head"><b>${e(g.name)}</b><button type="button" class="dn-btn text" onclick="RC50.contestsV2.openProgressByIdx('daily',${V2.rows.indexOf(g.cells[0])})">التقدم</button></div>
        <div class="pv2-cells">${g.cells.map(r=>{
          const k=cellKey(r.student_id,r.prayer),d=V2.dirty[k],curSt=d?d.status:String(r.status||'unrecorded');
          const lbl=L.PRAYER_V2_STATUS_LABEL[curSt]||curSt;
          const idx=V2.rows.indexOf(r);
          const edit=isCellEditable(r);
          return `<button type="button" class="pv2-cell s-${e(curSt)} ${d?'dirty':''}" ${edit?'':'disabled'} onclick="RC50.contestsV2.toggleCell(${idx})" title="${e(L.PRAYER_V2_LABEL[r.prayer]||r.prayer)}: ${e(lbl)}" aria-label="${e(g.name)} - ${e(L.PRAYER_V2_LABEL[r.prayer]||r.prayer)}: ${e(lbl)}">
            <strong>${e(L.PRAYER_V2_LABEL[r.prayer]||r.prayer)}</strong>
            <small>${e(lbl)}</small>
          </button>`;
        }).join('')}</div>
        ${hasDirtyMosque?`<div class="pv2-mosque-row"><label for="mq-${e(g.id)}">اسم المسجد لخانات «في المسجد»:</label><input id="mq-${e(g.id)}" type="text" maxlength="120" value="${e(V2.dirty[cellKey(g.id,(g.cells.find(r=>V2.dirty[cellKey(r.student_id,r.prayer)]?.status==='in_mosque')||{}).prayer)]?.mosque||V2.bulkMosque||'')}" placeholder="اكتب اسم المسجد" oninput="RC50.contestsV2.setStudentMosque('${e(g.id)}',this.value)"></div>`:''}
        ${g.cells.some(r=>r.can_override&&r.override_revision!=null&&r.status!=='suspended')?`<div class="pv2-actions">${g.cells.filter(r=>r.can_override&&r.override_revision!=null&&r.status!=='suspended').map(r=>`<button type="button" class="dn-btn text" onclick="RC50.contestsV2.openOverride(${V2.rows.indexOf(r)})">عذر/حكم (${e(L.PRAYER_V2_LABEL[r.prayer]||r.prayer)})</button>`).join('')}</div>`:''}
      </section>`;
    }).join('')}</div>`}`;
  };
  V2.changeDay=val=>{
    if(!val)return;
    syncAccount();V2.day=val;V2.rows=[];V2.dirty={};V2.conflict=false;render();
  };
  V2.reloadDaily=()=>{syncAccount();V2.rows=[];V2.dirty={};V2.conflict=false;render()};
  V2.setSearch=v=>{
    V2.search=v||'';
    const q=V2.search.trim().toLowerCase();
    document.querySelectorAll('.pv2-student').forEach(el=>{
      const nm=String(el.getAttribute('aria-label')||'').toLowerCase();
      el.hidden=!!q&&!nm.includes(q);
    });
  };
  V2.setBulkMosque=v=>{V2.bulkMosque=v||''};
  V2.setStudentMosque=(sid,v)=>{
    for(const [k,d] of Object.entries(V2.dirty)){
      if(k.startsWith(sid+':')&&d.status==='in_mosque')d.mosque=v||'';
    }
  };
  V2.toggleCell=idx=>{
    const r=V2.rows[idx];if(!r||!isCellEditable(r))return;
    const k=cellKey(r.student_id,r.prayer),prev=V2.dirty[k];
    const next=cycleStatus(prev?prev.status:String(r.status||'unrecorded'));
    const defaultMosque=prev?.mosque||V2.bulkMosque||(Array.isArray(V2.selected?.approved_mosques)&&V2.selected.approved_mosques[0])||'';
    V2.dirty[k]={
      op_id:prev?.op_id||L.newOpId(),student_id:r.student_id,day:V2.day,prayer:r.prayer,
      kind:'fact',status:next,mosque:next==='in_mosque'?defaultMosque:null,
      expected_revision:Number(r.fact_revision),
    };
    render();
  };
  V2.discardDirty=()=>{V2.dirty={};V2.conflict=false;render()};
  V2.saveBatch=async()=>{
    if(V2.busy||!V2.selected)return;
    const rawItems=Object.values(V2.dirty);
    if(!rawItems.length)return;
    let built;
    try{
      built=rawItems.map(it=>L.buildPrayerRecordBatchItem({
        ...it,mosque:it.status==='in_mosque'?String(it.mosque||V2.bulkMosque||'').trim():null,
      }));
    }catch(err){
      v2Flash(err.message||'تحقق من بيانات الكشف قبل الحفظ','danger');return render();
    }
    if(offline()){v2Flash('حفظ الكشف يحتاج اتصالاً بالإنترنت','warning');return render()}
    const tok=nextTok();V2.busy=true;
    try{
      for(let i=0;i<built.length;i+=100){
        await v2Rpc('recordBatch',{p_contest:V2.selected.id,p_items:built.slice(i,i+100)});
        if(isStale(tok))return;
      }
      V2.dirty={};V2.conflict=false;V2.rows=[];
      v2Flash(`تم حفظ ${built.length} رصدًا بنجاح.`);
    }catch(err){
      if(isStale(tok))return;
      const isConflict=String(err?.code||err?.sqlState||'')==='40001'||/revision|conflict|40001|تعارض|تغيّر السجل/i.test(String(err?.message||''));
      V2.conflict=isConflict;
      v2Flash(L.translateContestV2Error(err,'تعذر حفظ الكشف'),'danger');
    }finally{
      if(!isStale(tok)){V2.busy=false;render()}
    }
  };
  V2.openOverride=idx=>{
    const r=V2.rows[idx];if(!r||!r.can_override)return;
    V2.pendingOverride=r;
    R.sheet('pv2Override',`حكم إضافي — ${r.name||''} (${L.PRAYER_V2_LABEL[r.prayer]||r.prayer})`,
      `<div class="dn-field"><label for="pv2OvSt">الحكم</label><select id="pv2OvSt">
        <option value="excused">بعذر</option><option value="condition_unmet">لم يحقق الشروط</option><option value="none">إزالة الحكم الإضافي</option>
      </select></div><div id="pv2OvErr" class="rc114-notice danger" role="alert" hidden></div>`,
      R.btn('إلغاء',"RC50.closeSheet('pv2Override')",'text')+`<button type="button" id="pv2OvSend" class="dn-btn" onclick="RC50.contestsV2.sendOverride()">حفظ الحكم</button>`);
  };
  V2.sendOverride=async()=>{
    const r=V2.pendingOverride;if(!r||V2.busy||!V2.selected)return;
    const st=document.getElementById('pv2OvSt')?.value||'excused';
    const tok=nextTok();const btn=document.getElementById('pv2OvSend');V2.busy=true;R.busy(btn,true);
    try{
      await v2Rpc('record',{p_op:L.newOpId(),p_contest:V2.selected.id,p_student:r.student_id,p_day:V2.day,p_prayer:r.prayer,p_kind:'override',p_status:st,p_mosque:null,p_expected:Number(r.override_revision)});
      if(isStale(tok))return;
      R.closeSheet('pv2Override');V2.rows=[];v2Flash('تم تحديث الحكم الإضافي.');render();
    }catch(err){
      if(isStale(tok))return;
      R.busy(btn,false);const box=document.getElementById('pv2OvErr');if(box){box.textContent=L.translateContestV2Error(err);box.hidden=false}
    }finally{if(!isStale(tok))V2.busy=false}
  };
  V2.openSuspend=()=>{
    const c=V2.selected;if(!c)return;
    R.sheet('pv2Suspend','تعليق رصد صلاة أو يوم',
      `<div class="dn-field"><label for="pv2SusDay">اليوم</label><input id="pv2SusDay" type="date" dir="ltr" value="${e(V2.day||L.gazaTodayIso())}"></div>
      <fieldset class="rc114-set"><legend>الصلوات</legend>${L.PRAYERS_V2.map(p=>`<label class="dn-check"><input type="checkbox" name="pv2SusP" value="${e(p.key)}" checked><span>${e(p.label)}</span></label>`).join('')}</fieldset>
      <label class="dn-check"><input type="checkbox" id="pv2SusActive" checked><span>تفعيل التعليق (ألغِ التحديد لرفع التعليق)</span></label>
      <div class="dn-field"><label for="pv2SusReason">السبب (3 أحرف على الأقل)</label><textarea id="pv2SusReason" rows="2"></textarea></div>
      <div id="pv2SusErr" class="rc114-notice danger" role="alert" hidden></div>`,
      R.btn('إلغاء',"RC50.closeSheet('pv2Suspend')",'text')+`<button type="button" id="pv2SusSend" class="dn-btn" onclick="RC50.contestsV2.sendSuspend()">تنفيذ</button>`);
  };
  V2.sendSuspend=async()=>{
    const c=V2.selected;if(!c||V2.busy)return;
    const day=document.getElementById('pv2SusDay')?.value||V2.day;
    const prayers=[...document.querySelectorAll('input[name="pv2SusP"]:checked')].map(x=>x.value);
    const active=!!document.getElementById('pv2SusActive')?.checked;
    const reason=String(document.getElementById('pv2SusReason')?.value||'').trim();
    const errBox=document.getElementById('pv2SusErr');
    if(!prayers.length||reason.length<3){if(errBox){errBox.textContent='اختر صلاة واحدة على الأقل واكتب سببًا (3 أحرف على الأقل).';errBox.hidden=false}return}
    const tok=nextTok();const btn=document.getElementById('pv2SusSend');V2.busy=true;R.busy(btn,true);
    try{
      await v2Rpc('suspend',{p_op:L.newOpId(),p_contest:c.id,p_day:day,p_prayers:prayers,p_active:active,p_reason:reason});
      if(isStale(tok))return;
      R.closeSheet('pv2Suspend');V2.rows=[];v2Flash(active?'تم تعليق الرصد لليوم والصلوات المحددة.':'تم رفع التعليق بنجاح.');render();
    }catch(err){
      if(isStale(tok))return;
      R.busy(btn,false);if(errBox){errBox.textContent=L.translateContestV2Error(err);errBox.hidden=false}
    }finally{if(!isStale(tok))V2.busy=false}
  };

  // ---------- Results & Progress ----------
  const renderResults=async(tok,c,st)=>{
    let resErr=null,rows=[],mode='published';
    try{
      const r=await fetchResults(tok,c.id);
      if(isStale(tok))return '';
      rows=r.rows;V2.results=rows;V2.resultVersion=r.version;
      if(!rows.length&&!['finalized','archived'].includes(st)){
        const ov=await v2Rpc('overview',{p_contest:c.id,p_offset:0,p_limit:100});
        if(isStale(tok))return '';
        V2.overview=ov;rows=Array.isArray(ov?.rows)?ov.rows:[];mode=ov?.mode||'live';
      }
    }catch(err){
      if(isStale(tok))return '';
      resErr=L.translateContestV2Error(err,'تعذر تحميل النتائج');
    }
    const rankCounts=new Map();
    for(const r of rows){if(r.rank!=null)rankCounts.set(r.rank,(rankCounts.get(r.rank)||0)+1)}
    return `${resErr?`<div class="rc114-notice danger" role="alert">${e(resErr)}</div>`:''}
      <div class="rc114-notice info" role="status">${mode==='published'?'نتائج معتمدة رسميًا':mode==='aggregate'?'ملخص مشاركة عام':'ترتيب مرحلي غير نهائي (تتساوى المراكز عند التعادل)'}</div>
      ${!rows.length?empty('لا توجد نتائج متاحة للعرض بعد.'):`<div class="pv2-scroll"><table class="pv2-table"><thead><tr><th>المركز</th><th>الطالب</th><th>النقاط</th><th>الحالة</th><th></th></tr></thead><tbody>
        ${rows.map((r,ri)=>{
          const tied=r.rank!=null&&rankCounts.get(r.rank)>1;
          const sid=String(r.student_key||r.student_id||'');
          const statusTxt=mode==='published'?(r.eligible?'مؤهل للتكريم':'غير مستوفٍ'):(r.ready?'مستوفٍ مرحليًا':Number(r.unrecorded||0)>0?'رصد غير مكتمل':'غير مستوفٍ');
          return `<tr>
            <td>${r.rank!=null?`${e(r.rank)}${tied?' <span class="rc114-pill warning">تعادل</span>':''}`:'—'}</td>
            <td>${e(r.name_snapshot||r.name||'طالب')}</td>
            <td><bdi dir="ltr">${e(r.points??0)} / ${e(r.counted??0)}</bdi></td>
            <td>${e(statusTxt)}</td>
            <td>${sid?`<button type="button" class="dn-btn text" onclick="RC50.contestsV2.openProgressByIdx('${mode==='published'?'results':'overview'}',${ri})">التفاصيل</button>`:''}</td>
          </tr>`;
        }).join('')}
      </tbody></table></div>`}`;
  };
  V2.openProgressByIdx=(src,idx)=>{
    const item=src==='daily'?V2.rows[idx]:src==='results'?V2.results[idx]:(V2.overview?.rows||[])[idx];
    if(!item)return;
    return V2.openProgress(String(item.student_key||item.student_id||''),String(item.name_snapshot||item.name||''));
  };
  V2.openProgress=async(studentId,studentName)=>{
    if(!V2.selected||!studentId)return;
    const tok=nextTok();
    R.sheet('pv2Progress',`تقدم ${studentName||'الطالب'}`,'<p class="dn-muted">جارٍ التحميل…</p>',R.btn('إغلاق',"RC50.closeSheet('pv2Progress')",'text'));
    try{
      const p=await v2Rpc('progress',{p_contest:V2.selected.id,p_student:studentId});
      if(isStale(tok))return;
      const sc=p?.score||{};
      const cal=Array.isArray(p?.calendar)?p.calendar:[];
      R.sheet('pv2Progress',`تقدم ${studentName||'الطالب'}`,
        `<div class="rc114-notice info">${p?.mode==='published'?'نتيجة معتمدة':'تقدم مرحلي'} · النقاط: <bdi dir="ltr">${e(sc.points??0)} / ${e(sc.counted??0)}</bdi>${sc.rank!=null?` · المركز: ${e(sc.rank)}`:''}</div>
        ${cal.length?`<div class="pv2-checks">${cal.slice(0,120).map(x=>`<div><bdi dir="ltr">${e(x.day)}</bdi> · ${e(L.PRAYER_V2_LABEL[x.prayer]||x.prayer)}: <b>${e(L.PRAYER_V2_STATUS_LABEL[x.status]||x.status)}</b></div>`).join('')}</div>`:'<p class="dn-muted">لا توجد أيام مسجلة بعد.</p>'}`,
        R.btn('إغلاق',"RC50.closeSheet('pv2Progress')",'text'));
    }catch(err){
      if(isStale(tok))return;
      R.sheet('pv2Progress',`تقدم ${studentName||'الطالب'}`,`<div class="rc114-notice danger" role="alert">${e(L.translateContestV2Error(err))}</div>`,R.btn('إغلاق',"RC50.closeSheet('pv2Progress')",'text'));
    }
  };

  // ---------- Lifecycle & Corrections ----------
  const lifecycleActions=(c,st)=>{
    const today=String(c.server_day||L.gazaTodayIso()),out=[];
    if(c.can_manage){
      if(st==='pending')out.push(['approve','اعتماد المسابقة',''],['reject','رفض الطلب','tonal']);
      else if(st==='active'||st==='upcoming'){
        if(!c.ends_on||today<=c.ends_on)out.push(['pause','إيقاف مؤقت','tonal']);
        if(c.ends_on&&today>c.ends_on)out.push(['begin_review','بدء مراجعة النتائج','']);
        out.push(['cancel','إلغاء المسابقة','text']);
      }else if(st==='paused'){
        if(!c.ends_on||today<=c.ends_on)out.push(['resume','استئناف','']);
        else out.push(['begin_review','بدء المراجعة','']);
        out.push(['cancel','إلغاء المسابقة','text']);
      }else if(st==='in_review')out.push(['begin_review','تحديث نسخة المراجعة','tonal'],['finalize','اعتماد النتائج النهائية','']);
      else if(st==='finalized')out.push(['archive','أرشفة','tonal'],['reopen','إعادة فتح النتائج','text']);
      else if(st==='archived')out.push(['reopen','إعادة فتح النتائج','tonal']);
    }
    if(st==='in_review'&&c.can_signoff)out.push(['signoff','تأكيد اكتمال الرصد','']);
    return out;
  };
  const renderManage=async(tok,c,st)=>{
    const acts=lifecycleActions(c,st);
    let corrErr=null;
    if(st!=='pending'){
      try{
        const p=await v2Rpc('corrections',{p_contest:c.id,p_after:null,p_limit:100});
        if(isStale(tok))return '';
        V2.corrections=Array.isArray(p?.rows)?p.rows:[];
        V2.corrNext=p&&p.next_after&&p.next_after!=='null'?String(p.next_after):null;
      }catch(err){
        if(isStale(tok))return '';
        corrErr=L.translateContestV2Error(err,'تعذر تحميل التصحيحات');
      }
    }
    return `<section class="dn-card"><h3>إدارة حالة المسابقة</h3>
      <p class="dn-muted">الحالة الحالية: <b>${e(L.CONTEST_V2_STATUS_LABEL[st]||st)}</b></p>
      ${acts.length?`<div class="pv2-actions">${acts.map(([a,lbl,k])=>R.btn(lbl,`RC50.contestsV2.openAction('${e(a)}','${e(lbl)}')`,k)).join('')}</div>`:'<p class="dn-muted">لا توجد إجراءات إدارية متاحة لحسابك في هذه المرحلة.</p>'}
    </section>
    ${st!=='pending'?`<section class="dn-card"><h3>طلبات التصحيح والمراجعة</h3>
      ${corrErr?`<div class="rc114-notice danger" role="alert">${e(corrErr)}</div>`:''}
      ${!V2.corrections.length?empty('لا توجد تصحيحات معلقة حاليًا.'):V2.corrections.map((q,i)=>`<div class="pv2-corr">
        <b>${e(q.name_snapshot||'طالب')}</b>
        <div class="pv2-meta"><bdi dir="ltr">${e(q.day||'')}</bdi> · ${e(L.PRAYER_V2_LABEL[q.prayer]||q.prayer)} · المقترح: <b>${e(L.PRAYER_V2_STATUS_LABEL[q.proposed_status]||q.proposed_status)}</b></div>
        ${q.can_decide?`<div class="pv2-actions">${R.btn('اعتماد التصحيح',`RC50.contestsV2.decideCorrection(${i},true)`)}${R.btn('رفض التصحيح',`RC50.contestsV2.decideCorrection(${i},false)`,'tonal')}</div>`:''}
      </div>`).join('')}
      ${V2.corrNext?R.btn('عرض المزيد','RC50.contestsV2.moreCorrections()','tonal'):''}
    </section>`:''}`;
  };
  V2.moreCorrections=async()=>{
    if(!V2.selected||!V2.corrNext||V2.busy)return;
    const tok=nextTok();V2.busy=true;
    try{
      const p=await v2Rpc('corrections',{p_contest:V2.selected.id,p_after:V2.corrNext,p_limit:100});
      if(isStale(tok))return;
      const seen=new Set(V2.corrections.map(x=>x.id));
      for(const r of Array.isArray(p?.rows)?p.rows:[])if(!seen.has(r.id))V2.corrections.push(r);
      V2.corrNext=p&&p.next_after&&p.next_after!=='null'?String(p.next_after):null;
      render();
    }catch(err){if(!isStale(tok))v2Flash(L.translateContestV2Error(err),'danger')}
    finally{if(!isStale(tok))V2.busy=false}
  };
  V2.decideCorrection=async(idx,approve)=>{
    const q=V2.corrections[idx];if(!q||V2.busy)return;
    const tok=nextTok();V2.busy=true;
    try{
      await v2Rpc('reviewCorrection',{p_op:L.newOpId(),p_correction:q.id,p_approve:!!approve,p_expected:Number(q.current_revision)});
      if(isStale(tok))return;
      v2Flash(approve?'تم اعتماد التصحيح.':'تم رفض التصحيح.');render();
    }catch(err){
      if(isStale(tok))return;
      v2Flash(L.translateContestV2Error(err),'danger');render();
    }finally{if(!isStale(tok))V2.busy=false}
  };
  V2.openAction=(action,label)=>{
    const needsReason=['reject','pause','resume','cancel','archive','reopen','begin_review'].includes(action);
    V2.pendingAction={action,label,needsReason};
    R.sheet('pv2Action',label,
      `${needsReason?`<div class="dn-field"><label for="pv2ActReason">السبب / ملاحظة القرار (3 أحرف على الأقل)</label><textarea id="pv2ActReason" rows="3"></textarea></div>`:'<p>تأكيد تنفيذ هذا الإجراء على المسابقة؟</p>'}
      <div id="pv2ActErr" class="rc114-notice danger" role="alert" hidden></div>`,
      R.btn('إلغاء',"RC50.closeSheet('pv2Action')",'text')+`<button type="button" id="pv2ActSend" class="dn-btn" onclick="RC50.contestsV2.sendAction()">تأكيد</button>`);
  };
  V2.sendAction=async()=>{
    const a=V2.pendingAction,c=V2.selected;if(!a||!c||V2.busy)return;
    const reason=String(document.getElementById('pv2ActReason')?.value||'').trim();
    const errBox=document.getElementById('pv2ActErr');
    if(a.needsReason&&reason.length<3){if(errBox){errBox.textContent='اكتب سببًا واضحًا (3 أحرف على الأقل).';errBox.hidden=false}return}
    const tok=nextTok(),op=L.newOpId(),btn=document.getElementById('pv2ActSend');V2.busy=true;R.busy(btn,true);
    try{
      if(a.action==='approve'||a.action==='reject')await v2Rpc('decide',{p_op_id:op,p_contest_id:c.id,p_decision:a.action,p_reason:reason||null});
      else if(a.action==='signoff')await v2Rpc('signoff',{p_op:op,p_contest:c.id,p_review:Number(c.review_version||1)});
      else if(a.action==='finalize')await v2Rpc('finalize',{p_op:op,p_contest:c.id,p_review:Number(c.review_version||1)});
      else if(a.action==='begin_review')await v2Rpc('beginReview',{p_op:op,p_contest:c.id,p_reason:reason});
      else if(a.action==='reopen')await v2Rpc('reopen',{p_op:op,p_contest:c.id,p_reason:reason});
      else await v2Rpc('transition',{p_op:op,p_contest:c.id,p_action:a.action,p_reason:reason});
      if(isStale(tok))return;
      R.closeSheet('pv2Action');v2Flash(`تم تنفيذ «${a.label}» بنجاح.`);render();
    }catch(err){
      if(isStale(tok))return;
      R.busy(btn,false);if(errBox){errBox.textContent=L.translateContestV2Error(err);errBox.hidden=false}
    }finally{if(!isStale(tok))V2.busy=false}
  };

  // ---------- 3-Step Idempotent Creation Wizard ----------
  const defaultDraft=()=>{
    const saved=loadStoredDraft();
    if(saved&&L.isUuidV2(saved.p_op_id))return saved;
    const today=L.gazaTodayIso();
    const d={
      p_op_id:L.newOpId(),step:0,name:'',title:'',conditions:'',reward:'',
      starts_on:today,ends_on:addDaysIso(today,29),
      scope_kind:'halaqa',scope_ids:[],student_ids:null,
      prayers:['fajr','dhuhr','asr','maghrib','isha'],
      winners_count:3,tie_policy:'shared_rank',excuse_policy:'keep_in_denom',
      initial_grace_days:7,edit_grace_days:3,review_hours:72,
      min_rate:'',min_coverage:'',approved_mosques:'',late_join_until:'',
      show_rank_to_guardian:false,achievement_certificates:false,
    };
    saveStoredDraft(d);return d;
  };
  const syncWizardInputs=()=>{
    const w=V2.wizard;if(!w)return;
    const val=id=>{const el=document.getElementById(id);return el?el.value:undefined};
    if(w.step===0){
      for(const [id,k] of [['pwName','name'],['pwTitle','title'],['pwCond','conditions'],['pwReward','reward'],['pwStart','starts_on'],['pwEnd','ends_on']]){
        const v=val(id);if(v!==undefined)w[k]=v;
      }
    }else if(w.step===2){
      for(const [id,k] of [['pwWin','winners_count'],['pwTie','tie_policy'],['pwExc','excuse_policy'],['pwIG','initial_grace_days'],['pwEG','edit_grace_days'],['pwRH','review_hours'],['pwMR','min_rate'],['pwMC','min_coverage'],['pwMosq','approved_mosques'],['pwLate','late_join_until']]){
        const v=val(id);if(v!==undefined)w[k]=v;
      }
      const sr=document.getElementById('pwRank'),ac=document.getElementById('pwCert');
      if(sr)w.show_rank_to_guardian=sr.checked;
      if(ac)w.achievement_certificates=ac.checked;
    }
    saveStoredDraft(w);
  };
  const renderWizard=()=>{
    const w=V2.wizard;if(!w)return;
    const steps=['1. بيانات المسابقة','2. النطاق والطلاب','3. القواعد والصلوات'];
    const stepBar=`<div class="pv2-steps" role="tablist">${steps.map((s,i)=>`<button type="button" role="tab" aria-selected="${w.step===i}" class="pv2-step ${w.step===i?'on':''}" onclick="RC50.contestsV2.wizStep(${i})">${e(s)}</button>`).join('')}</div>`;
    let body='';
    if(w.step===0){
      body=`<div class="dn-field"><label for="pwName">اسم المسابقة (3–80 حرفًا)</label><input id="pwName" type="text" maxlength="80" value="${e(w.name)}"></div>
        <div class="dn-field"><label for="pwTitle">العنوان الفرعي / الوصف (3–120 حرفًا)</label><input id="pwTitle" type="text" maxlength="120" value="${e(w.title)}"></div>
        <div class="dn-field"><label for="pwCond">الشروط (10 أحرف على الأقل)</label><textarea id="pwCond" rows="3" maxlength="2000">${e(w.conditions)}</textarea></div>
        <div class="dn-field"><label for="pwReward">المكافأة / الجوائز (3–500 حرف)</label><textarea id="pwReward" rows="2" maxlength="500">${e(w.reward)}</textarea></div>
        <div class="pv2-row">
          <div class="dn-field"><label for="pwStart">تاريخ البداية</label><input id="pwStart" type="date" dir="ltr" value="${e(w.starts_on)}"></div>
          <div class="dn-field"><label for="pwEnd">تاريخ النهاية</label><input id="pwEnd" type="date" dir="ltr" value="${e(w.ends_on)}"></div>
        </div>`;
    }else if(w.step===1){
      const opts=V2.setup||{},roster=V2.roster||{};
      const srcKey=w.scope_kind==='center'?'centers':w.scope_kind==='association'?'associations':'halaqas';
      const rows=Array.isArray(opts[srcKey])?opts[srcKey]:[];
      const students=Array.isArray(roster.students)?roster.students:[];
      const allSelected=w.student_ids===null;
      body=`<div class="pv2-chips">${L.CONTEST_V2_SCOPE_KINDS.map(sk=>`<button type="button" class="pv2-chip ${w.scope_kind===sk.key?'on':''}" onclick="RC50.contestsV2.wizScopeKind('${e(sk.key)}')">${e(sk.label)}</button>`).join('')}</div>
        ${!rows.length?'<div class="rc114-notice info">لا توجد عناصر نطاق متاحة لهذا الخيار.</div>':`<fieldset class="rc114-set"><legend>اختر النطاق</legend><div class="pv2-checks">${rows.map(r=>{
          const checked=w.scope_ids.includes(r.id),typ=w.scope_kind==='multiple_halaqas'?'checkbox':'radio';
          return `<label class="dn-check"><input type="${typ}" name="pwScope" value="${e(r.id)}" ${checked?'checked':''} onchange="RC50.contestsV2.wizToggleScope('${e(r.id)}',this.checked)"><span>${e(r.name||r.id)}</span></label>`;
        }).join('')}</div></fieldset>`}
        ${w.scope_ids.length?`<fieldset class="rc114-set"><legend>الطلاب المؤهلون (${e(roster.participant_count??0)})</legend>
          <label class="dn-check"><input type="checkbox" ${allSelected?'checked':''} ${roster.all_only?'disabled':''} onchange="RC50.contestsV2.wizAllStudents(this.checked)"><span>جميع الطلاب المؤهلين في النطاق</span></label>
          ${!allSelected&&!roster.all_only?`<div class="pv2-checks">${students.map(s=>`<label class="dn-check"><input type="checkbox" ${(w.student_ids||[]).includes(s.id)?'checked':''} onchange="RC50.contestsV2.wizToggleStudent('${e(s.id)}',this.checked)"><span>${e(s.name||s.id)}</span></label>`).join('')}</div>`:''}
        </fieldset>`:''}`;
    }else{
      const pSet=new Set(w.prayers||[]);
      body=`<fieldset class="rc114-set"><legend>الصلوات المطلوبة</legend>
          <div class="pv2-chips">
            <button type="button" class="pv2-chip ${pSet.size===1&&pSet.has('fajr')?'on':''}" onclick="RC50.contestsV2.wizPreset('fajr')">فرسان الفجر</button>
            <button type="button" class="pv2-chip ${pSet.size===5?'on':''}" onclick="RC50.contestsV2.wizPreset('all')">الصلوات الخمس</button>
          </div>
          <div class="pv2-chips">${L.PRAYERS_V2.map(p=>`<button type="button" class="pv2-chip ${pSet.has(p.key)?'on':''}" onclick="RC50.contestsV2.wizTogglePrayer('${e(p.key)}')">${e(p.label)}</button>`).join('')}</div>
        </fieldset>
        <div class="pv2-row">
          <div class="dn-field"><label for="pwWin">عدد المكرمين</label><input id="pwWin" type="number" min="1" max="5000" value="${e(w.winners_count)}"></div>
          <div class="dn-field"><label for="pwTie">سياسة التعادل</label><select id="pwTie">${L.CONTEST_V2_TIE_POLICIES.map(t=>`<option value="${e(t.key)}" ${w.tie_policy===t.key?'selected':''}>${e(t.label)}</option>`).join('')}</select></div>
          <div class="dn-field"><label for="pwExc">سياسة الأعذار</label><select id="pwExc">${L.CONTEST_V2_EXCUSE_POLICIES.map(t=>`<option value="${e(t.key)}" ${w.excuse_policy===t.key?'selected':''}>${e(t.label)}</option>`).join('')}</select></div>
        </div>
        <div class="pv2-row">
          <div class="dn-field"><label for="pwIG">مهلة الرصد (أيام)</label><input id="pwIG" type="number" min="0" max="365" value="${e(w.initial_grace_days)}"></div>
          <div class="dn-field"><label for="pwEG">مهلة التعديل (أيام)</label><input id="pwEG" type="number" min="0" max="365" value="${e(w.edit_grace_days)}"></div>
          <div class="dn-field"><label for="pwRH">مدة المراجعة (ساعات)</label><input id="pwRH" type="number" min="1" max="8760" value="${e(w.review_hours)}"></div>
        </div>
        <div class="pv2-row">
          <div class="dn-field"><label for="pwMR">الحد الأدنى للنسبة % (اختياري)</label><input id="pwMR" type="number" min="0" max="100" value="${e(w.min_rate)}"></div>
          <div class="dn-field"><label for="pwMC">الحد الأدنى للتغطية % (اختياري)</label><input id="pwMC" type="number" min="0" max="100" value="${e(w.min_coverage)}"></div>
          <div class="dn-field"><label for="pwLate">آخر موعد انضمام (اختياري)</label><input id="pwLate" type="date" dir="ltr" value="${e(w.late_join_until)}"></div>
        </div>
        <div class="dn-field"><label for="pwMosq">المساجد المعتمدة (افصل بفاصلة، اختياري)</label><input id="pwMosq" type="text" value="${e(w.approved_mosques)}" placeholder="مثال: مسجد النور، مسجد الرحمة"></div>
        <label class="dn-check"><input id="pwRank" type="checkbox" ${w.show_rank_to_guardian?'checked':''}><span>إظهار ترتيب الطالب لولي الأمر</span></label>
        <label class="dn-check"><input id="pwCert" type="checkbox" ${w.achievement_certificates?'checked':''}><span>إصدار شهادات إنجاز للمؤهلين</span></label>`;
    }
    const footer=R.btn('إلغاء',"RC50.closeSheet('pv2Wizard')",'text')
      +(w.step>0?R.btn('السابق',`RC50.contestsV2.wizStep(${w.step-1})`,'tonal'):'')
      +(w.step<2?R.btn('التالي',`RC50.contestsV2.wizStep(${w.step+1})`):`<button type="button" id="pwSend" class="dn-btn" onclick="RC50.contestsV2.submitWizard()">إرسال للاعتماد</button>`);
    R.sheet('pv2Wizard','إنشاء مسابقة صلاة جديدة (V2)',`${stepBar}${body}<div id="pwErr" class="rc114-notice danger" role="alert" hidden></div>`,footer);
  };
  V2.openWizard=async()=>{
    if(V2.busy)return;
    const tok=nextTok();V2.busy=true;
    try{
      const setup=await v2Rpc('setup');
      if(isStale(tok))return;
      if(!setup||setup.can_create===false){v2Flash('لا يملك هذا الحساب صلاحية إنشاء مسابقة صلاة جديدة.','warning');return render()}
      V2.setup=setup;V2.roster=null;V2.wizard=defaultDraft();
      if(V2.wizard.scope_ids&&V2.wizard.scope_ids.length){
        try{
          V2.roster=await v2Rpc('setup',{p_scope_kind:V2.wizard.scope_kind,p_scope_ids:V2.wizard.scope_ids});
          if(isStale(tok))return;
        }catch(_e){if(isStale(tok))return;V2.roster=null;V2.wizard.scope_ids=[];V2.wizard.student_ids=null}
      }
      renderWizard();
    }catch(err){
      if(!isStale(tok)){v2Flash(L.translateContestV2Error(err,'تعذر فتح معالج إنشاء المسابقة'),'danger');render()}
    }finally{if(!isStale(tok))V2.busy=false}
  };
  V2.wizStep=n=>{syncWizardInputs();V2.wizard.step=Math.max(0,Math.min(2,n));renderWizard()};
  V2.wizScopeKind=k=>{syncWizardInputs();V2.wizard.scope_kind=k;V2.wizard.scope_ids=[];V2.wizard.student_ids=null;V2.roster=null;saveStoredDraft(V2.wizard);renderWizard()};
  V2.wizToggleScope=async(id,checked)=>{
    syncWizardInputs();
    if(V2.wizard.scope_kind==='multiple_halaqas'){
      const cur=Array.isArray(V2.wizard.scope_ids)?V2.wizard.scope_ids:[];
      V2.wizard.scope_ids=checked?(cur.includes(id)?cur:[...cur,id]):cur.filter(x=>x!==id);
    }else V2.wizard.scope_ids=checked?[id]:[];
    V2.wizard.student_ids=null;saveStoredDraft(V2.wizard);
    if(V2.wizard.scope_ids.length){
      const tok=nextTok();
      try{
        const r=await v2Rpc('setup',{p_scope_kind:V2.wizard.scope_kind,p_scope_ids:V2.wizard.scope_ids.slice().sort()});
        if(isStale(tok))return;
        V2.roster=r;
      }catch(err){if(!isStale(tok))V2.roster=null}
    }else V2.roster=null;
    renderWizard();
  };
  V2.wizAllStudents=all=>{V2.wizard.student_ids=all?null:[];saveStoredDraft(V2.wizard);renderWizard()};
  V2.wizToggleStudent=(id,checked)=>{
    const cur=Array.isArray(V2.wizard.student_ids)?V2.wizard.student_ids:[];
    V2.wizard.student_ids=checked?(cur.includes(id)?cur:[...cur,id]):cur.filter(x=>x!==id);
    saveStoredDraft(V2.wizard);
  };
  V2.wizPreset=p=>{syncWizardInputs();V2.wizard.prayers=p==='fajr'?['fajr']:L.PRAYER_V2_KEYS.slice();saveStoredDraft(V2.wizard);renderWizard()};
  V2.wizTogglePrayer=k=>{
    syncWizardInputs();
    const cur=Array.isArray(V2.wizard.prayers)?V2.wizard.prayers:[];
    const next=cur.includes(k)?cur.filter(x=>x!==k):[...cur,k];
    V2.wizard.prayers=L.PRAYER_V2_KEYS.filter(x=>next.includes(x));saveStoredDraft(V2.wizard);renderWizard();
  };
  V2.submitWizard=async()=>{
    if(V2.busy||!V2.wizard)return;
    syncWizardInputs();
    const errBox=document.getElementById('pwErr');
    let payload;
    try{payload=L.buildContestV2CreatePayload(V2.wizard)}
    catch(err){if(errBox){errBox.textContent=err.message;errBox.hidden=false}return}
    if(offline()){if(errBox){errBox.textContent='إنشاء المسابقة يحتاج اتصالاً بالإنترنت.';errBox.hidden=false}return}
    const tok=nextTok(),btn=document.getElementById('pwSend');V2.busy=true;R.busy(btn,true);
    try{
      await v2Rpc('create',payload);
      if(isStale(tok))return;
      saveStoredDraft(null);V2.wizard=null;V2.listFilter='requests';
      R.closeSheet('pv2Wizard');v2Flash('تم إرسال مسابقة الصلاة للاعتماد بنجاح.');render();
    }catch(err){
      if(isStale(tok))return;
      R.busy(btn,false);
      // Keep draft & p_op_id persisted so retrying never duplicates the contest (R18).
      if(errBox){errBox.textContent=L.translateContestV2Error(err,'تعذر إرسال المسابقة؛ يمكنك إعادة المحاولة بأمان دون تكرار.');errBox.hidden=false}
    }finally{if(!isStale(tok))V2.busy=false}
  };

  // ---------- navigation: the donor gets a «المسابقات» drawer entry (staff and guardian reach contests through «المساهمة») ----------
  const navBase=window.navItems;
  window.navItems=function(){
    const items=navBase.apply(this,arguments);
    if(role()==='observer'&&!items.some(x=>x[0]==='contests')){const i=items.findIndex(x=>x[0]==='donor_support');items.splice(i<0?items.length:i+1,0,['contests','المسابقات'])}
    return items;
  };
  const svgBase=window.navSvg;
  const TRO='<path d="M8 21h8M12 17v4"/><path d="M7 4h10v4a5 5 0 0 1-10 0Z"/><path d="M7 6H4v1a4 4 0 0 0 4 4M17 6h3v1a4 4 0 0 1-4 4"/>';
  window.navSvg=function(p){return p==='contests'?`<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${TRO}</svg>`:svgBase(p)};
  window.iconFor=window.navSvg;
})();
