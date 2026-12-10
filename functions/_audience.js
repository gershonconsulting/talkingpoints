// Who a brief email is for, and what it may contain.
//
// Rule (2026-10-28, after the 10-26 Valos brief leaked the internal "Needs your attention" block):
// as soon as ONE recipient is outside Gershon (gershonconsulting.com / gershon.ai), the email is the
// CLIENT version: internal blocks are removed and it is sent as "Gershon Consulting".
// Only an all-Gershon recipient list gets the INTERNAL version (everything, sender "GC Talking Points":
// Gershon internal report senders start with "GC").
// The dashboard follows the same rule per signed-in user (isInternalUser / forViewer).

import { isOwner } from './_lib.js';

export const INTERNAL_DOMAINS = ['gershonconsulting.com', 'gershon.ai'];

// Number of this report in Gershon's report list; every subject starts with it.
export const REPORT_NUMBER = 21;

// Brief keys that are for Gershon only (see _render.js for the brief JSON).
// attention = "Needs your attention" (Streak / CRM data flags); the others are reserved for internal
// notes so the research step can add them without leaking.
// mirror = "Their words" (v1.20.0): Gershon's own call preparation, never sent to a client.
export const INTERNAL_SECTIONS = ['attention', 'mirror', 'internal', 'internal_notes', 'crm_flags', 'streak_flags'];

const SENDER = 'talkingpoints@gershon.ai';
export const FROM_INTERNAL = `GC Talking Points <${SENDER}>`;
export const FROM_CLIENT = `Gershon Consulting <${SENDER}>`;

export function isInternalEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  const domain = e.slice(e.lastIndexOf('@') + 1);
  return e.includes('@') && INTERNAL_DOMAINS.includes(domain);
}

export const audienceOf = (to) => (to.length && to.every(isInternalEmail) ? 'internal' : 'client');

// Signed-in dashboard user (row from currentUser()): internal only when the owner or a Gershon
// address. Members of a client (e.g. Valos) are never internal, even if they are client admins.
export const isInternalUser = (u) => !!u && (isOwner(u) || isInternalEmail(u.email));

// Copy of the brief without internal blocks.
export function clientSafe(data = {}) {
  const out = { ...data };
  for (const k of INTERNAL_SECTIONS) delete out[k];
  return out;
}

// What this signed-in user may see of a brief (no user = client, the safe default).
export const forViewer = (data, u) => (isInternalUser(u) ? data : clientSafe(data));

// Client name as shown in subjects: "#229 Altavia (Anne)" -> "Altavia", "Valos Srl" -> "Valos Srl".
export const clientLabel = (name) => {
  const n = String(name || '').replace(/^\s*#\d+\s*/, '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  // A slug-like name ("Finance-montreal", "finance-montreal") is shown as a company name ("Finance Montreal").
  // Names with a capital after the hyphen ("Coca-Cola") are real names and stay as they are.
  if (/^[A-Za-z0-9]+(-[a-z0-9]+)+$/.test(n)) return n.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return n;
};

// Gershon.AI subject standard (Olivier, 2026-12-01, "OK all"):
//   TOOL by Gershon.AI - CLIENT - What the email is about - Major elements (joined by " · ")
// CLIENT is always a company name (never a slug or a domain). Problems start Major elements with "⚠ ".
// No prefixes ([Held], [For review], TEST): they go in Major elements or the email body.
const cleanPart = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
export const gaSubject = (tool, client, what, elements = []) => {
  const els = (Array.isArray(elements) ? elements : [elements]).map(cleanPart).filter(Boolean).join(' · ');
  return [`${cleanPart(tool)} by Gershon.AI`, cleanPart(client) || 'Gershon Consulting', cleanPart(what), els].filter(Boolean).join(' - ');
};

// "December 2, 2026" -> "Dec 2" (short form used in Gershon subjects).
export const shortDate = (date) => cleanPart(date).replace(/^([A-Za-z]{3})[A-Za-z]*\.?/, '$1').replace(/,\s*\d{4}$/, '');

// Talking point subject, e.g.
// "Talking Points by Gershon.AI - Finance Montréal - Talking points Morningstar - Mark Rooman · Dec 2"
// flag: optional first Major element, ONLY for a real problem (starts with "⚠ "). Status text goes in the footer (withStatusFooter).
export const briefSubject = (clientName, company, name, date, { what, flag } = {}) =>
  gaSubject('Talking Points', clientLabel(clientName) || 'Gershon Consulting',
    what || (cleanPart(company) ? `Talking points ${cleanPart(company)}` : 'Talking points'),
    [flag, name || 'New lead', shortDate(date)]);

// Internal-only status text ("Held, not sent to client", "Test ...") lives in the email footer, not the subject.
export const withStatusFooter = (data, note) => ({
  ...data,
  footer: `${note} · ${data?.footer || 'Gershon Consulting · Talking Points'}`,
});

// Everything sendEmail needs except html/text rendering.
export function planBriefEmail(to, data) {
  const audience = audienceOf(to);
  return {
    audience,
    from: audience === 'internal' ? FROM_INTERNAL : FROM_CLIENT,
    data: audience === 'internal' ? data : clientSafe(data),
  };
}
