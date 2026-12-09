// Renders a brief (JSON) to email-safe HTML in the Gershon "Talking Points" format
// (modelled on "Talking Points : PEPperPRINT GmbH - Melisa Kellner - September 10, 2026").
// The same HTML is shown in the dashboard and sent by email.
//
// Brief JSON — every section is optional; empty sections are not rendered:
// {
//   header:     { company, person, role, when, location, chips:[{label, tone:'brand'|'warn'}],
//                 alert:{title, text}, source_line },
//   icp_grade:  { letter, headline, detail, provisional, basis, criteria:[{ criterion, must, status, evidence }] },
//   grade:      { letter, headline, detail, context },
//   snapshot:   [{ label, value, tone? }],
//   in_common:  { best_match:{ name, reason }, items:[ "…" ] },
//   lead_with:  [{ title, text, tone? }],
//   person:     { name, text },
//   company:    { text },
//   financials: { country, text },                 // only when public data exists
//   history:    { text },
//   mirror:     { key_words:[ "…" ], sentences:[{ quote, move, move_label, say }] }   // internal only (see _audience.js)
//   network:    { summary, items:[ "…" ], link:{ url, label } },                  // connections in common with the client user
//   posts:      [{ when, where, text, use }],                 // what the lead posted / shared recently
//   groups:     [{ name, members, note }],                    // LinkedIn groups
//   events:     see below; events_attended: [{ name, when, role, note }]
//   hooks:      [ "…" ],                                      // anything worth using during the call
//   social:     { rows:[{ channel, audience, recency, read, tone? }], note },
//   industry:   [{ title, text }],
//   talking_points: [ "…" ],
//   events:     [{ name, when_where, note, best? }],
//   attention:  [{ title, text }],
//   sources:    [{ used:true|false, text }],
//   footer:     "…"
// }
// Text fields accept a small subset of inline markup: **bold** and _italic_.

import { STATUS_MARK } from './_icp.js';

