import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SUBSCRIPTION_STATES,
  EXEMPTION_SCOPES,
  SUPPORTED_MONTHS,
  MAX_RECEIPT_BYTES,
  ALLOWED_RECEIPT_MIME,
  resolveSubscriptionState,
  subscriptionBadgeMeta,
  formatMoneyMinor,
  validateReceiptFile,
  buildReceiptStoragePath,
  buildSubmitRequestArgs,
  buildApproveRequestArgs,
  buildRejectRequestArgs,
  buildGrantExemptionArgs,
  buildRevokeExemptionArgs,
  buildWhatsappUrl,
  isValidUuid,
  suggestWordMarkKind,
  segmentWordGlyphs,
  TILAWAH_LENS_GROUPS,
} from '../src/features/phase3/contracts.mjs';

test('resolveSubscriptionState and subscriptionBadgeMeta match Android SubscriptionModels', () => {
  assert.equal(resolveSubscriptionState('active').arabicLabel, 'نشط');
  assert.equal(resolveSubscriptionState('expired').isReadOnly, true);
  assert.equal(resolveSubscriptionState('account_restricted').isReadOnly, true);
  assert.equal(resolveSubscriptionState('trial').isReadOnly, false);
  assert.equal(resolveSubscriptionState('UNKNOWN_JUNK').wireValue, 'expired');
  assert.equal(Object.keys(SUBSCRIPTION_STATES).length, 8);
  assert.equal(EXEMPTION_SCOPES.length, 4);

  assert.equal(subscriptionBadgeMeta('exempt').label, 'معفى');
  assert.equal(subscriptionBadgeMeta('active', 5).label, '5ي');
  assert.equal(subscriptionBadgeMeta('active', 20).label, 'نشط');
  assert.equal(subscriptionBadgeMeta('grace', 2).label, '2ي');
  assert.equal(subscriptionBadgeMeta('pending').label, 'مراجعة');
});

test('formatMoneyMinor formats minor currency units cleanly', () => {
  assert.equal(formatMoneyMinor(5000, 'ILS'), '50 ILS');
  assert.equal(formatMoneyMinor(4950, 'ILS'), '49.50 ILS');
  assert.equal(formatMoneyMinor(1005, 'USD'), '10.05 USD');
  assert.equal(formatMoneyMinor(0, 'ILS'), '0 ILS');
});

