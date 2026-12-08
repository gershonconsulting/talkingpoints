// node --test test/matrix_stats.test.mjs — Talking Points column of the weekly platform status report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchClients, gradeTalkingPoints, nameKey } from '../functions/_matrix.js';

const clients = [
  { id: 1, name: '#233 Valos' }, { id: 34494, name: '#229 Altavia (Anne)' }, { id: 7219, name: '#229 Altavia (Alexandre)' },
  { id: 75511, name: 'Gershon Consulting (Olivier)' }, { id: 185, name: '#245 PhiTech Bioinformatics' }, { id: 182, name: '#212 Wallix' },
];
const members = [
  { client_id: 1, email: 'dmitri.petratchenko@valos.it', login_email: null, is_admin: 0 },
  { client_id: 1, email: 'olivier@gershonconsulting.com', login_email: null, is_admin: 1 },
  { client_id: 34494, email: 'abougel@altavia.co', login_email: null, is_admin: 0 },
  { client_id: 75511, email: 'olivier@attia.com', login_email: null, is_admin: 0 },
  { client_id: 185, email: 'ozge.guney@phitech.bio', login_email: 'tcakir@gmail.com', is_admin: 0 },
];

test('people match through their own member rows, never through an admin', () => {
  assert.deepEqual(matchClients({ company: 'Gershon Consulting', emails: ['olivier@attia.com', 'internal@gershonconsulting.com'] }, clients, members), [75511]);
  // Admin of Valos: not matched to Valos; falls back to the company name.
  assert.deepEqual(matchClients({ company: 'Gershon Consulting', emails: ['olivier@gershonconsulting.com'] }, clients, members), [75511]);
  assert.deepEqual(matchClients({ company: 'Altavia', emails: ['abougel@altavia.co'] }, clients, members), [34494]);
  assert.deepEqual(matchClients({ company: 'PhiTech Bioinformatics', emails: ['tcakir@gmail.com'] }, clients, members), [185]);
});

test('company name is the fallback', () => {
  assert.equal(nameKey('#229 Altavia (Anne)'), 'altavia');
  assert.deepEqual(matchClients({ company: 'WALLIX', emails: [] }, clients, members), [182]);
  assert.deepEqual(matchClients({ company: 'Valos', emails: ['someone@else.com'] }, clients, members), [1]);
});

test('colours', () => {
  assert.deepEqual(gradeTalkingPoints(false, {}), { ok: false, level: 'red', note: 'no account' });
  assert.equal(gradeTalkingPoints(true, { sent30: 9, built30: 12 }).note, '9 sent 30d');
  const o = gradeTalkingPoints(true, { sent30: 0, built30: 4 });
  assert.equal(o.level, 'orange'); assert.match(o.note, /never/); // "never" = orange in the report
  const r = gradeTalkingPoints(true, { sent30: 0, built30: 0 });
  assert.equal(r.ok, false); assert.equal(r.level, 'red');
});
