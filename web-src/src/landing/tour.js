import '../features/native/nx.js';
import { ROLES,SCREENS } from './content.js';
import { MANIFEST,srcset } from './gallery-model.js';
import { tourPages,tourStep } from './tour-model.mjs';
import { educationScoreLabel,validEducationScore } from '../features/native/education-score.mjs';
import { scoreTilawahV2 } from '../features/native/tilawah-v2.mjs';
export function mountGuidedTour(root,openApp,reduced){
 const dialog=root.querySelector('#hlTour'),content=dialog.querySelector('[data-tour-body]'),counter=dialog.querySelector('[data-tour-count]'),prev=dialog.querySelector('[data-tour-back]'),next=dialog.querySelector('[data-tour-forward]');
 let role=null,page=0,choice=3,saved=null,swipe=null;
 const N=window.NX,h=N.h;
 const picture=id=>{const s=SCREENS.find(x=>x.id===id),m=MANIFEST[id];return s&&m?`<picture><source type="image/avif" srcset="${srcset(id,'avif')}" sizes="(max-width:600px) 90vw, 680px"><img src="./landing/shots/${id}-${m.widths[0]}.webp" width="${m.w}" height="${m.h}" alt="${h(s.alt)}"></picture>`:''};
 const renderInteractive=r=>{
   const meta={admin:['الحسابات المعتمدة','طلبات تحتاج مراجعة'],teacher:['تقييم تربوي','تقييم التلاوة'],supervisor:['متابعة المحفظ','التغطية'],guardian:['تقدم الطالب','الحضور'],donor:['الكفالة','متابعة الأثر']}[r];
   const body=N.hero(meta[0],'مثال تعليمي ببيانات محلية مؤقتة',{badge:'شرح فقط'})+N.metrics([N.metric(meta[0],r==='teacher'?(saved===null?'—':saved+'/5'):'3'),N.metric(meta[1],r==='teacher'?Math.round(scoreTilawahV2({makharij:choice,tajweed:choice,waqf_ibtida:choice,ward_reviewed:true},0))+'%':'2')],2);
   return body+N.card(r==='teacher'?`<label>حرّك شريط التقييم <input type="range" min="1" max="5" value="${choice}" data-tour-rating></label><output aria-live="polite" data-tour-rating-label>${educationScoreLabel(choice)}</output>${N.btn('اعتماد المثال',{id:'hlTourTry',kind:'filled'})}<p>${saved===null?'غير مقيّم حتى الاعتماد':educationScoreLabel(saved)}</p>`:`<p>${h(ROLES.find(x=>x.id===r).lead)}</p>${N.progress(choice*20)}<label>استعرض المؤشر <input type="range" min="1" max="5" value="${choice}" data-tour-rating></label><output aria-live="polite" data-tour-rating-label>${choice*20}%</output>${N.btn('عرض الشرح',{id:'hlTourTry',kind:'outlined'})}${saved===null?'':N.notice('هذا مثال توضيحي فقط؛ لا تُرسل أي بيانات.','info')}`,{cls:'hl-tour-example'});
 };
 function draw(){const pages=tourPages(role),p=pages[page];counter.textContent=`${page+1} / ${pages.length}`;prev.disabled=page===0;next.disabled=page===2&&!role;next.textContent=page===pages.length-1?'إنهاء':'التالي';
   content.innerHTML=`<h3 tabindex="-1">${h(p.title)}</h3><p>${h(p.text)}</p>`+(p.shot?picture(p.shot):'')+(page===2?`<div class="hl-tour-roles">${ROLES.map(r=>`<button type="button" class="hl-btn hl-btn-ghost" data-tour-role="${r.id}" aria-pressed="${role===r.id}">${h(r.label)}</button>`).join('')}</div>`:'')+(p.interactive?renderInteractive(p.role):'');
   if(!reduced()&&!document.documentElement.hasAttribute('data-hl-paused')&&content.animate){content.getAnimations?.().forEach(a=>a.cancel());content.animate([{opacity:.4,transform:'translateX(12px)'},{opacity:1,transform:'translateX(0)'}],{duration:240,easing:'cubic-bezier(.16,1,.3,1)'});}
 }
 const move=d=>{if(d>0&&next.disabled)return;const pages=tourPages(role);if(d>0&&page===pages.length-1){dialog.close();return;}page=tourStep(page,d,pages.length);draw();content.querySelector('h3')?.focus();};
 root.querySelectorAll('[data-hl-tour]').forEach(b=>b.addEventListener('click',()=>{role=null;page=0;choice=3;saved=null;draw();dialog.showModal()}));
 prev.addEventListener('click',()=>move(-1));next.addEventListener('click',()=>move(1));
 dialog.addEventListener('click',e=>{const b=e.target.closest('[data-tour-role]');if(b){role=b.dataset.tourRole;choice=3;saved=null;draw();return;}if(e.target.closest('#hlTourTry')){if(validEducationScore('general',choice))saved=choice;draw();return;}if(e.target.closest('[data-tour-skip]'))dialog.close();if(e.target.closest('[data-tour-login]')){dialog.close();openApp('login')}if(e.target.closest('[data-tour-signup]')){dialog.close();openApp('signup')}});
 content.addEventListener('input',e=>{if(e.target.matches('[data-tour-rating]')){choice=Number(e.target.value);const label=content.querySelector('[data-tour-rating-label]');if(label)label.textContent=role==='teacher'?educationScoreLabel(choice):`${choice*20}%`;}});
 dialog.addEventListener('keydown',e=>{if(e.target.matches('input,select,textarea'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?1:-1)}});
 content.addEventListener('touchstart',e=>{swipe=e.touches.length===1&&!e.target.closest('input,button,select,a')?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null},{passive:true});
 content.addEventListener('touchend',e=>{if(!swipe)return;const t=e.changedTouches[0],dx=t.clientX-swipe.x,dy=t.clientY-swipe.y;swipe=null;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5)move(dx>0?1:-1)},{passive:true});content.addEventListener('touchcancel',()=>{swipe=null},{passive:true});
 return ()=>{if(dialog.open)dialog.close();};
}
