// node --test test/resume_sends.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_SEND_PAUSED } from '../functions/_weekly.js';
import { needsRebuild } from '../functions/api/cron/run.js';

test('automatic same-day sends are on again (2026-11-30)', () => {
  assert.equal(AUTO_SEND_PAUSED, false);
});
test('an unsent, too-light AI talking point from an older engine is rebuilt once', () => {
  assert.equal(needsRebuild({ data: { auto: true } }), true);
  assert.equal(needsRebuild({ data: { auto: true, auto_rebuilt: true } }), false);
  assert.equal(needsRebuild({ data: { auto: false } }), false);   // researched briefs are never rebuilt
  assert.equal(needsRebuild(null), false);
});
