# Android 2.91.21 → Web parity implementation plan

Approved: user requests all confirmed features, mandatory Ponytail/Superpowers and web motion/design skills, same historical publishing path. Source Android 80d02869634edb19303ac0c7f67ba3e4cbe98811; Web verified Graphify head 0b3024517465633597eea89fddcee11ef80c5000. Preserve existing Vite/JS, Cairo RTL, HalaqatiMotion, Supabase RLS and Android updater.

- [x] Query both saved Graphify graphs and confirm candidate gaps against source.
- [x] Bring existing PR #23's 14 files forward only when their base blobs match exactly. Preserve all existing tests.
- [x] Validate imported compatibility changes on combined branch (legacy and targeted CI success at 993546ad; full parity suite remains pending).
- [ ] Confirm live DB RPC/columns with metadata-only queries; never replay applied migrations.
- [ ] Atomic enrollment, explicit equal guardian links and membership-scope selection; test failed RPC, retry, offline queue, RLS and scope switching.
- [ ] Session weekdays ISO 1..7, manual/auto, compact roster and finish/reopen via existing verified server contracts; never mark unobserved absent.
- [ ] Education assessment slider 1..5, null until user action, explicit bulk only, attendance eligibility, guardian view. TDD exact Android rules.
- [ ] Tilawah V2 assessment rules and historic V1 preservation; Mushaf marking regression in light/dark. No data conversion.
- [ ] Program stages, association independent scopes and role-scoped views/reports/outbox. Do not enable destructive retirement until server contract and tests verified.
- [ ] Guided tour with actual shared components and isolated data, preserve auth handoff; RTL keyboard and touch, reduced-motion, no new motion dependencies, compositor transform/opacity only; use existing HalaqatiMotion.
- [ ] Verify each stage, compare baseline known failures, browser tests (390/1280, both themes, reduced motion), Graphify refresh, full integration and release ZIP.
- [ ] Existing publication mechanism: npm ci/build in web-src, package dist as Halaqati-v*-web.zip, then existing Pages workflow on main. Do not modify Android APK/updater. No publishing incomplete parity work.

Ruling: reuse previous PR #23 exactly rather than rewrite; unrelated main release files untouched. Existing historical seven baseline test failures must be reproduced and evaluated, not masked. Review motion skills and use only applicable APIs; do not introduce redundant animation systems.

## Execution ledger — 2026-11-29

- Approved workflows at 993546ad: compatibility run 46254674055 and Graphify run 46254674066 both concluded success. This is not a release/build certification.
- Education rules ported from Android EducationScoreRules.kt at the pinned source ref. Local Node 22 regression: initial missing module failed; after implementation, 3/3 tests passed. Commits c9c6d5e and af09644; CI includes these tests in dd69c1c.
- Education UI slider, server RPC, account-scoped offline persistence, bulk execution and guardian view remain outstanding; do not mark the education phase complete until integrated and verified.

## Execution ledger — education UI and API

- At 39b8d264, both approved workflow runs succeeded (46255234151 / 46255234198).
- Re-read AGENTS.md, Graphify manifest, Ponytail, TDD and executing-plans; local git clone blocked by DNS. Graphify CLI could not run locally; use source manifest and existing CI. No browser verification or full suite run locally.
- Read-only live Supabase metadata confirmed `educational_assessments` and `rc_save_education_score_v12(uuid, uuid, text, smallint, boolean)`; authenticated execute only, server verifies scope and attendance, `p_only_unrated` preserves existing ratings. No migration or user-data write executed.
- New education API adapter tested in a temporary local Node 22 workspace: missing module RED, adapter GREEN (3/3 mocked contract tests). Added individual six-metric slider and explicitly confirmed bulk general score to existing native roster. Separate from legacy quiz and Quran points. CI adds adapter and scoped-membership tests plus main/roster syntax.
- Ruling: new rating UI currently online-only and fails closed if account/session changes or network is unavailable; no unverified offline queue writes. Persistent account-scoped outbox, guardian read view, inline quick roster rating, browser/mobile/accessibility regression, full suite, other parity stages and publish are NOT complete. No merge/publish until verified.

## Execution ledger — guardian and roster membership

- Confirmed both workflows at 5933ad54 succeeded. Next Graphify snapshot 2c563532 triggered new approval gates. Local clone still fails DNS (`Could not resolve host: github.com`).
- Added student education history using existing RLS-protected read and session FK. Guardian profile only renders results for current account and an active child; no default grades, no write or new DB policy. Local module tests observed missing-module RED and 2/2 GREEN; browser and actual guardian-authenticated integration not yet verified.
- Corrected native roster selection: active secondary program members are included only from the already visible student set; withdrawn memberships and unknown scope excluded. Local missing-module RED and 3/3 GREEN. Combined education API/history/membership tests 8/8 on Node 22.16.0. Membership cache refresh, historical withdrawn memberships and offline scope parity still need integration verification.
- Read-only database verification: active `halaqati-phase4-close-past-sessions` cron calls `close_at_gaza_midnight`; guard uses Asia/Gaza hour 0 and one closure row per local day; only open past unarchived/non-exempt sessions closed. Last 22:00 UTC Nov 28 run succeeded. No additional client closure or DB changes needed. Session status UI integration still requires browser testing.
- Expanded PR CI to run new unit tests, Vite production build and landing checks in a separate job. Existing Pages workflow unchanged. Full browser tests, durable education outbox, Tilawah V2, independent-scope reports, actual-component guided onboarding and motion work remain open. Do not merge or publish an incomplete update.

