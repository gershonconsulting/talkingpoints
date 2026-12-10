// node --test test/subject_standard.test.mjs
// 2026-12-02: Olivier got "Talking Points by Gershon.AI - Finance-montreal - Talking Points by Gershon.ai : Finance Montreal - …"
// Every subject must follow TOOL by Gershon.AI - CLIENT - What - Major elements, once, with a real company name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { briefSubject, gaSubject, shortDate, withStatusFooter } from '../functions/_audience.js';

test('client talking point subject follows the standard, once', () => {
  const s = briefSubject('Finance Montréal (Steve)', 'Morningstar', 'Mark Rooman', 'December 2, 2026');
  assert.equal(s, 'Talking Points by Gershon.AI - Finance Montréal - Talking points Morningstar - Mark Rooman · Dec 2');
  assert.equal(s.match(/by Gershon\.AI/g).length, 1);
  assert.doesNotMatch(s, /\s:\s|\[|TEST/);
});

test('client numbers and person in brackets are dropped from CLIENT', () => {
  assert.match(briefSubject('#229 Altavia (Anne)', 'Kawartha Dairy', 'Lou Russo', 'November 30, 2026'), /^Talking Points by Gershon\.AI - Altavia - Talking points Kawartha Dairy - Lou Russo · Nov 30$/);
});

test('held / review / test status goes in the footer, not the subject', () => {
  const s = briefSubject('Valos', 'Acme', 'Jane Doe', 'December 2, 2026');
  assert.equal(s, 'Talking Points by Gershon.AI - Valos - Talking points Acme - Jane Doe · Dec 2');
  assert.doesNotMatch(s, /not sent to client/);
  assert.equal(withStatusFooter({ footer: 'F' }, 'Held, not sent to client').footer, 'Held, not sent to client · F');
  assert.match(withStatusFooter({}, 'Held, not sent to client').footer, /^Held, not sent to client · Gershon Consulting/);
  // a real problem may still start Major elements with the warning sign
  assert.match(briefSubject('Valos', 'Acme', 'Jane', 'December 2, 2026', { flag: '⚠ Failed' }), / - ⚠ Failed · Jane · Dec 2$/);
});

test('helpers', () => {
  assert.equal(shortDate('December 2, 2026'), 'Dec 2');
  assert.equal(gaSubject('Talking Points', '', 'Monday report'), 'Talking Points by Gershon.AI - Gershon Consulting - Monday report');
});

test('slug-like client names are shown as company names, real hyphenated names are kept', () => {
  assert.equal(briefSubject('Finance-montreal', 'PCCA', 'Daniel Banov', 'December 2, 2026'), 'Talking Points by Gershon.AI - Finance Montreal - Talking points PCCA - Daniel Banov · Dec 2');
  assert.equal(briefSubject('finance-montreal', 'PCCA', 'D B', 'December 2, 2026').split(' - ')[1], 'Finance Montreal');
  assert.equal(briefSubject('Coca-Cola', 'X', 'Y', 'December 2, 2026').split(' - ')[1], 'Coca-Cola');
  assert.equal(briefSubject('Finance Montréal (Steve)', 'X', 'Y', 'December 2, 2026').split(' - ')[1], 'Finance Montréal');
});