test('validateReceiptFile and buildReceiptStoragePath enforce live bucket limits', () => {
  assert.equal(MAX_RECEIPT_BYTES, 262144);
  assert.deepEqual([...ALLOWED_RECEIPT_MIME], ['image/jpeg', 'image/png', 'image/webp']);
  assert.equal(validateReceiptFile({ size: 20000, type: 'image/jpeg' }).ok, true);
  assert.equal(validateReceiptFile({ size: 262145, type: 'image/png' }).ok, false);
  assert.equal(validateReceiptFile({ size: 5000, type: 'application/pdf' }).ok, false);
  assert.equal(validateReceiptFile({ size: 0, type: 'image/webp' }).ok, false);

  const path = buildReceiptStoragePath('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'image/webp');
  assert.equal(path, '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/receipt.webp');
  assert.throws(() => buildReceiptStoragePath('../bad', '22222222-2222-4222-8222-222222222222', 'image/jpeg'));
});

test('Subscription V2 RPC arg builders validate UUIDs, amounts, and rejection reason bounds', () => {
  const key = '11111111-1111-4111-8111-111111111111';
  const reqId = '22222222-2222-4222-8222-222222222222';
  assert.equal(isValidUuid(key), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.deepEqual([...SUPPORTED_MONTHS], [1, 3, 6, 12]);

  const subArgs = buildSubmitRequestArgs({ months: 3, referenceCode: '  REF-9 ', idempotencyKey: key, senderInfo: ' أحمد ' });
  assert.equal(subArgs.p_months, 3);
  assert.equal(subArgs.p_reference_code, 'REF-9');
  assert.equal(subArgs.p_sender_info, 'أحمد');
  assert.equal(subArgs.p_idempotency_key, key);
  assert.throws(() => buildSubmitRequestArgs({ months: 2, idempotencyKey: key }));
  assert.throws(() => buildSubmitRequestArgs({ months: 1, idempotencyKey: 'bad' }));

  const appArgs = buildApproveRequestArgs({ requestId: reqId, verifiedRef: 'V-1', receivedMinor: 5000, note: 'تمام', idempotencyKey: key });
  assert.equal(appArgs.p_received_minor, 5000);
  assert.throws(() => buildApproveRequestArgs({ requestId: reqId, verifiedRef: 'V-1', receivedMinor: 0, idempotencyKey: key }));

  const rejArgs = buildRejectRequestArgs({ requestId: reqId, reason: 'إيصال غير واضح', idempotencyKey: key });
  assert.equal(rejArgs.p_reason, 'إيصال غير واضح');
  assert.throws(() => buildRejectRequestArgs({ requestId: reqId, reason: 'لا', idempotencyKey: key }));

  const grArgs = buildGrantExemptionArgs({ scope: 'student', targetId: reqId, reason: 'حالة خاصة', idempotencyKey: key });
  assert.equal(grArgs.p_scope, 'student');
  assert.throws(() => buildGrantExemptionArgs({ scope: 'invalid', targetId: reqId, reason: 'سبب', idempotencyKey: key }));

  const rvArgs = buildRevokeExemptionArgs({ exemptionId: reqId, reason: 'انتهى الإعفاء', idempotencyKey: key });
  assert.equal(rvArgs.p_exemption_id, reqId);
});

test('buildWhatsappUrl sanitizes phone numbers and rejects invalid ones', () => {
  assert.equal(buildWhatsappUrl('+970 59-123-4567', 'مرحبا'), 'https://wa.me/970591234567?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7');
  assert.equal(buildWhatsappUrl('123'), null);
  assert.equal(buildWhatsappUrl(''), null);
});

test('Word Lens Unicode helpers distinguish Arabic harakah from letter/word', () => {
  assert.equal(suggestWordMarkKind(0x064E), 'harakah'); // fatha
  assert.equal(suggestWordMarkKind(0x0651), 'harakah'); // shadda
  assert.equal(suggestWordMarkKind(0x0670), 'harakah'); // dagger alif
  assert.equal(suggestWordMarkKind(0x06D6), 'harakah'); // Quranic annotation
  assert.equal(suggestWordMarkKind(0x0628), 'word');    // ba

  const segs = segmentWordGlyphs('بِسْمِ');
  assert.equal(segs.length, 6);
  assert.equal(segs[0].char, 'ب');
  assert.equal(segs[0].suggestedKind, 'word');
  assert.equal(segs[1].suggestedKind, 'harakah');
  assert.equal(segs[1].isDiacritic, true);
  assert.equal(TILAWAH_LENS_GROUPS.length, 3);
  assert.equal(TILAWAH_LENS_GROUPS[0].weight, '1.0');
  assert.equal(TILAWAH_LENS_GROUPS[1].weight, '0.5');
  assert.equal(TILAWAH_LENS_GROUPS[2].weight, '0.25');
});

test('Android Word Lens header pill, Arabic-Indic counter, and ink hit-test match MushafWordLens.kt', async () => {
  const { toArabicDigits, formatLensHeaderPill, formatGlyphCounter, resolveWordInkHit } = await import('../src/features/phase3/contracts.mjs');
  assert.equal(toArabicDigits('23'), '٢٣');
  assert.equal(formatLensHeaderPill('38:23:12'), 'آية ٢٣ · ك ١٢');
  assert.equal(formatLensHeaderPill('invalid'), '');
  assert.equal(formatGlyphCounter(-1, 18), '٠/١٨');
  assert.equal(formatGlyphCounter(2, 18), '٣/١٨');

  const boxes = [
    { left: 100, right: 120, top: 20, bottom: 80 },
    { left: 50, right: 70, top: 20, bottom: 80 },
  ];
  assert.equal(resolveWordInkHit({ x: 110, y: 50 }, boxes), 0); // exact hit
  assert.equal(resolveWordInkHit({ x: 55, y: 50 }, boxes), 1);  // exact hit
  assert.equal(resolveWordInkHit({ x: 200, y: 200 }, boxes), -1); // too far (> 0.48 * separation)

  const { wordInk } = await import('../src/features/native/dk/dk-engine.mjs');
  const dkPage = {
    lines: [{
      type: 0,
      xscale: 1,
      glyphs: [
        { cp: 1571, adv: 10, xo: 0, yo: 0, lt: 0, rt: 0 },
        { cp: 1603, adv: 12, xo: 1, yo: 2, lt: 0, rt: 0 },
        { cp: 32, adv: 5, xo: 0, yo: 0, lt: 0, rt: 0 },
        { cp: 1601, adv: 14, xo: 0, yo: 0, lt: 0, rt: 0 },
      ],
    }],
  };
  const ink = wordInk(dkPage, ['38:23:1', '38:23:2'], '38:23:1');
  assert.equal(ink.length, 2);
  assert.equal(ink[0].cp, 1571);
  assert.equal(ink[1].cp, 1603);
  assert.equal(ink[1].yo, 2);
  assert.deepEqual(wordInk(dkPage, ['38:23:1'], '38:23:1'), []); // length mismatch guard
});

test('TilawahWordEditor helpers support details, occurrence updates, and single-mark delete', async () => {
  const { addTilawahMarksWithDetails, setTilawahOccurrences, removeTilawahMark } = await import('../src/features/native/tilawah-editor.mjs');
  let rows = addTilawahMarksWithDetails([], ['38:23:12'], 454, 'word', { note: 'مكرر', subtype: 'تغيير حرف' });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].note, 'مكرر');
  assert.equal(rows[0].subtype, 'تغيير حرف');
  rows = addTilawahMarksWithDetails(rows, ['38:23:12'], 454, 'word', {});
  assert.equal(rows[0].occurrences, 2);
  rows = setTilawahOccurrences(rows, rows[0].mark_id, 1);
  assert.equal(rows[0].occurrences, 1);
  rows = removeTilawahMark(rows, rows[0].mark_id);
  assert.equal(rows.length, 0);
});