## Execution ledger — Tilawah V2 read-only parity

- Verified previous batch 1ea92064: Graphify run 46256870105 succeeded; compatibility and Vite build/landing checks in run 46256870095 both succeeded. A later graph snapshot has fresh approval gates.
- Read Android TilawahScoreV2, tests, mark JSON and RecitationDialog plus proposed scoring guard; reviewed web Graphify manifest and Ponytail/TDD. Ported pure scoring formula and read-only historical summary. Ran isolated Node 22.16.0 test before module existed (ERR_MODULE_NOT_FOUND), then after implementation: 3/3 pass. This is not a browser or full-suite result. Added unit test to CI.
- Native roster now shows stored V2 score, metrics and historical marks/correction state, including closed sessions. Existing V1 editing unchanged. V2 edit remains unavailable rather than risking loss of unknown fields or revision conflicts. The actual word-mark editor, new V2 capture, previous-mark follow-up, offline assessment queue, independent-scope reports, interactive onboarding and motion remain unimplemented or unverified. No production data changes or publication. Graphify regeneration and Vite/browser verification of new commits pending.

## Consolidated patch

- Previous V2 read-only batch CI and Graphify succeeded. Live metadata shows the V2 scoring guard is enabled; no migration applied.
- Reuse the existing account-specific session outbox for education; verify localStorage persistence before acknowledgement, preserve education operations in automatic missing-session pruning, replay only with the matching owner, after attendance/report operations, using the existing RPC. New targeted regression tests wired into CI. Browser, IndexedDB failure and actual account-switch integration still require verification.
- Existing real screenshot gallery gains previous/next controls, progress, swipe and reduced-motion-aware transition; no mock authenticated data or new motion dependencies. This is a guided screenshot gallery, not complete reuse of live application components.
- Improve mark visibility with solid mistake underline and dashed prompt outline, without modifying Quran content or marks. Full V2 creation/edit and previous-issue ledger, independent scope report parity, full browser validation and publication remain gated. No claim of full parity.

## Superpowers full-parity execution checkpoint

- Verified live contracts `rc_enroll_student_v12`, `rc_tilawah_previous_v2`, `rc_guardian_activity_overview_v13` with metadata-only queries; legacy primary guardian RPC rejects replacement and removal of explicit links. No production writes or migrations.
- Tilawah: port native mark categories, explicit ward reviewed, optional prior adherence, version/revision and base revision, unknown field preservation. Reuse actual web Mushaf word layer for tap and span. Existing V1 untouched. Test module locally: missing module RED; 3/3 GREEN. Add syntax and module regressions to CI. V2 integration/browser tests, draft persistence and undo/redo still require verification; do not claim finished parity.
- Remaining plan gates: atomic enrollment and membership retry, explicit guardian approvals, independent reports and association controls, actual-component role onboarding, full integration tests and release. Keep single PR; never publish until these gates pass.

## Enrollment, guardian and reports checkpoint

- Confirmed existing enrollment and explicit guardian unlink RPCs. The old primary guardian RPC intentionally rejects new direct links and blanket removal. New native editor stops invoking that RPC on ordinary edits; approved links are read as a list with per-guardian admin unlink through `rc_unlink_guardian` and explicit reason/confirmation. No actual links modified. New links use the existing approval workflow.
- New student plus program memberships queued with a stable student UUID and `rc_enroll_student_v12` (teacher assignment is a subsequent operation if explicitly selected, not part of that transaction). Existing additions use the same RPC; withdrawals retain existing path. Server cap is 50 IDs per atomic enrollment. Partial retries and browser integration require verification.
- Report session data filtered by authorized work-scope IDs; active secondary participants and recorded students included only when visible via RLS; cached reports isolated by scope. Student-only points, goals and monthly comments lack session keys and remain student-wide, so complete metric parity requires review. 3/3 local pure module tests after expected missing-module failure. Added CI syntax and targeted tests. No production changes or release.
- Reviewed prior V2 patch: preserve original selection_data fields while applying changed range; preserve unrecognized marks; avoid erroneous tap preview. Full browser tests and role onboarding parity not certified.

## Guided onboarding and CI debugging

- CI 46259381132 reported 37/38 passing with one old test fixture (`db.rpc is not a function`) after membership writes changed to the verified RPC. Updated the fixture to assert RPC name/arguments, prohibit direct upsert, and verify a rejected RPC cannot withdraw unrelated memberships. No test removed.
- Added general introduction → role picker → real captured role screens → isolated interactive example using actual NX component kit and education/tilawah scoring modules, RTL next/back/swipe/keyboard, explicit skip/auth handoff and reduced-motion-aware transitions. Local state only. The role examples use sample data, not full mounted authenticated screens; offline caching of every captured screenshot and browser integration not yet proven. No new dependency.
- Latest full parity remains unverified; association retirement is private server-side (no public callable RPC found), so no destructive client implementation added. Full browser + suite + production deployment remain gated.
