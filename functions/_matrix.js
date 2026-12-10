// Talking Points column of the weekly "Client by Gershon.ai ; Platforms Status" report (2026-12-07).
// Pure helpers (no D1): the route in functions/api/matrix-stats.js does the queries.
//
// A matrix person {key, company, emails} is matched to Talking Points clients through a NON-admin
// member whose email or LinkedIn login email is one of the person's emails (Gershon staff are admin
// members of several clients, so admins never match); failing that, through the client's name
// ("#229 Altavia (Anne)" -> "altavia") against the person's company.
// Colours (what Talking Points is for: talking points that reach the client):
//   green  (ok)                 at least one talking point sent in the last 30 days
//   orange (ok, note "never")   talking points built in 30 days but none sent
//   red    (not ok)             nothing built or sent in 30 days, or no Talking Points client

const SUFFIX = new Set(['ag', 'inc', 'llc', 'ltd', 'gmbh', 'sa', 'sas', 'srl', 'bioinformatics', 'biotech', 'the']);
export function nameKey(name) {
  return String(name || '')
    .replace(/^#\d+\s*/, '')
    .replace(/\([^)]*\)/g, ' ')
    .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
    .split(/\s+/).filter((w) => w && !SUFFIX.has(w)).join(' ');
}

const lc = (s) => String(s || '').trim().toLowerCase();

/** clients: [{id, name}], members: [{client_id, email, login_email, is_admin}] -> client ids per person */
export function matchClients(person, clients, members) {
  const emails = new Set((Array.isArray(person?.emails) ? person.emails : []).map(lc).filter(Boolean));
  const byMember = new Set(members
    .filter((m) => !Number(m.is_admin) && (emails.has(lc(m.email)) || emails.has(lc(m.login_email))))
    .map((m) => m.client_id));
  if (byMember.size) return [...byMember];
  const co = nameKey(person?.company);
  if (!co) return [];
  return clients.filter((c) => nameKey(c.name) === co).map((c) => c.id);
}

/** stats: {sent30, built30, lastSent} summed over the person's clients */
export function gradeTalkingPoints(matched, stats) {
  if (!matched) return { ok: false, level: 'red', note: 'no account' };
  const { sent30 = 0, built30 = 0 } = stats || {};
  if (sent30 > 0) return { ok: true, level: 'green', note: `${sent30} sent 30d` };
  if (built30 > 0) return { ok: true, warn: true, level: 'orange', note: `${built30} built, never sent` };
  return { ok: false, level: 'red', note: '0 talking points 30d' };
}