const C = {
  brand: '#FE1B04', ink: '#12232e', body: '#33475b', muted: '#6b7785', faint: '#8a97a5',
  chip: '#eef1f5', warn: '#b4690e', warnBg: '#fdf6ec', warnInk: '#5a4a2e', ok: '#1f7a4d', line: '#eaeef2',
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Safe inline formatting: escape first, then **bold**, _italic_, line breaks.
const fmt = (s) => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[\s(])_(.+?)_(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
  .replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');

const card = (inner, { border } = {}) =>
  `<div style="background:#ffffff;${border ? `border-left:5px solid ${border};` : ''}border-radius:4px;padding:20px 22px;margin-bottom:16px;box-shadow:0 1px 3px rgba(0,0,0,0.08);">${inner}</div>`;
const label = (t, color = C.muted) =>
  `<div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:${color};font-weight:700;margin-bottom:12px;">${esc(t)}</div>`;
const para = (t) => `<div style="font-size:13px;color:${C.body};line-height:1.7;">${fmt(t)}</div>`;
// A section of the agreed format with no data still shows, with a plain "not found" line (2026-11-23,
// AbelZeta: a brief that silently dropped half the format). Gaps are listed in d.gaps (see renderBrief).
const gap = (title, text, color = C.muted) =>
  card(`${label(title, color)}<div style="font-size:13px;color:${C.faint};line-height:1.6;font-style:italic;">${fmt(text)}</div>`);
const has = (v) => v && (Array.isArray(v) ? v.length : typeof v === 'object' ? Object.values(v).some(Boolean) : String(v).trim());

export function renderBrief(data = {}) {
  const d = { ...data, gaps: [] };
  const off = new Set(data.off || []);
  const out = [];
  const h = d.header || {};

  // 1. Header
  {
    const chips = (h.chips || []).map((c) =>
      `<span style="display:inline-block;background:${C.chip};color:${c.tone === 'warn' ? C.warn : C.brand};font-size:11px;font-weight:700;padding:4px 10px;border-radius:12px;margin:0 6px 4px 0;">${esc(c.label)}</span>`).join('');
    out.push(card(
      `<div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:${C.muted};font-weight:700;margin-bottom:8px;">Talking Points</div>
<div style="font-size:24px;font-weight:800;color:${C.ink};line-height:1.2;margin-bottom:4px;">${esc(h.company)}</div>
<div style="font-size:15px;color:${C.body};margin-bottom:12px;">${esc(h.person)}${h.role ? ` — ${esc(h.role)}` : ''}</div>
${h.when ? `<div style="font-size:14px;color:${C.ink};font-weight:600;">${esc(h.when)}</div>` : ''}
${h.location ? `<div style="font-size:13px;color:#5a6c7d;margin-top:3px;">${esc(h.location)}</div>` : ''}
${chips ? `<div style="margin-top:12px;">${chips}</div>` : ''}
${has(h.alert) ? `<div style="margin-top:14px;padding:10px 12px;background:${C.warnBg};border-left:3px solid ${C.warn};font-size:13px;color:${C.warnInk};line-height:1.5;"><strong style="color:${C.warn};">${esc(h.alert.title)}</strong> ${fmt(h.alert.text)}</div>` : ''}
${h.source_line ? `<div style="margin-top:10px;font-size:12px;color:${C.muted};">${fmt(h.source_line)}</div>` : ''}`,
      { border: C.brand }));
  }

  // 1b. ICP Match Grade — the first thing after the header (Olivier, 2026-11-26: "This is the priority").
  if (d.icp_grade && d.icp_grade.letter) {
    const g = d.icp_grade;
    const markColor = { met: C.ok, partial: C.warn, missed: C.brand, unknown: C.faint };
    const crit = (g.criteria || []).map((c) =>
      `<tr><td style="padding:6px 8px;border-bottom:1px solid ${C.line};width:22px;text-align:center;font-weight:800;color:${markColor[c.status] || C.faint};">${STATUS_MARK[c.status] || '?'}</td>
<td style="padding:6px 8px;border-bottom:1px solid ${C.line};font-weight:700;color:${C.ink};vertical-align:top;">${esc(c.criterion)}${c.must ? ` <span style="font-size:10px;color:${C.brand};font-weight:700;">MUST</span>` : ''}</td>
<td style="padding:6px 8px;border-bottom:1px solid ${C.line};vertical-align:top;">${fmt(c.evidence)}</td></tr>`).join('');
    out.push(card(`${label('ICP Match Grade', C.brand)}
<table cellpadding="0" cellspacing="0" border="0" style="width:100%;"><tr>
<td style="width:78px;vertical-align:top;"><div style="background:${C.brand};border-radius:8px;text-align:center;padding:12px 0;"><span style="font-size:38px;font-weight:800;color:#ffffff;line-height:1;">${esc(g.letter)}${g.provisional ? '*' : ''}</span></div></td>
<td style="padding-left:16px;vertical-align:top;">
<div style="font-size:15px;font-weight:700;color:${C.ink};line-height:1.4;margin-bottom:8px;">${fmt(g.headline)}</div>
${g.detail ? `<div style="font-size:13px;color:${C.body};line-height:1.6;">${fmt(g.detail)}</div>` : ''}
</td></tr></table>
${crit ? `<table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:12px;color:${C.body};margin-top:14px;">${crit}</table>` : ''}
<div style="font-size:11px;color:${C.faint};margin-top:10px;font-style:italic;line-height:1.5;">How well this lead fits your Ideal Customer Profile. ✓ met · ◐ partly · ✗ missed · ? not verified. A+/A strong match · B partial · C weak · D outside the ICP (a missed must-have caps the grade at C−).${g.provisional ? ' * provisional: most criteria could not be verified.' : ''}${g.basis === 'verdict' ? ' Graded from the overall verdict.' : ''}</div>`, { border: C.brand }));
  } else { out.push(gap('ICP Match Grade', 'Not graded: no Ideal Customer Profile on file for this client, or the lead could not be judged against it.', C.brand)); d.gaps.push('icp_grade'); }

  // 2. Social network effectiveness grade
  if (has(d.grade)) {
    const g = d.grade;
    out.push(card(`${label('Social Network Effectiveness Grade')}
<table cellpadding="0" cellspacing="0" border="0" style="width:100%;"><tr>
<td style="width:78px;vertical-align:top;"><div style="background:${C.chip};border-radius:8px;text-align:center;padding:12px 0;"><span style="font-size:38px;font-weight:800;color:${C.brand};line-height:1;">${esc(g.letter)}</span></div></td>
<td style="padding-left:16px;vertical-align:top;">
<div style="font-size:15px;font-weight:700;color:${C.ink};line-height:1.4;margin-bottom:8px;">${fmt(g.headline)}</div>
${g.detail ? `<div style="font-size:13px;color:${C.body};line-height:1.6;">${fmt(g.detail)}</div>` : ''}
<div style="font-size:11px;color:${C.faint};margin-top:10px;font-style:italic;line-height:1.5;">Scale: A+ six-figure audiences across several networks with constant publishing · A/A− strong on the networks that matter for the sector · B+/B/B− one standout channel or modest reach across several · C+/C/C− small audiences, sporadic or stale · D little or no meaningful presence.${g.context ? ` ${esc(g.context)}` : ''}</div>
</td></tr></table>`));
  } else if (!off.has('@@')) { out.push(gap('Social Network Effectiveness Grade', "Not rated yet: the lead company's LinkedIn and social audiences were not checked.")); (d.gaps ||= []).push('grade'); }

  // 3. Snapshot
  if (has(d.snapshot)) {
    const rows = d.snapshot.map((r) =>
      `<tr><td style="padding:5px 0;width:130px;color:${C.muted};font-weight:600;vertical-align:top;">${esc(r.label)}</td><td style="padding:5px 0;${r.tone === 'warn' ? `color:${C.warn};font-weight:700;` : ''}">${fmt(r.value)}</td></tr>`).join('');
    out.push(card(`${label('Snapshot')}<table cellpadding="0" cellspacing="0" border="0" style="width:100%;font-size:13px;color:${C.body};line-height:1.6;">${rows}</table>`));
  }

  // 5. Lead with this
  if (has(d.lead_with)) {
    out.push(card(`${label('Lead with this', C.brand)}${d.lead_with.map((p, i, a) =>
      `<div style="${i < a.length - 1 ? 'margin-bottom:14px;' : ''}padding-left:14px;border-left:3px solid ${p.tone === 'warn' ? C.warn : C.brand};">
<div style="font-size:14px;font-weight:700;color:${C.ink};margin-bottom:4px;">${i + 1}. ${fmt(p.title)}</div>
<div style="font-size:13px;color:${C.body};line-height:1.6;">${fmt(p.text)}</div></div>`).join('')}`));
  } else if (!off.has('lead_with')) { out.push(gap('Lead with this', 'No angle found yet: research the company before the call.')); d.gaps.push('lead_with'); }

  // 6–9. Prose sections
  if (has(d.person)) out.push(card(`${label(`The person${d.person.name ? ` — ${d.person.name}` : ''}`)}${para(d.person.text)}`)); else if (!off.has('person')) { out.push(gap('The person', 'Nothing public found beyond the job title: check their LinkedIn profile before the call.')); d.gaps.push('person'); }
  // 6b. What you have in common (client version) — after the person (v1.16.0, Ansana order)
  if (has(d.in_common)) {
    const ic = d.in_common;
    out.push(card(`${label('What you have in common', C.brand)}
${has(ic.best_match) ? `<div style="font-size:14px;font-weight:700;color:${C.ink};margin-bottom:10px;">Best placed to reach out: ${esc(ic.best_match.name)}</div>${ic.best_match.reason ? `<div style="font-size:13px;color:${C.body};line-height:1.6;margin:-6px 0 12px;">${fmt(ic.best_match.reason)}</div>` : ''}` : ''}
${(ic.items || []).map((t) => `<div style="font-size:13px;color:${C.body};line-height:1.6;margin-bottom:8px;padding-left:14px;border-left:3px solid ${C.brand};">${fmt(t)}</div>`).join('')}`));
  } else if (!off.has('in_common')) { out.push(gap('What you have in common', 'No overlap found yet between your team and this lead.')); d.gaps.push('in_common'); }

  if (has(d.company)) out.push(card(`${label('The company')}${para(d.company.text)}`)); else if (!off.has('company')) { out.push(gap('The company', 'No company description found: check their website before the call.')); d.gaps.push('company'); }
  if (has(d.financials) && d.financials.text) out.push(card(`${label(`Financials & ownership${d.financials.country ? ` (${d.financials.country})` : ''}`)}${para(d.financials.text)}`)); else if (!off.has('financials')) { out.push(gap('Financials & ownership', 'No public financials found.')); d.gaps.push('financials'); }
  if (has(d.history)) out.push(card(`${label('Previous conversation')}${para(d.history.text)}`)); else if (!off.has('history')) { out.push(gap('Previous conversation', 'No previous conversation logged in Streak.')); d.gaps.push('history'); }

  // 9a. Their words (v1.20.0) — internal only; no card when there is nothing to mirror.
  if (has(d.mirror) && (has(d.mirror.key_words) || has(d.mirror.sentences))) {
    const m = d.mirror;
    const kw = (m.key_words || []).map((w) => `<span style="display:inline-block;background:${C.chip};color:${C.ink};font-size:12px;font-weight:700;padding:4px 10px;border-radius:12px;margin:0 6px 6px 0;">${esc(w)}</span>`).join('');
    const rows = (m.sentences || []).map((s, i, a) =>
      `<div style="${i < a.length - 1 ? `padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid ${C.line};` : ''}">
<div style="font-size:13px;color:${C.ink};line-height:1.6;font-style:italic;padding-left:14px;border-left:3px solid ${C.brand};">“${esc(s.quote)}”</div>
<div style="font-size:13px;color:${C.body};line-height:1.6;margin-top:6px;"><strong style="color:${C.brand};">${esc(s.move_label || 'Mirror')}:</strong> ${fmt(s.say)}</div></div>`).join('');
    out.push(card(`${label('Their words — mirror them', C.brand)}${kw ? `<div style="margin-bottom:${rows ? '14' : '0'}px;">${kw}</div>` : ''}${rows}
<div style="font-size:11px;color:${C.faint};margin-top:10px;font-style:italic;line-height:1.5;">Copied word for word from the previous conversation logged in Streak. Repeat their words, then stay silent.</div>`, { border: C.brand }));
  }

  // v1.16.0: the research engine cannot read signed-in LinkedIn data. When none of the four LinkedIn
  // sections has data, one line says so instead of four "not checked" cards.
  const liKeys = ['network', 'posts', 'groups', 'events_attended'];
  const liFold = d.engine === 'research-v2' && !has(d.posts) && !has(d.groups) && !has(d.events_attended) && !(has(d.network) && has(d.network.items));
  if (liFold) {
    const link = d.network?.link?.url ? `<div style="margin-top:10px;"><a href="${esc(d.network.link.url)}" target="_blank" rel="noopener" style="display:inline-block;background:${C.brand};color:#fff;text-decoration:none;font-size:13px;font-weight:700;padding:8px 14px;border-radius:8px;">${esc(d.network.link.label || 'Open the LinkedIn profile')}</a></div>` : '';
    if (!liKeys.every((k) => off.has(k))) out.push(card(`${label('Network, posts & groups (LinkedIn)')}<div style="font-size:13px;color:${C.faint};line-height:1.6;font-style:italic;">Mutual connections, recent posts, groups and past events need a signed-in LinkedIn session — check them before the call.</div>${link}`));
  }
  // 9b. Network in common
  if (liFold) { /* folded above */ } else if (has(d.network)) {
    out.push(card(`${label('Network in common', C.brand)}${d.network.summary ? `<div style="font-size:14px;font-weight:700;color:${C.ink};margin-bottom:10px;line-height:1.5;">${fmt(d.network.summary)}</div>` : ''}
${(d.network.items || []).map((t) => `<div style="font-size:13px;color:${C.body};line-height:1.6;margin-bottom:6px;">• ${fmt(t)}</div>`).join('')}${d.network.link?.url ? `<div style="margin-top:10px;"><a href="${esc(d.network.link.url)}" target="_blank" rel="noopener" style="display:inline-block;background:${C.brand};color:#fff;text-decoration:none;font-size:13px;font-weight:700;padding:8px 14px;border-radius:8px;">${esc(d.network.link.label || 'See your mutual connections on LinkedIn')}</a></div>` : ''}`));
  } else if (!off.has('network')) { out.push(gap('Network in common', 'Check your mutual connections on LinkedIn before reaching out.')); d.gaps.push('network'); }

  // 9c. What they posted
  if (liFold) { /* folded */ } else if (has(d.posts)) {
    out.push(card(`${label('What they posted recently')}${d.posts.map((p, i, a) =>
      `<div style="${i < a.length - 1 ? `padding-bottom:12px;margin-bottom:12px;border-bottom:1px solid ${C.line};` : ''}">
<div style="font-size:11px;color:${C.muted};font-weight:700;letter-spacing:.4px;margin-bottom:4px;">${esc(p.when || '')}${p.where ? ` · ${esc(p.where)}` : ''}</div>
<div style="font-size:13px;color:${C.body};line-height:1.6;">${fmt(p.text)}</div>
${p.use ? `<div style="font-size:12px;color:${C.brand};margin-top:6px;line-height:1.5;"><strong>Use it:</strong> ${fmt(p.use)}</div>` : ''}</div>`).join('')}`));
  } else if (!off.has('posts')) { out.push(gap('What they posted recently', 'Recent posts not checked.')); d.gaps.push('posts'); }

  // 9d. Groups and events attended
  if (liFold) { /* folded */ } else if (has(d.groups)) {
    out.push(card(`${label('LinkedIn groups')}<div style="font-size:13px;color:${C.body};line-height:1.8;">${d.groups.map((g) =>
      `<strong>${esc(g.name)}</strong>${g.members ? ` <span style="color:${C.faint};">(${esc(g.members)} members)</span>` : ''}${g.note ? ` — ${fmt(g.note)}` : ''}`).join('<br>')}</div>`));
  } else if (!off.has('groups')) { out.push(gap('LinkedIn groups', 'LinkedIn groups not checked.')); d.gaps.push('groups'); }
  if (liFold) { /* folded */ } else if (has(d.events_attended)) {
    out.push(card(`${label('Events they attended or spoke at')}<div style="font-size:13px;color:${C.body};line-height:1.8;">${d.events_attended.map((e) =>
      `<strong>${esc(e.name)}</strong>${e.when ? ` — ${esc(e.when)}` : ''}${e.role ? ` · <span style="color:${C.brand};font-weight:700;">${esc(e.role)}</span>` : ''}${e.note ? `<br><span style="color:${C.muted};">${fmt(e.note)}</span>` : ''}`).join('<br>')}</div>`));
  } else if (!off.has('events_attended')) { out.push(gap('Events they attended or spoke at', 'Past events not checked.')); d.gaps.push('events_attended'); }

  // 9e. Worth using in the call
  if (has(d.hooks)) {
    out.push(card(`${label('Worth using in the call', C.brand)}${d.hooks.map((t) => `<div style="font-size:13px;color:${C.body};line-height:1.6;margin-bottom:8px;padding-left:14px;border-left:3px solid ${C.brand};">${fmt(t)}</div>`).join('')}`, { border: C.brand }));
  } else if (!off.has('hooks')) { out.push(gap('Worth using in the call', 'Nothing specific found yet.')); d.gaps.push('hooks'); }

  // 10. LinkedIn & social intelligence
  if (has(d.social) && has(d.social.rows)) {
    const th = (t) => `<th align="left" style="padding:8px 8px;font-weight:700;color:${C.ink};border-bottom:1px solid #d9dfe6;">${t}</th>`;
    const td = (t, warn) => `<td style="padding:8px;border-bottom:1px solid ${C.line};vertical-align:top;">${warn ? `<span style="color:${C.warn};font-weight:700;">${fmt(t)}</span>` : fmt(t)}</td>`;
    out.push(card(`${label('LinkedIn & social intelligence')}
<table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:12px;color:${C.body};">
<tr style="background:${C.chip};">${th('Channel')}${th('Audience')}${th('Volume / recency')}${th('Read')}</tr>
${d.social.rows.map((r) => `<tr><td style="padding:8px;border-bottom:1px solid ${C.line};vertical-align:top;"><strong>${esc(r.channel)}</strong></td>${td(r.audience)}${td(r.recency, r.tone === 'warn')}${td(r.read)}</tr>`).join('')}
</table>${d.social.note ? `<div style="font-size:12px;color:#5a6c7d;line-height:1.6;margin-top:12px;">${fmt(d.social.note)}</div>` : ''}`));
  } else if (!off.has('social')) { out.push(gap('LinkedIn & social intelligence', 'No social channels found for this company.')); d.gaps.push('social'); }

  // 11. Industry pulse
  if (has(d.industry)) {
    out.push(card(`${label('Industry pulse')}${d.industry.map((s, i, a) =>
      `<div style="font-size:13px;font-weight:700;color:${C.ink};margin-bottom:5px;">${fmt(s.title)}</div><div style="font-size:13px;color:${C.body};line-height:1.7;${i < a.length - 1 ? 'margin-bottom:14px;' : ''}">${fmt(s.text)}</div>`).join('')}`));
  } else if (!off.has('industry')) { out.push(gap('Industry pulse', 'No industry notes yet.')); d.gaps.push('industry'); }

  // 12. Talking points
  if (has(d.talking_points)) {
    out.push(card(`${label('Suggested talking points & questions', C.brand)}<div style="font-size:13px;color:${C.body};line-height:1.9;">${d.talking_points.map((t) => `• ${fmt(t)}`).join('<br>')}</div>`));
  } else if (!off.has('talking_points')) { out.push(gap('Suggested talking points & questions', 'No questions prepared yet.')); d.gaps.push('talking_points'); }

  // 13. Events
  if (has(d.events)) {
    out.push(card(`${label(`Next important ${d.events_market || 'US'} events`)}<div style="font-size:13px;color:${C.body};line-height:1.8;">${d.events.map((e) =>
      `<strong>${esc(e.name)}</strong>${e.when_where ? ` — ${esc(e.when_where)}` : ''}${e.best ? ` · <span style="color:${C.brand};font-weight:700;">best fit</span>` : ''}${e.note ? ` ${fmt(e.note)}` : ''}`).join('<br>')}</div>`));
  } else if (!off.has('events')) { out.push(gap(`Next important ${d.events_market || 'US'} events`, `No ${d.events_market || 'US'} event identified yet.`)); d.gaps.push('events'); }

  // 14. Needs your attention
  if (has(d.attention)) {
    out.push(card(`${label('Needs your attention', C.warn)}<div style="font-size:13px;color:${C.body};line-height:1.8;">${d.attention.map((a, i) =>
      `<strong>${i + 1}. ${fmt(a.title)}</strong>${a.text ? ` ${fmt(a.text)}` : ''}`).join('<br>')}</div>`, { border: C.warn }));
  }

  // 15. Sources
  if (has(d.sources) || d.footer) {
    out.push(`<div style="background:#ffffff;border-radius:4px;padding:16px 22px;box-shadow:0 1px 3px rgba(0,0,0,0.08);">
${label('Sources')}<div style="font-size:12px;color:${C.body};line-height:1.9;">${(d.sources || []).map((s) =>
      s.used ? `<span style="color:${C.ok};font-weight:700;">✓</span> &nbsp;${fmt(s.text)}` : `<span style="color:${C.faint};">○</span> &nbsp;<span style="color:${C.faint};">${fmt(s.text)}</span>`).join('<br>')}</div>
<div style="font-size:11px;color:${C.faint};margin-top:12px;border-top:1px solid ${C.line};padding-top:10px;">${esc(d.footer || 'Gershon Consulting · Talking Points')}</div></div>`);
  }

  return `<div style="margin:0;padding:20px 12px;background:#f4f6f8;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;"><div style="max-width:680px;margin:0 auto;">${out.join('\n')}</div></div>`;
}

// Plain-text version for the email's text part.
export function renderBriefText(d = {}) {
  const h = d.header || {};
  const lines = [`TALKING POINTS — ${h.company || ''}`, `${h.person || ''}${h.role ? `, ${h.role}` : ''}`];
  if (d.icp_grade?.letter) lines.push('', `ICP MATCH GRADE: ${d.icp_grade.letter}${d.icp_grade.provisional ? '*' : ''} — ${d.icp_grade.headline || ''}`, ...(d.icp_grade.criteria || []).map((c) => `  ${STATUS_MARK[c.status] || '?'} ${c.criterion}${c.must ? ' (must)' : ''}: ${c.evidence || ''}`));
  if (h.alert?.title) lines.push(`${h.alert.title} ${h.alert.text || ''}`);
  if (d.in_common?.best_match?.name) lines.push('', `BEST PLACED TO REACH OUT: ${d.in_common.best_match.name}`);
  if (d.in_common?.items?.length) lines.push('', 'WHAT YOU HAVE IN COMMON', ...d.in_common.items.map((t) => `- ${t}`));
  if (d.lead_with?.length) lines.push('', 'LEAD WITH THIS', ...d.lead_with.map((p, i) => `${i + 1}. ${p.title} ${p.text}`));
  if (d.person?.text) lines.push('', `THE PERSON — ${d.person.name || ''}`, d.person.text);
  if (d.company?.text) lines.push('', 'THE COMPANY', d.company.text);
  if (d.history?.text) lines.push('', 'PREVIOUS CONVERSATION', d.history.text);
  if (d.mirror?.key_words?.length) lines.push('', 'THEIR WORDS', d.mirror.key_words.join(' · '));
  if (d.mirror?.sentences?.length) lines.push(...(d.mirror.key_words?.length ? [] : ['', 'THEIR WORDS']), ...d.mirror.sentences.map((s) => `"${s.quote}" -> ${s.move_label || 'Mirror'}: ${s.say}`));
  if (d.hooks?.length) lines.push('', 'WORTH USING IN THE CALL', ...d.hooks.map((t) => `- ${t}`));
  if (d.talking_points?.length) lines.push('', 'KEY QUESTIONS', ...d.talking_points.map((t) => `- ${t}`));
  if (d.events?.length) lines.push('', `NEXT IMPORTANT ${(d.events_market || 'US').toUpperCase()} EVENTS`, ...d.events.map((e) => `- ${e.name}${e.when_where ? ` — ${e.when_where}` : ''}`));
  if (d.attention?.length) lines.push('', 'NEEDS YOUR ATTENTION', ...d.attention.map((a, i) => `${i + 1}. ${a.title} ${a.text || ''}`));
  return lines.join('\n').replace(/\*\*|(^|\s)_|_(\s|$)/g, '$1$2');
}
