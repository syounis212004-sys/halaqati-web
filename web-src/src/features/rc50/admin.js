/* Halaqati web 2.86.0 — admin pages: monthly honour awards V2 (with RC46 archive fallback) and support & donors (RC48/RC49). */
(function(){
  'use strict';
  const R=window.RC50,e=R.e,ADM=['admin'];
  const ymNow=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`};
  const lastMonth=()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`};
  const KINDS=[['teacher','دعم المحفّظين'],['admin','دعم مسؤول النظام'],['hospitality','ضيافة للطلاب'],['award','جوائز الطلاب'],['other','أخرى']];
  const RECS=[['once','مرة واحدة'],['weekly','أسبوعي'],['monthly','شهري']];
  const CURS=[['ILS','شيكل ₪'],['USD','دولار أمريكي $'],['JOD','دينار أردني']];
  const kind=k=>(KINDS.find(x=>x[0]===k)||[])[1]||k,rec=k=>(RECS.find(x=>x[0]===k)||[])[1]||k;
  const opts=(arr,cur)=>arr.map(([v,l])=>`<option value="${e(v)}" ${v===cur?'selected':''}>${e(l)}</option>`).join('');
  const PSTATUS={pledged:'متعهَّد',received:'تم الاستلام',delivered:'سُلّم'};

  // ================= monthly honour awards (V2 + RC46 fallback) =================
  const A=R.aw={mode:'v2',month:null,scope:'halaqa',v2Month:lastMonth(),v2Halaqa:null,v2Track:null,v2Gen:0,v2Ctx:[],v2Snap:null,v2Rows:[],v2Busy:false};
  const REGULAR_TRACKS=[['general_hifz','الحفظ العام'],['tathbit','التثبيت'],['attendance','الحضور'],['behavior','السلوك'],['improvement','التحسّن']];
  const PROGRAM_TRACKS=[['program','البرنامج'],['attendance','الحضور'],['behavior','السلوك'],['improvement','التحسّن']];
  const tracksForType=t=>t&&t!=='regular'?PROGRAM_TRACKS:REGULAR_TRACKS;
  const trackLabel=k=>([...REGULAR_TRACKS,...PROGRAM_TRACKS].find(x=>x[0]===k)||[])[1]||k;
  const METRIC_LABELS={hifz:'الحفظ',sard:'السرد',tathbit:'التثبيت',attendance:'الحضور',absences:'غياب بلا عذر',behavior:'السلوك',quality:'الجودة',exam:'الاختبار',education:'التربوي',improvement:'التحسّن',change_points:'نقاط التحسّن'};
  const STATE_LABELS={eligible:'مؤهل',ineligible:'غير مؤهل',incomplete:'بيانات ناقصة',excluded:'مستبعد'};
  const STATUS_LABELS={unavailable:'غير متاح',draft:'مسودة',approved:'معتمد'};
  const errMap=[
    ['current month is preliminary','الشهر الحالي أو القادم أولي ولا يمكن اعتماده بعد.'],
    ['results changed; reload','تغيّرت النتائج على الخادم؛ أعد تحميل الصفحة ثم حاول مجددًا.'],
    ['reviewed scopes changed; reload','تغيّرت النطاقات المسودة؛ أعد فتح معاينة اعتماد الشهر ثم حاول مجددًا.'],
    ['archive changed; recompute draft','تغيّرت بيانات الأرشيف بعد الحساب؛ أعد حساب المسودة قبل الاعتماد.'],
    ['legacy approved month preserved','هذا الشهر معتمد بالنظام السابق (RC46) ومحفوظ دون تعديل.'],
    ['reopen approved scope first','هذا النطاق معتمد؛ أعد فتحه مع سبب واضح أولًا.'],
    ['approved scope requires explicit reopen reason','إعادة فتح نطاق معتمد تتطلب سببًا واضحًا (٣ إلى ١٠٠٠ حرف).'],
    ['scope is not approved','هذا النطاق ليس معتمدًا ولا يحتاج إلى إعادة فتح.'],
    ['configure policy first','لم تُضبط سياسة التكريم لهذه الحلقة والمسار بعد.'],
    ['track does not match halaqa','المسار المختار لا يتوافق مع نوع هذه الحلقة.'],
    ['unsupported track','المسار المختار غير مدعوم.'],
    ['empty scope','لا توجد نتائج في هذا النطاق للاعتماد.'],
    ['student outside result scope','الطالب ليس ضمن نتائج هذا التشغيل.'],
    ['invalid review','بيانات المراجعة غير صالحة؛ تأكد أن السبب بين ٣ و١٠٠٠ حرف.'],
    ['invalid track','المسار المختار غير صالح.'],
    ['not allowed','ليست لديك صلاحية تنفيذ هذا الإجراء في هذه الحلقة.']
  ];
  const awErr=err=>{
    const msg=String((err&&err.message)||err||'');
    const low=msg.toLowerCase();
    for(const [k,ar] of errMap){if(low.includes(k))return ar}
    return msg||'تعذر تنفيذ العملية.';
  };
  const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m||''));
  const isPreliminaryMonth=m=>validMonth(m)&&m>=ymNow();
  const countMissing=rows=>(Array.isArray(rows)?rows:[]).filter(r=>Array.isArray(r?.grade?.missing)&&r.grade.missing.length>0&&r?.grade?.state!=='excluded').length;
  const reasonLen=v=>String(v==null?'':v).trim().length;
  const reasonOk=v=>{const n=reasonLen(v);return n>=3&&n<=1000};
  const labelList=arr=>(Array.isArray(arr)?arr:[]).map(k=>METRIC_LABELS[k]||k).join('، ');
  const normRunId=v=>{if(v==null||v==='')return null;const n=Number(v);return Number.isSafeInteger(n)?n:v};
  const scopeParams=()=>({p_month:A.v2Month+'-01',p_halaqa:A.v2Halaqa,p_track:A.v2Track});
  const modalState={onOk:null,id:null,busy:false};
  const openReasonModal=({id,title,intro,warnHtml,okLabel,danger,placeholder,onOk})=>{
    modalState.onOk=onOk;modalState.id=id;modalState.busy=false;
    const body=`${intro?`<p class="dn-muted">${e(intro)}</p>`:''}${warnHtml||''}
      <label class="dn-field"><span>السبب (٣ إلى ١٠٠٠ حرف)</span><textarea id="${e(id)}Reason" rows="3" maxlength="1000" placeholder="${e(placeholder||'اكتب سببًا واضحًا يُوثّق في سجل المراجعة…')}" oninput="RC50.awV2ReasonInput('${e(id)}')"></textarea></label>
      <small id="${e(id)}Hint" class="dn-muted" aria-live="polite">0 / 1000 — الحد الأدنى ٣ أحرف</small>
      <div id="${e(id)}Err" class="dn-alert" hidden role="alert"></div>`;
    const foot=`<button type="button" class="dn-btn text" onclick="RC50.closeSheet('${e(id)}')">إلغاء</button><button type="button" id="${e(id)}Ok" class="dn-btn${danger?' danger':''}" disabled aria-disabled="true" onclick="RC50.awV2ReasonSubmit('${e(id)}')">${e(okLabel||'تأكيد')}</button>`;
    R.sheet(id,title,body,foot);
    setTimeout(()=>{const t=document.getElementById(id+'Reason');if(t)t.focus()},30);
  };
  R.awV2ReasonInput=id=>{
    const t=document.getElementById(id+'Reason'),h=document.getElementById(id+'Hint'),b=document.getElementById(id+'Ok'),er=document.getElementById(id+'Err');
    if(!t)return;
    const n=reasonLen(t.value),ok=n>=3&&n<=1000;
    if(h){h.textContent=ok?`${n} / 1000 — جاهز`:(n<3?`${n} / 1000 — الحد الأدنى ٣ أحرف`:`${n} / 1000 — تجاوز الحد الأقصى`);h.className=ok?'dn-ok':'dn-muted'}
    if(b&&!modalState.busy){b.disabled=!ok;b.setAttribute('aria-disabled',ok?'false':'true')}
    if(er)er.hidden=true;
  };
  R.awV2ReasonSubmit=async id=>{
    if(modalState.busy||modalState.id!==id||typeof modalState.onOk!=='function')return;
    const t=document.getElementById(id+'Reason'),b=document.getElementById(id+'Ok'),er=document.getElementById(id+'Err');
    const reason=String(t?t.value:'').trim();
    if(!reasonOk(reason)){R.awV2ReasonInput(id);return}
    modalState.busy=true;
    if(b){b.disabled=true;b.classList.add('dn-busy')}
    try{
      await modalState.onOk(reason);
      modalState.busy=false;
      R.closeSheet(id);
    }catch(err){
      modalState.busy=false;
      const msg=awErr(err);
      if(er){er.textContent=msg;er.hidden=false}
      if(b){b.classList.remove('dn-busy');b.disabled=false;b.setAttribute('aria-disabled','false')}
      R.toast(msg);
    }
  };
  // Exposed for pure contract tests without touching runtime globals.
  R.awV2Helpers={awErr,isPreliminaryMonth,tracksForType,trackLabel,countMissing,reasonOk,validMonth,normRunId};

  const renderV2=async seg=>{
    const gen=++A.v2Gen;
    const rawCtx=await R.rpc('rc_awards_v2_context');
    if(gen!==A.v2Gen)return '';
    const scopes=(Array.isArray(rawCtx)?rawCtx:[]).filter(c=>c&&(c.role==='admin'||c.role==='staff'));
    A.v2Ctx=scopes;
    if(!validMonth(A.v2Month))A.v2Month=lastMonth();
    if(!scopes.length)return `${seg}${R.card(R.empty('لا توجد حلقات مفعّلة متاحة لك في نظام التكريم V2.'))}`;
    let cur=scopes.find(c=>c.id===A.v2Halaqa);
    if(!cur){cur=scopes[0];A.v2Halaqa=cur.id}
    const tracks=tracksForType(cur.type);
    if(!tracks.some(t=>t[0]===A.v2Track))A.v2Track=tracks[0][0];
    const reqMonth=A.v2Month,reqHalaqa=A.v2Halaqa,reqTrack=A.v2Track,isAdmin=cur.role==='admin',anyAdmin=scopes.some(c=>c.role==='admin');
    let snap=null,snapErr=null;
    try{snap=await R.rpc('rc_awards_v2_snapshot',{p_month:reqMonth+'-01',p_halaqa:reqHalaqa,p_track:reqTrack})}
    catch(err){snapErr=err}
    if(gen!==A.v2Gen||A.v2Month!==reqMonth||A.v2Halaqa!==reqHalaqa||A.v2Track!==reqTrack)return '';
    A.v2Snap=snap||null;
    const rows=Array.isArray(snap?.rows)?snap.rows:[];
    A.v2Rows=rows;
    const status=snap?.status||'unavailable';
    const prelim=isPreliminaryMonth(reqMonth);
    const missingCount=countMissing(rows);
    const needsRecompute=!!snap?.needs_recompute;
    const runId=snap?.run_id!=null?snap.run_id:null;
    const filters=R.card(`<div class="dn-two">
        <label class="dn-field"><span>الشهر</span><input id="awV2Month" type="month" value="${e(reqMonth)}" onchange="RC50.awV2SetMonth(this.value)"></label>
        <label class="dn-field"><span>الحلقة</span><select id="awV2Halaqa" onchange="RC50.awV2SetHalaqa(this.value)">${opts(scopes.map(s=>[s.id,s.name]),reqHalaqa)}</select></label>
      </div>
      <label class="dn-field"><span>المسار</span><select id="awV2Track" onchange="RC50.awV2SetTrack(this.value)">${opts(tracks,reqTrack)}</select></label>`);
    if(snapErr)return `${seg}${filters}${R.card(`<div class="dn-alert" role="alert">${e(awErr(snapErr))}</div><div class="dn-actions">${R.btn('إعادة المحاولة','render()','tonal')}</div>`)}`;
    const badges=`<div class="dn-chips">
        <span class="dn-badge ${status==='approved'?'on':''}">${e(STATUS_LABELS[status]||status)}</span>
        ${needsRecompute?'<span class="dn-badge" role="status">يحتاج إعادة حساب</span>':''}
        ${runId!=null?`<span class="dn-badge">رقم التشغيل: #${e(runId)}</span>`:''}
        ${snap?.policy_version!=null?`<span class="dn-badge">السياسة: v${e(snap.policy_version)}</span>`:''}
        ${missingCount>0?`<span class="dn-badge" role="status">بيانات ناقصة: ${R.num(missingCount)}</span>`:''}
      </div>`;
    const alerts=[
      prelim?'<div class="dn-alert" role="note">هذا الشهر أولي (حالي أو مستقبلي). يمكنك الحساب والمراجعة لكن لا يمكن الاعتماد النهائي إلا بعد إغلاق الشهر.</div>':'',
      needsRecompute?'<div class="dn-alert" role="alert">تغيّرت بيانات الأرشيف أو فئات الطلاب منذ آخر حساب. أعد الحساب قبل الاعتماد.</div>':'',
      missingCount>0&&status==='draft'&&!prelim?`<div class="dn-alert" role="alert">يوجد ${R.num(missingCount)} طالب/طلاب ببيانات ناقصة في هذا الشهر المغلق. الاعتماد ممكن استثنائيًا مع ذكر السبب في سجل المراجعة.</div>`:''
    ].filter(Boolean).join('');
    const approveDisabled=prelim||needsRecompute||!rows.length;
    const approveLabel=missingCount>0?'اعتماد استثنائي بسبب':'اعتماد النطاق';
    const computeLabel=status==='approved'?'إعادة فتح وإعادة حساب':(status==='draft'?'إعادة حساب':'حساب النطاق');
    const actionBtns=[
      isAdmin?R.btn(computeLabel,'RC50.awV2Compute()',status==='approved'?'tonal':''):'',
      isAdmin&&status==='draft'?R.btn(approveLabel,'RC50.awV2Approve()','',approveDisabled):'',
      anyAdmin?R.btn('اعتماد الشهر كاملاً','RC50.awV2MonthPreview()','tonal'):''
    ].filter(Boolean).join('');
    const meta=snap?.computed_at?`<small class="dn-muted">آخر حساب: <bdi dir="ltr">${e(String(snap.computed_at).slice(0,16).replace('T',' '))}</bdi></small>`:'';
    const header=R.card(`<div class="dn-sec"><div><small class="dn-gold">${e(R.monthLabel(reqMonth))} · ${e(cur.name)}</small><h3>${e(trackLabel(reqTrack))}</h3></div></div>${badges}${meta}${alerts}<div class="dn-actions">${actionBtns}</div>`);
    const rowsHtml=rows.length?rows.map((r,i)=>{
      const g=r.grade||{},st=g.state||'',m=r.metrics||{},isEx=st==='excluded';
      const scoreTxt=typeof g.score==='number'?R.score(g.score):'<bdi dir="ltr">—</bdi>';
      const mParts=Object.entries(m).filter(([k,v])=>v!=null&&typeof v!=='object'&&METRIC_LABELS[k]).map(([k,v])=>{
        const val=k==='absences'?R.num(v):k==='change_points'?R.num(v):R.pct(v,false);
        return `${METRIC_LABELS[k]} ${val}`;
      });
      const missTxt=Array.isArray(g.missing)&&g.missing.length?`<small class="dn-gold">بيانات ناقصة: ${e(labelList(g.missing))}</small>`:'';
      const unmetTxt=Array.isArray(g.unmet)&&g.unmet.length?`<small class="dn-muted">شروط غير مستوفاة: ${e(labelList(g.unmet))}</small>`:'';
      const exTxt=isEx&&g.exclusion_reason?`<small class="dn-muted">سبب الاستبعاد: ${e(g.exclusion_reason)}</small>`:'';
      const catNote=r.category_stale?` · الفئة الحالية: ${e(r.current_category_name||'بدون فئة')}`:'';
      const rowBtns=[
        isAdmin&&status==='draft'?(isEx?R.btn('استعادة',`RC50.awV2RowAction(${i},'restore')`,'tonal'):R.btn('استبعاد',`RC50.awV2RowAction(${i},'exclude')`,'text danger')):'',
        runId!=null?R.btn('اقتراح',`RC50.awV2RowAction(${i},'suggest')`,'text'):''
      ].filter(Boolean).join('');
      const badgeCls=r.winner?'on':'';
      return `<div class="dn-win">
        <div class="dn-row between">
          <div class="dn-row"><span class="dn-av ${r.rank&&r.rank<=3?'m'+r.rank:''}">${r.rank?R.medal(r.rank):'—'}</span><div><b>${e(r.name)}</b><small>${e(r.category_name||'بدون فئة')}${catNote} · ${scoreTxt}</small></div></div>
          <span class="dn-badge ${badgeCls}">${e(r.winner?'فائز':(STATE_LABELS[st]||st||'—'))}</span>
        </div>
        ${mParts.length?`<small class="dn-muted">${e(mParts.join(' · '))}</small>`:''}
        ${missTxt}${unmetTxt}${exTxt}
        ${rowBtns?`<div class="dn-actions">${rowBtns}</div>`:''}
      </div>`;
    }).join(''):R.empty(status==='unavailable'?'لم يُحسب هذا النطاق بعد. اضغط «حساب النطاق» لإنشاء مسودة.':'لا توجد نتائج مسجّلة في هذا التشغيل.');
    return `${seg}${filters}${header}${R.card(`<h3>نتائج النطاق (${R.num(rows.length)})</h3>${rowsHtml}`)}`;
  };

  R.awMode=m=>{A.mode=m==='rc46'?'rc46':'v2';A.v2Gen++;render()};
  R.awV2SetMonth=m=>{if(!validMonth(m))return;A.v2Month=m;A.v2Snap=null;A.v2Gen++;render()};
  R.awV2SetHalaqa=id=>{
    A.v2Halaqa=id;
    const c=A.v2Ctx.find(x=>x.id===id);
    const ts=tracksForType(c?.type);
    if(!ts.some(t=>t[0]===A.v2Track))A.v2Track=ts[0][0];
    A.v2Snap=null;A.v2Gen++;render();
  };
  R.awV2SetTrack=t=>{A.v2Track=t;A.v2Snap=null;A.v2Gen++;render()};

  R.awV2Compute=async()=>{
    if(A.v2Busy||!A.v2Halaqa||!A.v2Track)return;
    const snap=A.v2Snap,expected=normRunId(snap?.run_id),curStatus=snap?.status||'unavailable';
    if(curStatus==='approved'){
      openReasonModal({
        id:'awV2Reopen',
        title:'إعادة فتح وإعادة حساب النطاق',
        intro:`النطاق معتمد حاليًا (رقم التشغيل #${expected}). إعادة الحساب ستفتح مسودة جديدة وتوثّق السبب في سجل المراجعة.`,
        okLabel:'إعادة فتح وحساب',
        danger:true,
        placeholder:'مثال: تصحيح رصد حضور جلسة بتاريخ …',
        onOk:async reason=>{
          await R.rpc('rc_awards_v2_compute',{...scopeParams(),p_expected:expected,p_reopen_reason:reason});
          R.toast('أُعيد فتح النطاق وحُسبت مسودة جديدة');
          render();
        }
      });
      return;
    }
    A.v2Busy=true;
    try{
      await R.rpc('rc_awards_v2_compute',{...scopeParams(),p_expected:expected,p_reopen_reason:null});
      R.toast('تم حساب النطاق بنجاح');
      render();
    }catch(err){R.toast(awErr(err))}
    finally{A.v2Busy=false}
  };

  R.awV2Approve=()=>{
    const snap=A.v2Snap;
    if(!snap||snap.status!=='draft'||snap.run_id==null)return R.toast('احسب مسودة أولًا قبل الاعتماد.');
    if(isPreliminaryMonth(A.v2Month))return R.toast('الشهر الحالي أو القادم أولي ولا يمكن اعتماده بعد.');
    if(snap.needs_recompute)return R.toast('تغيّرت البيانات أو الفئات؛ أعد الحساب قبل الاعتماد.');
    const missing=countMissing(A.v2Rows),expected=normRunId(snap.run_id);
    const halName=(A.v2Ctx.find(c=>c.id===A.v2Halaqa)||{}).name||'';
    const warn=missing>0?`<div class="dn-alert" role="alert">تحذير: يوجد ${R.num(missing)} طالب/طلاب ببيانات ناقصة. يُسمح بالاعتماد الاستثنائي لهذا الشهر المغلق بشرط تدوين السبب (٣–١٠٠٠ حرف) لتوثيقه في سجل المراجعة.</div>`:'';
    openReasonModal({
      id:'awV2Approve',
      title:missing>0?'اعتماد استثنائي بسبب':'اعتماد النطاق',
      intro:`${R.monthLabel(A.v2Month)} · ${halName} · ${trackLabel(A.v2Track)} · تشغيل #${expected}`,
      warnHtml:warn,
      okLabel:missing>0?'اعتماد استثنائي':'اعتماد النطاق',
      danger:missing>0,
      placeholder:missing>0?'مثال: اعتماد استثنائي لعدم اكتمال رصد الاختبار الشهري في …':'مثال: مراجعة كاملة ومطابقة السجلات المعتمدة',
      onOk:async reason=>{
        await R.rpc('rc_awards_v2_review',{...scopeParams(),p_expected:expected,p_action:'approve',p_student:null,p_reason:reason});
        R.toast(missing>0?'تم الاعتماد الاستثنائي وتوثيق السبب':'تم اعتماد النطاق بنجاح');
        render();
      }
    });
  };

  R.awV2RowAction=(i,action)=>{
    const row=A.v2Rows[i],snap=A.v2Snap;
    if(!row||!snap||snap.run_id==null)return;
    const expected=normRunId(snap.run_id);
    const labels={exclude:['استبعاد الطالب','استبعاد',true,'اكتب سبب الاستبعاد…','تم استبعاد الطالب وإعادة الحساب'],
      restore:['استعادة الطالب','استعادة',false,'اكتب سبب الاستعادة…','تمت استعادة الطالب وإعادة الحساب'],
      suggest:['تقديم اقتراح مراجعة','إرسال الاقتراح',false,'اكتب اقتراحك أو ملاحظتك على هذا الطالب…','تم إرسال الاقتراح للمراجعة']};
    const cfg=labels[action];if(!cfg)return;
    openReasonModal({
      id:'awV2RowAct',
      title:`${cfg[0]}: ${row.name}`,
      intro:`${R.monthLabel(A.v2Month)} · ${trackLabel(A.v2Track)} · تشغيل #${expected}`,
      okLabel:cfg[1],
      danger:cfg[2],
      placeholder:cfg[3],
      onOk:async reason=>{
        await R.rpc('rc_awards_v2_review',{...scopeParams(),p_expected:expected,p_action:action,p_student:row.student_id,p_reason:reason});
        R.toast(cfg[4]);
        render();
      }
    });
  };

  R.awV2MonthPreview=async()=>{
    if(!validMonth(A.v2Month))return;
    const reqMonth=A.v2Month,gen=A.v2Gen;
    let preview;
    try{preview=await R.rpc('rc_awards_v2_month_review',{p_month:reqMonth+'-01',p_expected:null,p_reason:null})}
    catch(err){return R.toast(awErr(err))}
    if(gen!==A.v2Gen||A.v2Month!==reqMonth)return;
    const scopes=Array.isArray(preview?.scopes)?preview.scopes:[];
    if(!scopes.length)return R.toast('لا توجد نطاقات مسودة جاهزة للاعتماد في هذا الشهر.');
    const ids=scopes.map(s=>normRunId(s.id));
    const totalMissing=scopes.reduce((sum,s)=>sum+(Number(s.missing)||0),0);
    const listHtml=scopes.map(s=>`<div class="dn-win"><div class="dn-row between"><div><b>${e(s.halaqa_name||'حلقة')}</b><small>${e(trackLabel(s.track))} · تشغيل #${e(s.id)}</small></div>${Number(s.missing)>0?`<span class="dn-badge">ناقص: ${R.num(s.missing)}</span>`:'<span class="dn-badge on">مكتمل</span>'}</div></div>`).join('');
    const warn=isPreliminaryMonth(reqMonth)
      ?'<div class="dn-alert" role="alert">هذا الشهر أولي (حالي أو قادم)؛ سيرفض الخادم الاعتماد النهائي حتى ينتهي الشهر.</div>'
      :(totalMissing>0?`<div class="dn-alert" role="alert">تحذير: يوجد إجمالي ${R.num(totalMissing)} سجل ببيانات ناقصة عبر النطاقات التالية. يُوثَّق سبب الاعتماد الاستثنائي لكل نطاق.</div>`:'');
    openReasonModal({
      id:'awV2MonthOk',
      title:`اعتماد شهر ${R.monthLabel(reqMonth)} كاملاً (${R.num(scopes.length)} نطاقات)`,
      intro:'راجع جميع النطاقات المسودة أدناه قبل التأكيد. أي تغيير متزامن سيُبطل العملية لحماية البيانات.',
      warnHtml:`${warn}${listHtml}`,
      okLabel:totalMissing>0?'اعتماد استثنائي للجميع':'اعتماد جميع النطاقات',
      danger:totalMissing>0,
      placeholder:'اكتب سبب اعتماد الشهر (٣ إلى ١٠٠٠ حرف)…',
      onOk:async reason=>{
        const res=await R.rpc('rc_awards_v2_month_review',{p_month:reqMonth+'-01',p_expected:ids,p_reason:reason});
        R.toast(`تم اعتماد ${R.num(res?.approved!=null?res.approved:ids.length)} نطاقات بنجاح`);
        render();
      }
    });
  };

  const renderRc46=async seg=>{
    const months=await R.rpc('rc46_award_months');
    const info=R.card(`<h3>التكريم السابق (RC46) · الدرجة من ١٠٠</h3><p class="dn-muted">حفظ ٤٠ · سرد ٣٠ · حضور ١٠ · سلوك ١٠ · جودة التسميع ١٠. الشروط: حفظ أكثر من ٩٠٪ وسرد ١٠٠٪ وغياب بلا عذر لا يزيد على جلستين. عند التساوي: الصفحات ثم الجودة ثم السلوك ثم الحضور.</p>`);
    if(!months.length)return `${seg}${info}${R.card(R.empty('لم يُحسب أي شهر بعد في الأرشيف السابق (RC46).')+`<div class="dn-actions">${R.btn('حساب الشهر الماضي','RC50.awCompute(\''+lastMonth()+'\')')}</div>`)}`;
    const keys=months.map(m=>String(m.month).slice(0,7));
    if(!A.month||!keys.includes(A.month))A.month=keys[0];
    const status=(months.find(m=>String(m.month).slice(0,7)===A.month)||{}).status;
    const data=(await R.rpc('rc46_admin_awards',{p_month:A.month+'-01',p_scope:A.scope}))||{};
    R.cache.awW=[];
    const draft=status==='draft',groups=data.groups||[];
    const groupHtml=groups.map(g=>{
      const title=[A.scope==='halaqa'?g.halaqa_name:null,g.category_name].filter(Boolean).join(' · '),ws=g.winners||[];
      const winners=ws.map(w=>{const i=R.cache.awW.push(w)-1;return `<div class="dn-win"><div class="dn-row"><span class="dn-av m${w.rank}">${R.medal(w.rank)}</span><div><b>${e(w.name)}</b><small>${R.score(w.score)} · ${R.num(w.pages)} صفحة</small></div></div>
        <small class="dn-muted">حفظ ${R.pct(w.hifz_pct,false)} · سرد ${R.pct(w.sard_pct)} · حضور ${R.pct(w.attendance_pct)} · سلوك ${R.pct(w.behavior)} · جودة ${R.pct(w.quality)}</small>
        <label class="dn-check"><input type="checkbox" ${w.contact_allowed?'checked':''} onchange="RC50.awContact(${i},this.checked)"><span>إظهار رقم ولي الأمر للمانح</span></label>
        <div class="dn-actions">${draft?R.btn('استبعاد',`RC50.awExclude(${i})`,'text'):''}${status==='approved'&&w.rank===1?R.btn('إصدار شهادة','RC50.awCert()','tonal'):''}</div></div>`}).join('');
      const miss=!ws.length&&g.best_miss?`<div class="dn-alert">لا شهادة لهذه المجموعة: لم يستوفِ أي طالب الشروط. أقرب طالب: ${e(g.best_miss.name)} (${R.num(g.best_miss.score)}) — ${e(g.best_miss.reason||'')}</div>`:(!ws.length?'<div class="dn-alert">لا شهادة لهذه المجموعة: لم يستوفِ أي طالب الشروط.</div>':'');
      return R.card(`<div class="dn-sec"><h3>${e(title)}</h3><small class="dn-muted">${g.students} طالبًا</small></div>${miss}${winners}`)}).join('');
    return `${seg}${info}<div class="dn-pills-row">${R.pills(keys.map(k=>{const m=months.find(x=>String(x.month).slice(0,7)===k);return [k,R.monthLabel(k)+' · '+(m.status==='approved'?'معتمد':'مسودة')]}),A.month,'RC50.awMonth')}</div>${R.seg([['halaqa','كل حلقة على حدة'],['category','الفئة عبر كل الحلقات']],A.scope,'RC50.awScope')}
      <div class="dn-actions">${draft?R.btn('إعادة الحساب','RC50.awCompute(\''+A.month+'\')','tonal')+R.btn('اعتماد الشهر','RC50.awApprove()'):'<span class="dn-badge on">معتمد · ظاهر للمانح</span>'}</div>${groupHtml||R.card(R.empty('لا توجد نتائج لهذا الشهر.'))}`;
  };

  R.page('awards',{title:'التكريم الشهري',roles:ADM,render:async()=>{
    const seg=R.seg([['v2','التكريم الشهري V2'],['rc46','التكريم السابق (RC46)']],A.mode,'RC50.awMode');
    return A.mode==='rc46'?renderRc46(seg):renderV2(seg);
  }});
  R.awMonth=m=>{A.month=m;render()};
  R.awScope=s=>{A.scope=s;render()};
  R.awCompute=async m=>{try{await R.rpc('rc46_compute_awards',{p_month:m+'-01'});A.month=m;R.toast('تم حساب شهر '+R.monthLabel(m));render()}catch(err){R.toast(err.message)}};
  R.awApprove=()=>NX.confirm('اعتماد تكريم '+R.monthLabel(A.month),'بعد الاعتماد يرى المانح الأسماء الكاملة وأفضل ٣ في كل فئة، ويصله إشعار. لا يمكن التراجع من التطبيق.','اعتماد',async()=>{try{const ok=await R.rpc('rc46_approve_awards',{p_month:A.month+'-01'});R.toast(ok?'تم اعتماد الشهر':'الشهر معتمد مسبقًا');render()}catch(err){R.toast(err.message)}});
  R.awContact=async(i,on)=>{const w=R.cache.awW[i];try{await R.rpc('rc46_set_donor_contact',{p_student:w.student_id,p_allowed:!!on})}catch(err){R.toast(err.message)}};
  R.awExclude=i=>{const w=R.cache.awW[i];R.cache.awX=w;R.sheet('dnExclude','استبعاد '+w.name,`<label class="dn-field"><span>سبب الاستبعاد (٣ أحرف فأكثر)</span><input id="dnXReason" type="text"></label>`,R.btn('استبعاد','RC50.awExcludeDo()'))};
  R.awExcludeDo=async()=>{const r=document.getElementById('dnXReason').value.trim();if(r.length<3)return R.toast('اكتب السبب');try{await R.rpc('rc46_exclude_award',{p_month:A.month+'-01',p_student:R.cache.awX.student_id,p_reason:r});R.closeSheet('dnExclude');R.toast('تم الاستبعاد وإعادة الترتيب');render()}catch(err){R.toast(err.message)}};
  R.awCert=()=>{R.toast('افتح صفحة الشهادات واختر نوع «ترتيب» والشهر والفئة');go('certificates')};


  // ================= support & donors =================
  const S=R.sp={tab:'cards'};
  const defaultPeriods=r=>r==='weekly'?'الأسبوع الأول\nالأسبوع الثاني\nالأسبوع الثالث\nالأسبوع الرابع':r==='monthly'?[0,1,2].map(k=>{const d=new Date();d.setMonth(d.getMonth()+k);return R.monthLabel(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`)}).join('\n'):'';
  R.page('support',{title:'الدعم والمانحون',roles:ADM,render:async()=>{
    const seg=R.seg([['cards','البطاقات'],['donors','المانحون'],['news','أخبار'],['rewards','المكافآت']],S.tab,'RC50.spTab');
    if(S.tab==='rewards')return seg+await R.rwAdminHtml();
    if(S.tab==='donors'){
      const donors=await R.rpc('rc48_donors');R.cache.donors=donors;const hs=state.halaqas||[];
      const grad=['#0B6E4F,#1FA37A','#1451A3,#3F8EE0','#5B3FA3,#8E6BE0','#0B6B7A,#2BB3C0','#9C2F6B,#D1569A','#B5471C,#E88A4B','#9A6B00,#D9A94B'];
      return `${seg}<p class="dn-muted">حدّد الحلقات التي يراها كل مانح. من لم تُحدَّد له حلقة يرى كل الحلقات.</p>${donors.map((d,i)=>{const names=hs.filter(h=>(d.halaqa_ids||[]).includes(h.id)).map(h=>h.name).join('، ');
        const nm=String(d.name||'مانح'),g=grad[(nm.charCodeAt(0)+i)%grad.length];
        return `<button type="button" class="d86-donor" onclick="RC50.spAssign(${i})"><span class="d86-badge" style="background:linear-gradient(135deg,${g})">${e(nm.trim().charAt(0).toUpperCase())}</span><span class="d86-dt"><b>${e(nm)}</b><small>${e(d.email||d.phone||'')}</small><em>${(d.halaqa_ids||[]).length?e(names):'كل الحلقات'}</em></span><span class="d86-tune" aria-label="تحديد الحلقات"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z"/></svg></span></button>`}).join('')||R.card(R.empty('لا يوجد مانحون معتمدون بعد.'))}`;
    }
    if(S.tab==='news'){
      const [news,sug]=await Promise.all([R.rpc('rc49_news_list'),R.rpc('rc49_suggestions')]);R.cache.news=news;
      return `${seg}${R.card(`<h3>خبر جديد للمانحين</h3><label class="dn-field"><span>العنوان</span><input id="dnNTitle" type="text"></label><label class="dn-field"><span>النص</span><textarea id="dnNBody" rows="3"></textarea></label><div class="dn-actions">${R.btn('نشر','RC50.spNewsPublish()')}</div>`)}
        ${news.map((n,i)=>R.card(`<div class="dn-row between"><div><b>${e(n.title)}</b>${n.body?`<small>${e(n.body)}</small>`:''}</div>${R.btn(n.active?'إخفاء':'إظهار',`RC50.spNewsToggle(${i})`,'text')}</div>`,'slim')).join('')}
        <h3 class="dn-h">اقتراحات المانحين</h3>${sug.map(s=>R.card(`<small class="dn-gold">${e(s.donor_name)}</small><p>${e(s.body)}</p>`,'slim')).join('')||R.card(R.empty('لا توجد اقتراحات بعد.'))}`;
    }
    const [cards,defs]=await Promise.all([R.rpc('rc49_support_cards'),R.rpc('rc49_support_defaults').catch(()=>null)]);
    R.cache.spCards=cards;R.cache.spDefs=defs;R.cache.spP=[];
    const list=cards.map((c,ci)=>{const per=c.periods||[],pl=c.pledges||[];
      const pledges=pl.map(p=>{const pi=R.cache.spP.push({p,c})-1;
        return `<div class="dn-win"><b>${e(p.donor_name)}${p.anonymous?' (يظهر مجهولًا)':''}</b><small>${e(p.period)} · ${e(PSTATUS[p.status]||p.status)}</small>
          ${p.transfer_submitted_at?`<small class="dn-ok">إثبات التحويل: ${e(p.transfer_ref||'صورة مرفقة')}</small>`:p.status==='pledged'?'<small class="dn-muted">لم يرسل المانح إثبات التحويل بعد</small>':''}${p.proof_text?`<small>الإثبات: ${e(p.proof_text)}</small>`:''}
          <div class="dn-actions">${p.status==='pledged'?R.btn('تأكيد الاستلام',`RC50.spConfirm(${pi})`,'tonal'):''}${p.status==='pledged'||p.status==='received'?R.btn('إثبات التسليم',`RC50.spDeliver(${pi})`,'tonal'):''}${R.btn('المحادثة',`RC50.thread('pledge','${p.id}','${e(String(p.donor_name||'').replace(/'/g,''))} · ${e(String(p.period||'').replace(/'/g,''))}')`,'text')}${p.has_transfer_image?R.btn('صورة الحوالة',`RC50.spProof(${pi},'transfer')`,'text'):''}${p.has_image?R.btn('صورة التسليم',`RC50.spProof(${pi},'delivery')`,'text'):''}${p.status==='pledged'||p.status==='received'?R.btn('إلغاء',`RC50.spCancel(${pi})`,'text'):''}</div></div>`}).join('');
      return R.card(`<div class="dn-sec"><div><small class="dn-gold">${e(kind(c.kind)+' · '+rec(c.recurrence))}</small><h3>${e(c.title)}</h3></div><span class="dn-badge ${c.status==='open'?'on':''}">${c.status==='open'?'مفتوحة':'مغلقة'}</span></div>
        ${c.description?`<p>${e(c.description)}</p>`:''}<small class="dn-muted">${e([R.amount(c.amount,c.currency),c.amount_text,c.beneficiaries!=null?c.beneficiaries+' طالبًا مستفيدًا':'',c.halaqa_name].filter(Boolean).join(' · '))}</small>
        <div class="dn-chips">${per.map(p=>`<span class="dn-chip ${p.taken>=c.slots?'full':''}">${e(p.period)} · ${p.taken}/${c.slots}</span>`).join('')}</div>${pledges}
        <div class="dn-actions">${R.btn('تعديل',`RC50.spEdit(${ci})`,'tonal')}${R.btn(c.status==='open'?'إغلاق':'إعادة فتح',`RC50.spToggle(${ci})`,'text')}</div>`)}).join('');
    return `${seg}<div class="dn-actions">${R.btn('بطاقة دعم جديدة','RC50.spEdit(-1)')}${R.btn('حساب الدعم الافتراضي','RC50.spDefaults()','tonal')}</div>${list||R.card(R.empty('لا توجد بطاقات دعم بعد. أنشئ بطاقة (ضيافة، دعم المحفّظين...) ليتكفّل بها المانحون.'))}`;
  }});
  R.spTab=t=>{S.tab=t;render()};
  const payFields=(p,pre)=>`<label class="dn-field"><span>طريقة الدفع</span><select id="${pre}Method"><option value="bank" ${p.method==='bank'?'selected':''}>تحويل بنكي</option><option value="wallet" ${p.method==='wallet'?'selected':''}>محفظة إلكترونية</option></select></label>
    <label class="dn-field"><span>اسم البنك أو المحفظة</span><input id="${pre}Provider" value="${e(p.provider||'')}"></label><label class="dn-field"><span>رقم الحساب أو المحفظة</span><input id="${pre}Account" value="${e(p.account||'')}"></label>
    <label class="dn-field"><span>اسم صاحب الحساب</span><input id="${pre}Holder" value="${e(p.holder||'')}"></label><label class="dn-field"><span>ملاحظة للمانح</span><textarea id="${pre}Note" rows="2">${e(p.note||'')}</textarea></label>`;
  const readPay=pre=>({pay_method:document.getElementById(pre+'Method').value,pay_provider:document.getElementById(pre+'Provider').value,pay_account:document.getElementById(pre+'Account').value,pay_holder:document.getElementById(pre+'Holder').value,pay_note:document.getElementById(pre+'Note').value});
  R.spDefaults=()=>{const d=R.cache.spDefs||{};R.sheet('dnDefs','حساب الدعم الافتراضي',`<p class="dn-muted">يظهر للمانح في كل بطاقة لا تحدّد حسابًا خاصًا بها.</p><label class="dn-field"><span>العملة</span><select id="dnDCur">${opts(CURS,d.currency||'ILS')}</select></label>${payFields({method:d.pay_method,provider:d.pay_provider,account:d.pay_account,holder:d.pay_holder,note:d.pay_note},'dnD')}`,R.btn('حفظ','RC50.spDefaultsSave()'))};
  R.spDefaultsSave=async()=>{try{await R.rpc('rc49_support_set_defaults',{p:Object.assign({currency:document.getElementById('dnDCur').value},readPay('dnD'))});R.closeSheet('dnDefs');R.toast('حُفظ حساب الدعم الافتراضي');render()}catch(err){R.toast(err.message)}};
  R.spEdit=ci=>{
    const c=ci>=0?R.cache.spCards[ci]:null;R.cache.spEdit=c;const useDef=c?c.uses_default_payment!==false:true;
    const per=c?(c.periods||[]).map(p=>p.period).join('\n'):'';
    const hs=state.halaqas||[];
    R.sheet('dnCard',c?'تعديل البطاقة':'بطاقة دعم جديدة',`<label class="dn-field"><span>النوع</span><select id="dnCKind">${opts(KINDS,c?.kind||'hospitality')}</select></label>
      <label class="dn-field"><span>العنوان</span><input id="dnCTitle" value="${e(c?.title||'')}"></label><label class="dn-field"><span>الوصف (اختياري)</span><textarea id="dnCDesc" rows="2">${e(c?.description||'')}</textarea></label>
      <label class="dn-field"><span>وصف العطاء (مثال: بسكويت وعصير)</span><input id="dnCAmtText" value="${e(c?.amount_text||'')}"></label>
      <div class="dn-two"><label class="dn-field"><span>المبلغ لكل فترة</span><input id="dnCAmt" inputmode="decimal" value="${e(c?.amount==null?'':c.amount)}"></label><label class="dn-field"><span>العملة</span><select id="dnCCur">${opts(CURS,c?.currency||'ILS')}</select></label></div>
      <label class="dn-field"><span>التكرار</span><select id="dnCRec" onchange="RC50.spRecChange(this.value)">${opts(RECS,c?.recurrence||'once')}</select></label>
      <label class="dn-field" id="dnCPerWrap" ${(c?.recurrence||'once')==='once'?'hidden':''}><span>الفترات (كل فترة في سطر)</span><textarea id="dnCPer" rows="4">${e(per)}</textarea></label>
      <div class="dn-two"><label class="dn-field"><span>كفلاء لكل فترة</span><input id="dnCSlots" type="number" min="1" max="50" value="${e(c?.slots||1)}"></label><label class="dn-field"><span>عدد المستفيدين</span><input id="dnCBen" type="number" min="0" value="${e(c?.beneficiaries==null?'':c.beneficiaries)}"></label></div>
      <label class="dn-field"><span>الحلقة</span><select id="dnCHal"><option value="">كل الحلقات</option>${hs.map(h=>`<option value="${e(h.id)}" ${c?.halaqa_id===h.id?'selected':''}>${e(h.name)}</option>`).join('')}</select></label>
      <label class="dn-check"><input type="checkbox" id="dnCUseDef" ${useDef?'checked':''} onchange="document.getElementById('dnCPay').hidden=this.checked"><span>استخدام الحساب الافتراضي</span></label>
      <div id="dnCPay" ${useDef?'hidden':''}>${payFields(c&&!useDef?(c.pay||{}):{},'dnC')}</div>`,R.btn('حفظ','RC50.spSave()'));
  };
  R.spRecChange=v=>{const w=document.getElementById('dnCPerWrap'),t=document.getElementById('dnCPer');w.hidden=v==='once';if(v!=='once'&&!t.value.trim())t.value=defaultPeriods(v)};
  R.spSave=async()=>{
    const g=id=>document.getElementById(id).value,c=R.cache.spEdit,recur=g('dnCRec');
    const title=g('dnCTitle').trim();if(title.length<2)return R.toast('اكتب عنوان البطاقة');
    const p={kind:g('dnCKind'),title,description:g('dnCDesc').trim(),amount_text:g('dnCAmtText').trim(),amount:g('dnCAmt').trim(),currency:g('dnCCur'),recurrence:recur,
      periods:recur==='once'?[]:g('dnCPer').split('\n').map(x=>x.trim()).filter(Boolean),slots:Math.max(1,Math.min(50,parseInt(g('dnCSlots'),10)||1)),beneficiaries:g('dnCBen'),halaqa_id:g('dnCHal'),status:c?.status||'open'};
    if(c)p.id=c.id;if(!document.getElementById('dnCUseDef').checked)Object.assign(p,readPay('dnC'));
    try{await R.rpc('rc49_support_save_card',{p});R.closeSheet('dnCard');R.toast('تم حفظ البطاقة');render()}catch(err){R.toast(err.message)}
  };
  R.spToggle=async ci=>{const c=R.cache.spCards[ci];const p={id:c.id,kind:c.kind,title:c.title,description:c.description||'',amount_text:c.amount_text||'',amount:c.amount==null?'':String(c.amount),currency:c.currency||'ILS',recurrence:c.recurrence,periods:(c.periods||[]).map(x=>x.period),slots:c.slots,beneficiaries:c.beneficiaries==null?'':c.beneficiaries,halaqa_id:c.halaqa_id||'',status:c.status==='open'?'closed':'open'};
    if(c.uses_default_payment===false&&c.pay)Object.assign(p,{pay_method:c.pay.method||'',pay_provider:c.pay.provider||'',pay_account:c.pay.account||'',pay_holder:c.pay.holder||'',pay_note:c.pay.note||''});
    try{await R.rpc('rc49_support_save_card',{p});R.toast(p.status==='open'?'أُعيد فتح البطاقة':'أُغلقت البطاقة');render()}catch(err){R.toast(err.message)}};
  R.spConfirm=async i=>{const {p}=R.cache.spP[i];try{await R.rpc('rc48_support_confirm',{p_pledge:p.id});R.toast('تم تأكيد الاستلام وأُرسل شكر للمانح');render()}catch(err){R.toast(err.message)}};
  R.spCancel=i=>{const {p}=R.cache.spP[i];NX.confirm('إلغاء الكفالة','إلغاء كفالة '+p.donor_name+'؟','إلغاء',async()=>{try{await R.rpc('rc48_support_cancel',{p_pledge:p.id});R.toast('أُلغيت الكفالة');render()}catch(err){R.toast(err.message)}},{danger:true})};
  R.spProof=async(i,kd)=>{const {p}=R.cache.spP[i];try{const img=await R.rpc('rc49_support_proof',{p_pledge:p.id,p_kind:kd});R.sheet('dnProof',kd==='transfer'?'صورة الحوالة':'صورة التسليم',img?`<img class="dn-proof" src="${e(img)}" alt="">`:'<p>تعذّر تحميل الصورة</p>')}catch(err){R.toast(err.message)}};
  R.spDeliver=i=>{const {p}=R.cache.spP[i];R.cache.spDel=p;R.cache.img=null;
    R.sheet('dnDeliver','إثبات التسليم',`<p class="dn-muted">${e(p.donor_name)} · ${e(p.period)}</p><label class="dn-field"><span>إفادة مكتوبة (مثال: سُلّمت الضيافة للطلاب)</span><textarea id="dnDText" rows="2"></textarea></label><label class="dn-field"><span>صورة (اختياري)</span><input type="file" accept="image/*" onchange="RC50.spPick(this)"></label><p id="dnImgOk" class="dn-ok"></p><label class="dn-field"><span>رسالة شكر للمانح (اختياري)</span><textarea id="dnDThanks" rows="2"></textarea></label>`,R.btn('تسجيل التسليم','RC50.spDeliverSend()'))};
  R.spPick=async inp=>{const f=inp.files&&inp.files[0];if(!f)return;try{R.cache.img=await R.compressImage(f);document.getElementById('dnImgOk').textContent='أُرفقت صورة'}catch(err){R.toast(err.message)}};
  R.spDeliverSend=async()=>{const t=document.getElementById('dnDText').value.trim(),img=R.cache.img;if(t.length<3&&!img)return R.toast('اكتب إفادة أو أرفق صورة');
    try{await R.rpc('rc49_support_deliver',{p_pledge:R.cache.spDel.id,p_text:t,p_image:img||null,p_thanks:document.getElementById('dnDThanks').value.trim()||null});R.closeSheet('dnDeliver');R.toast('سُجّل التسليم وأُشعر المانح');render()}catch(err){R.toast(err.message)}};
  R.spAssign=i=>{const d=R.cache.donors[i];R.cache.spDonor=d;const hs=state.halaqas||[];
    R.sheet('dnAssign','حلقات '+d.name,`<p class="dn-muted">إن لم تحدّد شيئًا يرى المانح كل الحلقات.</p>${hs.map(h=>`<label class="dn-check"><input type="checkbox" class="dn-hal" value="${e(h.id)}" ${(d.halaqa_ids||[]).includes(h.id)?'checked':''}><span>${e(h.name)}</span></label>`).join('')}`,R.btn('حفظ','RC50.spAssignSave()'))};
  R.spAssignSave=async()=>{const ids=[...document.querySelectorAll('#dnAssign .dn-hal:checked')].map(x=>x.value);try{await R.rpc('rc48_set_donor_halaqas',{p_donor:R.cache.spDonor.donor_id,p_halaqas:ids});R.closeSheet('dnAssign');R.toast('تم تحديد حلقات المانح');render()}catch(err){R.toast(err.message)}};
  R.spNewsPublish=async()=>{const t=document.getElementById('dnNTitle').value.trim(),b=document.getElementById('dnNBody').value.trim();if(t.length<2)return R.toast('اكتب العنوان');try{await R.rpc('rc49_news_save',{p:{title:t,body:b,active:true}});R.toast('نُشر الخبر وأُشعر المانحون');render()}catch(err){R.toast(err.message)}};
  R.spNewsToggle=async i=>{const n=R.cache.news[i];try{await R.rpc('rc49_news_save',{p:{id:n.id,title:n.title,body:n.body||'',active:!n.active}});R.toast(n.active?'أُخفي الخبر':'أُظهر الخبر');render()}catch(err){R.toast(err.message)}};
})();
