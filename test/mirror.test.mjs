// node --test test/mirror.test.mjs — v1.20.0 "Their words" (Chris Voss mirroring), Olivier 2026-12-09
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMirror, prompt } from '../functions/_engine.js';
import { renderBrief, renderBriefText } from '../functions/_render.js';
import { clientSafe, INTERNAL_SECTIONS } from '../functions/_audience.js';

const SRC = `Juliana (2026-12-01): Stéphane a écrit : "On tranche le devis jeudi en visio."
---
call notes (2026-10-01): She said "You're opening my eyes, maybe there's a quicker way to revenue." Budget is pretty tight until the first quarter.`;

test('only words and sentences literally in the Streak material are kept', () => {
  const m = buildMirror({
    key_words: ['quicker way to revenue', 'pretty tight', 'synergy', 'Pretty  Tight', 'a b c d e f'],
    sentences: [
      { quote: 'On tranche le devis jeudi en visio.', move: 'mirror', say: 'On tranche ?' },
      { quote: '“maybe there’s a quicker way to revenue”', move: 'label', say: 'It sounds like speed matters most.' },
      { quote: 'We want to triple revenue in the US next year.', move: 'question', say: 'How?' },
      { quote: 'pretty tight', move: 'mirror', say: 'Pretty tight?' },
      { quote: 'Budget is pretty tight until the first quarter', move: 'nonsense', say: 'Until the first quarter?' },
    ],
  }, SRC);
  assert.deepEqual(m.key_words, ['quicker way to revenue', 'pretty tight']);
  assert.equal(m.sentences.length, 3);
  assert.deepEqual(m.sentences.map((s) => s.move), ['mirror', 'label', 'mirror']);
  assert.equal(m.sentences[1].move_label, 'Label');
});

test('no previous conversation, or nothing verbatim: no section at all', () => {
  assert.equal(buildMirror({ key_words: ['budget'], sentences: [] }, ''), null);
  assert.equal(buildMirror({ key_words: ['invented'], sentences: [{ quote: 'never said this at all', move: 'mirror', say: 'x' }] }, SRC), null);
  assert.equal(buildMirror(undefined, SRC), null);
});

test('rendered in the internal talking point (HTML and text), escaped', () => {
  const data = { header: { company: 'DUKE Analytics', person: 'Stéphane Masson' }, mirror: buildMirror({ key_words: ['pretty tight'], sentences: [{ quote: 'On tranche le devis jeudi en visio.', move: 'mirror', say: 'On tranche <b>?' }] }, SRC) };
  const html = renderBrief(data);
  assert.match(html, /Their words — mirror them/);
  assert.match(html, /On tranche le devis jeudi en visio\./);
  assert.ok(!html.includes('<b>?'));
  const text = renderBriefText(data);
  assert.match(text, /THEIR WORDS\npretty tight\n"On tranche le devis jeudi en visio\." -> Mirror: /);
  assert.ok(!renderBrief({ header: { company: 'X' } }).includes('Their words'));
});

test('never in the client version', () => {
  assert.ok(INTERNAL_SECTIONS.includes('mirror'));
  const safe = clientSafe({ header: { company: 'X' }, mirror: { key_words: ['a'], sentences: [] } });
  assert.equal(safe.mirror, undefined);
  assert.ok(!renderBrief(safe).includes('Their words'));
});

test('the writer is asked for the prospect\'s own words', () => {
  const p = prompt({ clientName: 'Gershon Consulting', company: '', icp: '', team: [], lead: { company: 'X', conversation: SRC }, site: { ok: false }, research: { corpus: '', market: 'US' }, financialsText: '', domain: '' });
  assert.match(p, /"mirror":\{"key_words"/);
  assert.match(p, /ONLY the prospect's own words/);
});
