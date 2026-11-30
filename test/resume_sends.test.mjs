// node --test test/resume_sends.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_SEND_PAUSED } from '../functions/_weekly.js';
import { needsRebuild, awaitingReview } from '../functions/api/cron/run.js';

test('automatic same-day sends are on again (2026-11-30)', () => {
  assert.equal(AUTO_SEND_PAUSED, false);
});
test('an unsent, too-light AI talking point from an older engine is rebuilt once', () => {
  assert.equal(needsRebuild({ data: { auto: true } }), true);
  assert.equal(needsRebuild({ data: { auto: true, auto_rebuilt: true } }), false);
  assert.equal(needsRebuild({ data: { auto: false } }), false);   // researched briefs are never rebuilt
  assert.equal(needsRebuild(null), false);
});
test('a rebuilt talking point waits for Olivier before going to the client', () => {
  assert.equal(awaitingReview({ data: { auto_rebuilt: true } }), true);
  assert.equal(awaitingReview({ data: { auto_rebuilt: true, review_ok: true } }), false);
  assert.equal(awaitingReview({ data: { auto: true } }), false);
});
