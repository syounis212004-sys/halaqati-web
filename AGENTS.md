# حلقاتي ويب

## بنية المشروع

- `web-src/` مصدر الموقع. يبدأ Vite من `web-src/index.html` ثم `web-src/src/main.js` (CSS ووحدات JS وسكربتات كلاسيكية بترتيب محدد). البناء وPWA في `web-src/vite.config.js`.
- `web-src/src/core/` للتشغيل والتنقل والحالة وعميل Supabase؛ `features/` للميزات وطبقات RC؛ `legacy/` للقديم؛ `styles/` للأنماط. الاختبارات في `web-src/scripts/` وأوامرها في `web-src/package.json`.
- حافظ على RTL وخط Cairo و`HalaqatiMotion` ورموز `--hm-*` وتخفيف الحركة (`core/motion-system.js`، `styles/motion.css`).
- يلزم طلب صريح لتغيير منطق Supabase أو بيانات المستخدمين أو الأدوار والصلاحيات أو RLS، وإذن صريح للنشر. افحص مشغّلات GitHub Actions قبل الدفع إلى `main`.

## Graphify أولًا (متوافق مع Android)

- الإصدار المثبّت `graphifyy[sql]==0.9.121`. في بيئة جديدة شغّل `bash tools/knowledge/bootstrap.sh`، ثم `graphify query "السؤال المحدد" --budget 900` قبل قراءة الكود. استعمل `graphify path` و`graphify explain` للعلاقات. لا تُحمّل JSON الكامل إلى السياق.
- مخطط UA الحالي يبقى مكملًا للتحقق من الجداول وRPC. لا تنقل أي رسم Android إلى Web؛ لكل مخطط مصدر مستقل. العلاقات المستنتجة تحتاج تحققًا من المصدر.
- بعد تعديل الكود شغّل `graphify update .` ثم `python tools/knowledge/manage.py snapshot` باستخدام مفسر Graphify، وأودع graph.json/manifest.json/coverage.json فقط. حافظ على الاستثناءات ولا تنشر الرسم في GitHub Pages.
- قبل نقل الميزات طبّق Ponytail، وSuperpowers systematic-debugging وtest-driven-development وverification-before-completion؛ استخدم مهارات الواجهة والحركة الموجودة بحسب النطاق. سجّل الأوامر والنتائج الفعلية.

## المخطط الحالي UA (مكمل)

لا تقرأ `.ua/knowledge-graph.json` (≈1.1 MB) ولا `.ua/fingerprints.json` ولا `.ua/intermediate/` ولا `docs/KNOWLEDGE_GRAPH_AR.md` كاملة (الأخير لتحديث المخطط فقط). استعلم بـ`node .ua/tools/query-graph.mjs` مع: `impact <ملف...>` (متأثرون واختبارات وجداول/RPC)، `file <مسار>`، `function <اسم>`، `page <اسم>`، `table|rpc <اسم>`، `search <كلمة>`. الخيارات: `--limit N` (8 افتراضيًا، والمجاميع دقيقة)، `--verify` (يفحص علاقات `inferred` في نص المصدر). الخرج سطر JSON وعلى كل علاقة `conf`.

1. استعلم أولًا وسمِّ الملفات المتأثرة وعلاقاتها قبل قراءة كود.
2. اقرأ المقاطع المعنية فقط (`Grep` ثم `Read` بنطاق أسطر).
3. `inferred` فرضية: تحقق منها بـ`--verify` أو بالمصدر. وما لا يمثّله المخطط (أحداث، globals، استدعاءات ديناميكية) افحصه بـ`Grep`.
4. `stale.warn` تعني أن الملف تغيّر بعد بناء المخطط فاعتمد على مصدره.
5. حدّث المخطط تدريجيًا عند الحاجة الفعلية وفي بيئة تدعمه (`enrich-graph.mjs` ثم `verify-graph.mjs .`)، ولا تبدأ تحليلًا كاملًا لمجرد فشل V15؛ افحص قائمة المسارات وسجّل النتيجة. الفاحص يستثني `AGENTS.md` و`.agents/skills/` و`.codex/`.

## المهارات: المناسبة فقط

يكتشف Codex المهارات من `.agents/skills/` (روابط إلى `.claude/skills/`)؛ استخدم `$اسم` أو Skill وسجّل ما طبّقته. المهارات كبيرة (حتى 43 KB) فلا تحمّل مجموعة «تحسّبًا»:

- حركة: `halaqati-motion-guidance` + قسم الإصدار المعني من `docs/MOTION_SYSTEM_AR.md` (حدّده بـ`grep -n "^#"`) لا الملف كاملًا. عند غياب المهارة اقرأ ذلك القسم وسجّل الغياب.
- تصميم واجهة: `ui-ux-pro-max`. تخفيف الحركة: `accessible-animation`. الأداء: `60fps-animation`. مراجعة الحركة: `web-motion-auditor`.
- GSAP: مهارة الواجهة المستعملة في المسار فقط (`gsap-core` أو `-timeline` أو `-scrolltrigger` أو `-plugins` أو `-utils` أو `-performance`)؛ تعديل CSS لا يحتاج أيًّا منها.
- لا وكلاء فرعيين ولا متوازين إلا لعمل مستقل كبير؛ ابدأ بالاستعلام والبحث. لا تعِد قراءة ما قُرئ في الجلسة ما لم يتغيّر.
- `ponytail-review` للتغييرات الكبيرة قبل الاعتماد (تطلبه الـHooks عند حدّه)، و`ponytail-audit` عند طلب تدقيق فعلي ضمن نطاقه. الأعطال بالتشخيص المنهجي، وتغيير السلوك باختبار أولًا.

## الجودة والإنفاذ

- اختر الفحوص بحسب الملفات المتأثرة: `check:*` واختبارات المشروع، وللمخطط `node --test .ua/tools/*.test.mjs`. تحقّق من الواجهة في متصفح (RTL وتخفيف الحركة)، وسجّل الأوامر والنتائج وما تعذّر.
- كل الضوابط فعّالة: `.claude/enforce/rules.json` ودليله، وHooks في `.claude/settings.json`، و`.codex/` ([الدليل](.codex/README.md): تسجيل المهارات والتحقق عبر `check --`). لا تعطّلها ولا تعدّلها ولا تستعمل ENFORCE-WAIVE، وسجّل أدلة عملك في التقرير.
- أمر Bash يذكر `.ua/` (مثل `query-graph.mjs`) يُحسب استشارة للمخطط عند التعديلات الكبيرة؛ يكفي استعلام موجّه.
