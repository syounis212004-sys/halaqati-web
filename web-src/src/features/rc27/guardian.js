/* Halaqati v2.63.22 — guardian: the child's other programs; background notification cleanup. */
(function(){
  const h=v=>typeof esc==='function'?esc(v):String(v);
  const KIND={tajweed:'التلاوة والتجويد',tilawah:'التلاوة والتجويد',training:'برنامج تأهيلي',course:'دورة',other:'برنامج'};
  async function programsFor(st){
    const m0=new Date().toISOString().slice(0,8)+'01',m1=new Date().toISOString().slice(0,10);
    const [hs,mem]=await Promise.all([db.from('halaqas').select('id,name,halaqa_type').limit(200),db.from('student_halaqa_memberships').select('halaqa_id,status').eq('student_id',st.id).limit(50)]);
    if(hs.error)throw hs.error;
    const byId=new Map((hs.data||[]).map(x=>[x.id,x])),ids=[...new Set([...(mem.data||[]).filter(x=>(x.status||'active')==='active').map(x=>x.halaqa_id),st.halaqa_id].filter(Boolean))].filter(id=>byId.has(id)&&byId.get(id).halaqa_type&&byId.get(id).halaqa_type!=='regular');
    if(!ids.length)return [];
    const f=q=>q.eq('student_id',st.id).gte('sessions.session_date',m0).lte('sessions.session_date',m1).neq('sessions.status','cancelled').limit(500);
    const [att,rec]=await Promise.all([f(db.from('attendance_records').select('status,sessions!inner(session_date,halaqa_id,status)')),f(db.from('recitation_entries').select('evaluation,safety_percentage,sessions!inner(session_date,halaqa_id,status)'))]);
    return ids.map(id=>{const a=(att.data||[]).filter(r=>r.sessions?.halaqa_id===id),r=(rec.data||[]).filter(x=>x.sessions?.halaqa_id===id),s=r.map(x=>x.safety_percentage).filter(v=>v!=null).map(Number);
      return {name:byId.get(id).name,type:byId.get(id).halaqa_type,sessions:a.length,present:a.filter(x=>x.status==='present'||x.status==='late').length,absent:a.filter(x=>x.status==='absent').length,recs:r.length,avg:s.length?Math.round(s.reduce((x,y)=>x+y,0)/s.length*10)/10:null}});
  }
  async function fill(){
    const box=document.getElementById('rc27GuardianPrograms');if(!box)return;
    try{
      let html='';
      for(const st of (state.students||[]).filter(s=>s.status!=='withdrawn')){
        const rows=await programsFor(st);
        if(rows.length)html+=`<div class="card"><b>البرامج الأخرى — ${h(st.full_name)}</b>${rows.map(p=>`<div class="rc27-prog-row"><div><b>${h(p.name)}</b> <span class="muted">${KIND[p.type]||'برنامج'}</span></div><div class="muted">هذا الشهر: ${p.sessions} جلسة · حضور ${p.present} · غياب ${p.absent}</div><div class="muted">${p.recs?`تسميعات ${p.recs}${p.avg!=null?` · متوسط الجودة ${p.avg}%`:''}`:'لا توجد تسميعات مسجلة هذا الشهر'}</div></div>`).join('')}</div>`;
      }
      if(box.isConnected)box.innerHTML=html;
    }catch(_e){}
  }
  // ---------- V2.1 Guardian Home Parity: photo update, tilawah v13 summary (homework_done), competition month switcher ----------
  const MONTHS_AR=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  const todayIso=()=>typeof today==='function'?today():new Date().toISOString().slice(0,10);
  const currentMonth=()=>todayIso().slice(0,7);
  const monthLabel=ym=>{const [y,m]=String(ym||currentMonth()).split('-').map(Number);return `${MONTHS_AR[(m||1)-1]||ym} ${y||''}`.trim()};
  const race=()=>typeof window.halaqatiCreateRaceGuard==='function'?window.halaqatiCreateRaceGuard():(()=>{let s=0;return {next(){const t=++s;return ()=>t===s},reset(){s++}}})();
  const mBounds=ym=>typeof window.halaqatiMonthBounds==='function'?window.halaqatiMonthBounds(ym):{month:ym,from:ym+'-01',to:ym+'-28'};
  const mShift=(ym,d)=>typeof window.halaqatiShiftMonth==='function'?window.halaqatiShiftMonth(ym,d):ym;
  const ovGuard=race(),boardGuard=race(),photoGuard=race();
  const G21={owner:'',sid:'',month:'',track:'hifz',scope:'halaqa',overview:null,overviewErr:'',overviewLoading:false,board:null,boardErr:'',boardLoading:false,photos:{},photoBusy:false};
  const activeKids=()=>typeof activeStudents==='function'?activeStudents():(state.students||[]).filter(s=>s.status!=='withdrawn');
  const myChild=sid=>state.profile?.role==='guardian'?activeKids().find(s=>String(s.id)===String(sid))||null:null;
  const ensureOwner21=()=>{
    const o=state.user?.id||'';
    if(G21.owner===o)return;
    G21.owner=o;G21.sid='';G21.month=currentMonth();G21.track='hifz';G21.scope='halaqa';
    G21.overview=null;G21.overviewErr='';G21.overviewLoading=false;
    G21.board=null;G21.boardErr='';G21.boardLoading=false;G21.photos={};
    ovGuard.reset();boardGuard.reset();photoGuard.reset();
  };
  const pickActiveChild=()=>{
    ensureOwner21();
    const kids=activeKids();
    if(!G21.sid||!kids.some(k=>String(k.id)===String(G21.sid)))G21.sid=kids[0]?.id||'';
    return kids.find(k=>String(k.id)===String(G21.sid))||null;
  };
  async function loadChildPhoto21(sid){
    if(!sid||!myChild(sid))return;
    const owner=G21.owner,isLatest=photoGuard.next();
    const local=state.photoUrls&&state.photoUrls[sid];
    if(typeof safeImgSrc==='function'?safeImgSrc(local):local){G21.photos[sid]=local;paintV21();return}
    try{const c=localStorage.getItem('rc85_child_photo_'+sid);if(c&&c!=='-'){G21.photos[sid]=c;paintV21();return}}catch(_e){}
    if(!navigator.onLine||state.networkVerified===false||typeof db==='undefined')return;
    try{
      const r=await db.rpc('guardian_child_photo',{p_student_id:sid});
      if(!isLatest()||owner!==(state.user?.id||'')||String(G21.sid)!==String(sid))return;
      if(!r.error&&typeof r.data==='string'&&/^data:image\/(png|jpe?g|webp);base64,/i.test(r.data)){
        G21.photos[sid]=r.data;
        try{localStorage.setItem('rc85_child_photo_'+sid,r.data)}catch(_e){}
        paintV21();
      }
    }catch(_e){}
  }
  async function loadOverview21(sid){
    const st=myChild(sid);if(!st||!st.halaqa_id)return;
    if(!navigator.onLine||state.networkVerified===false||typeof window.halaqatiLoadGuardianActivityOverview!=='function')return;
    const owner=G21.owner,isLatest=ovGuard.next();
    G21.overviewLoading=true;G21.overviewErr='';paintV21();
    const res=await window.halaqatiLoadGuardianActivityOverview(st.id,st.halaqa_id,todayIso());
    if(!isLatest()||owner!==(state.user?.id||'')||String(G21.sid)!==String(st.id))return;
    G21.overviewLoading=false;
    if(res.error){G21.overview=null;G21.overviewErr=res.error.message||'تعذر تحميل ملخص التلاوة'}
    else{G21.overview=res.data;G21.overviewErr=''}
    paintV21();
  }
  async function loadBoard21(sid,month){
    const st=myChild(sid);if(!st)return;
    if(!navigator.onLine||state.networkVerified===false||typeof db==='undefined')return;
    const owner=G21.owner,ym=month||G21.month||currentMonth(),bounds=mBounds(ym);
    const track=st.track_code==='tathbit'?'tathbit':G21.track,scope=G21.scope;
    const isLatest=boardGuard.next();
    G21.boardLoading=true;G21.boardErr='';paintV21();
    try{
      const r=await db.rpc('guardian_competition_board_range',{p_student_id:st.id,p_track:track,p_scope:scope,p_from:bounds.from,p_to:bounds.to});
      if(!isLatest()||owner!==(state.user?.id||'')||String(G21.sid)!==String(st.id)||G21.month!==ym)return;
      if(r.error)throw r.error;
      G21.board=Array.isArray(r.data)?r.data:[];
      G21.boardErr='';
    }catch(e){
      if(!isLatest()||owner!==(state.user?.id||'')||String(G21.sid)!==String(st.id)||G21.month!==ym)return;
      G21.board=[];
      G21.boardErr=e?.message||'تعذر تحميل المنافسة';
    }finally{
      if(isLatest()&&owner===(state.user?.id||'')&&String(G21.sid)===String(st.id)&&G21.month===ym){
        G21.boardLoading=false;
        paintV21();
      }
    }
  }
  async function uploadChildPhotoFallback(sid,inputEl){
    const st=myChild(sid),file=inputEl?.files?.[0];
    if(!st||!file||G21.photoBusy)return;
    if(window.HalaqatiP1UI?.pickPhoto)return window.HalaqatiP1UI.pickPhoto(sid,inputEl);
    if(!navigator.onLine||state.networkVerified===false){if(typeof toast==='function')toast('تعديل صورة الطالب يحتاج اتصالًا بالإنترنت');return}
    if(!window.RC86?.photo){if(typeof toast==='function')toast('أداة ضغط الصور غير متاحة حاليًا');return}
    G21.photoBusy=true;
    try{
      const dataUrl=await window.RC86.photo(file,{size:384,square:true,limit:110000});
      const m=/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
      if(!m)throw new Error('صيغة الصورة غير صالحة');
      const mime=m[1].toLowerCase(),ext=mime==='image/png'?'png':mime==='image/webp'?'webp':'jpg';
      const path=`${sid}/avatar_${Date.now()}.${ext}`;
      const bin=atob(m[2].replace(/\s+/g,'')),bytes=new Uint8Array(bin.length);
      for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
      const up=await db.storage.from('student-photos').upload(path,bytes,{contentType:mime,upsert:true});
      if(up.error)throw up.error;
      const rpc=await db.rpc('update_student_photo_self',{p_student_id:sid,p_photo_path:path});
      if(rpc.error)throw rpc.error;
      st.photo_path=path;
      state.photoUrls=state.photoUrls||{};state.photoUrls[sid]=dataUrl;
      G21.photos[sid]=dataUrl;
      try{localStorage.setItem('rc85_child_photo_'+sid,dataUrl)}catch(_e){}
      if(typeof toast==='function')toast('تم تحديث صورة الطالب بنجاح');
      paintV21();
    }catch(e){
      if(typeof toast==='function')toast(e?.message||'تعذر تحديث صورة الطالب');
    }finally{
      G21.photoBusy=false;
      if(inputEl)inputEl.value='';
    }
  }
  async function removeChildPhotoFallback(sid){
    const st=myChild(sid);
    if(!st||G21.photoBusy)return;
    if(window.HalaqatiP1UI?.removePhoto)return window.HalaqatiP1UI.removePhoto(sid);
    if(!navigator.onLine||state.networkVerified===false){if(typeof toast==='function')toast('تعديل صورة الطالب يحتاج اتصالًا بالإنترنت');return}
    G21.photoBusy=true;
    try{
      const rpc=await db.rpc('update_student_photo_self',{p_student_id:sid,p_photo_path:null});
      if(rpc.error)throw rpc.error;
      st.photo_path=null;
      if(state.photoUrls)delete state.photoUrls[sid];
      delete G21.photos[sid];
      try{localStorage.removeItem('rc85_child_photo_'+sid)}catch(_e){}
      if(typeof toast==='function')toast('تمت إزالة صورة الطالب');
      paintV21();
    }catch(e){
      if(typeof toast==='function')toast(e?.message||'تعذر إزالة صورة الطالب');
    }finally{G21.photoBusy=false}
  }
  function paintV21(){
    const box=document.getElementById('rc27GuardianV21');if(!box||!box.isConnected)return;
    const st=pickActiveChild();
    if(!st){box.innerHTML='';return}
    const sid=String(st.id),ym=G21.month||currentMonth(),curM=currentMonth(),isTath=st.track_code==='tathbit';
    const photoSrc=(state.photoUrls&&state.photoUrls[sid])||G21.photos[sid]||'';
    const safeSrc=typeof safeImgSrc==='function'?safeImgSrc(photoSrc):(/^data:image\/(png|jpe?g|webp);base64,/i.test(photoSrc)?photoSrc:'');
    const ini=h(String(st.full_name||'؟').trim().charAt(0)||'؟');
    const photoCard=`<div class="card" id="rc27GPhotoCard" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      ${safeSrc?`<img src="${h(safeSrc)}" alt="صورة ${h(st.full_name)}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;border:2px solid var(--primary,#0B6E4F)">`:`<span style="width:52px;height:52px;border-radius:50%;display:grid;place-items:center;background:var(--surface-2,#eef4f1);font-weight:800">${ini}</span>`}
      <div style="flex:1;min-width:140px"><b>${h(st.full_name)}</b><div class="muted">صورة الطالب الشخصية</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <label class="mini" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px">تحديث الصورة<input type="file" accept="image/jpeg,image/png,image/webp" hidden onchange="HalaqatiGuardianV21.pickPhoto('${h(sid)}',this)"></label>
        ${safeSrc?`<button type="button" class="mini" onclick="HalaqatiGuardianV21.removePhoto('${h(sid)}')">إزالة</button>`:''}
      </div>
    </div>`;
    const tilItems=G21.overview?.tilawah_summary;
    const tilBody=G21.overviewLoading?'<div class="muted">جارٍ تحميل ملخص التلاوة…</div>':G21.overviewErr?`<div class="muted">${h(G21.overviewErr)}</div>`:(typeof window.halaqatiRenderTilawahSummary==='function'?window.halaqatiRenderTilawahSummary(tilItems):'');
    const tilCard=tilBody?`<div class="card" id="rc27GTilawahSummary"><b>ملخص التلاوة</b>${tilBody}</div>`:'';
    const scopeBtns=[['halaqa','الحلقة'],['category','الفئة'],['center','المركز']].map(([k,l])=>`<button type="button" class="mini ${G21.scope===k?'active':''}" aria-pressed="${G21.scope===k}" onclick="HalaqatiGuardianV21.setScope('${k}')">${l}</button>`).join('');
    const trackBtns=isTath?'<span class="badge good">التثبيت</span>':[['hifz','الحفظ'],['review','المراجعة'],['sard','السرد']].map(([k,l])=>`<button type="button" class="mini ${G21.track===k?'active':''}" aria-pressed="${G21.track===k}" onclick="HalaqatiGuardianV21.setTrack('${k}')">${l}</button>`).join('');
    const boardRows=Array.isArray(G21.board)?G21.board:[];
    const boardBody=G21.boardLoading?'<div class="muted">جارٍ تحميل الترتيب…</div>':G21.boardErr?`<div class="muted">${h(G21.boardErr)}</div>`:!boardRows.length?'<div class="muted">لا توجد نتائج منافسة لهذا الشهر.</div>':boardRows.slice(0,10).map((r,i)=>{
      const rk=Number(r.rank_no??r.rank)||i+1,mine=r.is_my_child||String(r.student_id)===sid;
      return `<div class="rc27-prog-row" style="display:flex;justify-content:space-between;align-items:center;gap:8px${mine?';font-weight:800':''}"><span>${rk}. ${h(r.full_name||r.student_name||'طالب')}${mine?' <span class="badge good">ابني</span>':''}</span><span class="muted">${h(String(Number(r.pages||0)))} ص · ${h(String(Number(r.points||0)))} نقطة</span></div>`;
    }).join('');
    const boardCard=`<div class="card" id="rc27GMonthBoard">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-block-end:8px">
        <b>ترتيب المنافسة الشهري</b>
        <div style="display:flex;align-items:center;gap:6px">
          <button type="button" class="mini" aria-label="الشهر السابق" onclick="HalaqatiGuardianV21.shiftMonth(-1)">◀</button>
          <span id="rc27GMonthLabel" style="min-width:96px;text-align:center;font-weight:700">${h(monthLabel(ym))}</span>
          <button type="button" class="mini" aria-label="الشهر التالي" ${ym>=curM?'disabled':''} onclick="HalaqatiGuardianV21.shiftMonth(1)">▶</button>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-block-end:8px">${scopeBtns} ${trackBtns}</div>
      ${boardBody}
    </div>`;
    box.innerHTML=photoCard+tilCard+boardCard;
  }
  async function fillV21(){
    const st=pickActiveChild();if(!st)return;
    paintV21();
    await Promise.all([loadChildPhoto21(st.id),loadOverview21(st.id),loadBoard21(st.id,G21.month)]);
  }
  window.HalaqatiGuardianV21={
    state:G21,
    selectChild(sid){
      if(!myChild(sid)||String(G21.sid)===String(sid))return;
      G21.sid=String(sid);G21.overview=null;G21.board=null;
      fillV21();
    },
    shiftMonth(delta){
      const next=mShift(G21.month||currentMonth(),delta);
      if(next>currentMonth())return;
      G21.month=next;G21.board=null;
      const st=pickActiveChild();if(st)loadBoard21(st.id,next);
    },
    setMonth(ym){
      const next=mBounds(ym).month;
      if(next>currentMonth())return;
      G21.month=next;G21.board=null;
      const st=pickActiveChild();if(st)loadBoard21(st.id,next);
    },
    setScope(s){if(!['halaqa','category','center'].includes(s))return;G21.scope=s;G21.board=null;const st=pickActiveChild();if(st)loadBoard21(st.id,G21.month)},
    setTrack(t){if(!['hifz','review','sard'].includes(t))return;G21.track=t;G21.board=null;const st=pickActiveChild();if(st)loadBoard21(st.id,G21.month)},
    pickPhoto:uploadChildPhotoFallback,
    removePhoto:removeChildPhotoFallback,
    reload:fillV21
  };
  if(typeof window.rc27GSel==='function'&&!window.rc27GSel.__v21Wrapped){
    const prevSel=window.rc27GSel;
    const wrappedSel=function(sid){const r=prevSel.apply(this,arguments);try{window.HalaqatiGuardianV21.selectChild(sid)}catch(_e){}return r};
    wrappedSel.__v21Wrapped=true;
    window.rc27GSel=wrappedSel;
  }
  if(typeof guardianHomePage==='function'){
    const base=guardianHomePage;
    guardianHomePage=function(){const r=base.apply(this,arguments);setTimeout(()=>{fill();fillV21()},0);return r+'<div id="rc27GuardianV21"></div><div id="rc27GuardianPrograms"></div>'};
  }
  // Daily cleanup of old notifications (read ones are removed after a while) — server-side RPC, best effort, once per day.
  let cleanupTimer=setInterval(async()=>{
    try{
      if(!navigator.onLine||!state.user||!state.networkVerified)return;
      const k='halaqati_notif_cleanup_'+state.user.id,t=new Date().toISOString().slice(0,10);
      if(localStorage.getItem(k)===t){clearInterval(cleanupTimer);return}
      const {error}=await db.rpc('rc27_cleanup_notifications',{p_days:30,p_all:false});
      if(!error){localStorage.setItem(k,t);clearInterval(cleanupTimer)}
    }catch(_e){}
  },15000);

  // ---------- Student profile: achievements, archived plan months, programs ----------
  const PLAN_AR={hifz:'حفظ',sard:'سرد',review:'مراجعة',tathbit:'تثبيت'};
  const fm=v=>typeof fmt==='function'?fmt(v):v;
  async function fillProfileExtras(id){
    const box=document.getElementById('rc27ProfileExtras');if(!box)return;
    const parts=[];
    try{
      const month=new Date().toISOString().slice(0,8)+'01';
      const [badges,hist]=await Promise.all([db.rpc('rc182_refresh_student_badges_exact',{p_student_id:id,p_month:month}),db.rpc('student_plan_month_history',{p_student_id:id})]);
      const bs=Array.isArray(badges.data)?badges.data:[];
      if(bs.length)parts.push(`<div class="card"><h3>إنجازات الشهر</h3>${bs.map(b=>`<div class="rc27-prog-row"><b>🏅 ${h(b.title||'إنجاز')}</b><div class="muted">${h(b.description||'')}</div></div>`).join('')}</div>`);
      const hs=Array.isArray(hist.data)?hist.data:[];
      if(hs.length)parts.push(`<div class="card"><h3>أشهر الخطة السابقة (أرشيف)</h3>${hs.slice(0,12).map(x=>`<div class="rc27-prog-row"><b>${h(String(x.period_month||'').slice(0,7))}</b> <span class="muted">${h(PLAN_AR[x.plan_type]||x.plan_type||'')}${x.title?' · '+h(x.title):''}</span><div class="muted">${x.target_pages!=null?`مقرر ${fm(x.target_pages)} ص · منجز ${fm(x.done_pages||0)} ص`:''}${x.sard_target_pages?` · سرد ${fm(x.sard_done_pages||0)}/${fm(x.sard_target_pages)}`:''}</div><div class="muted">حضور ${x.present??0} · غياب ${x.absent??0}${x.quality!=null?` · جودة ${fm(x.quality)}%`:''}</div></div>`).join('')}</div>`);
    }catch(_e){}
    try{
      if(state.profile?.role!=='guardian'){
        const [mem,hs]=await Promise.all([db.from('student_halaqa_memberships').select('halaqa_id,status').eq('student_id',id),db.from('halaqas').select('id,name,halaqa_type').limit(200)]);
        const by=new Map((hs.data||[]).map(x=>[x.id,x])),rows=(mem.data||[]).filter(m=>by.has(m.halaqa_id));
        if(rows.length)parts.push(`<div class="card"><h3>المشاركة في برامج</h3>${rows.map(m=>`<div class="rc27-prog-row"><b>${h(by.get(m.halaqa_id).name)}</b> <span class="muted">${m.status==='active'?'نشط':m.status==='completed'?'أتم البرنامج':h(m.status)}</span></div>`).join('')}</div>`);
      }
    }catch(_e){}
    if(box.isConnected)box.innerHTML=parts.join('');
  }
  async function fillEducationHistory(id,box){
    const account=state.user?.id,E=window.HalaqatiEducation;
    const allowed=()=>!!account&&state.user?.id===account&&state.profile?.role==='guardian'&&box.isConnected&&typeof activeStudents==='function'&&activeStudents().some(s=>String(s.id)===String(id));
    if(!E||!allowed())return;
    if(!state.networkVerified||!navigator.onLine){box.textContent='اتصل بالإنترنت لعرض آخر التقييمات التربوية.';return}
    try{
      const rows=await E.loadStudentEducationHistory(db,id);if(!allowed())return;
      const metrics=[['general','التقييم العام'],...E.EDUCATION_DETAILS];
      box.innerHTML=`<div class="card"><h3>التقييمات التربوية الأخيرة</h3>${rows.length?rows.map(row=>`<div class="rc27-prog-row"><b>${h(row.title||'نشاط تربوي')} · ${h(row.date)}</b>${metrics.filter(([key])=>Object.hasOwn(row.scores,key)).map(([key,label])=>`<div class="muted">${h(label)}: ${row.scores[key]}/5 · ${h(E.educationScoreLabel(row.scores[key]))}</div>`).join('')}</div>`).join(''):'<p class="muted">لا توجد تقييمات تربوية متاحة.</p>'}</div>`;
    }catch(e){if(allowed())box.textContent='تعذر تحميل التقييمات التربوية. أعد فتح ملف الطالب للمحاولة.'}
  }
  if(typeof studentProfile==='function'){
    const baseProfile=studentProfile;
    studentProfile=function(id){
      const r=baseProfile.apply(this,arguments);
      try{const c=document.getElementById('content');if(c&&c.querySelector('.profile-details')){c.insertAdjacentHTML('beforeend','<div id="rc27ProfileExtras"></div>');setTimeout(()=>fillProfileExtras(id),0);if(state.profile?.role==='guardian'){const box=document.createElement('section');box.className='guardian-education-history';box.setAttribute('aria-live','polite');box.textContent='جارٍ تحميل التقييمات التربوية…';c.appendChild(box);setTimeout(()=>fillEducationHistory(id,box),0)}}}catch(_e){}
      return r;
    };
  }
})();
