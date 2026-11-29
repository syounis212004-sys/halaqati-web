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
