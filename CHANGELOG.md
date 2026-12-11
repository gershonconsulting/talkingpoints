## 1.23.0 — 2026-12-11

- AI connections now belong to each individual member, configured and tested in their own Settings. Personal OpenAI keys are encrypted and used only for requests attributed to that person; scheduled work uses Workers AI. Collective deployment and Admin credentials are ignored.
- External AI access keys are created/listed/revoked in personal Settings and remain scoped to the issuing member and campaign. Old collective access keys are retired.
- Regression coverage checks teammate isolation, request attribution, no personal charges for scheduled work, revocation, expiry, and client visibility.

## 1.22.2 — 2026-12-11

- Save Calendar shows a persistent green check and “Calendar saved” after success, a Saving state while waiting, and an inline error on failure. Changing the selection shows Unsaved changes.

## 1.22.1 — 2026-12-11

- Settings: Connect Google, calendar selection, reconnect/disconnect and daily check status.
- Daily server checks create saved TalkingPoints for new red/Basil meetings in the next 90 days, including prospects without a Streak box. View them on Leads.
- Paginated Calendar reads, daily leases, duplicate prevention and research retries. This scheduled meeting flow saves briefs without automatic email; the legacy internal email endpoint remains available manually.
- Setup: GOOGLE-CALENDAR.md. Validation: eight Calendar regression tests plus the existing suite.

## 1.22.0 — 2026-12-11

- Owner-only OpenAI configuration with a live model test before encrypted storage; existing deployment secrets override saved settings. Researched and quick talking points use the saved connection, with existing AI fallbacks.
- Client-scoped read-only API for external AI analysis: ready briefs and company/ICP context, with expiring, revocable access keys stored as hashes. Internal sections and disabled template sections are excluded.
- Admin connection/key controls, public OpenAPI specification, setup guide, and credential/authorization/isolation/pagination tests. Deployment and owner configuration are still required to activate.

## 1.21.1 — 2026-12-11
- Meeting talking points follow Olivier's calendar colours (2026-12-11: "Talking points is for Red closing and Basil Opening meetings! Not blue!"): RED (colorId 11) = closing, BASIL green (colorId 10) = opening. Blue no longer gets a talking point. Cause of the missed Bio-Gram Diagnostics call (Basil) on Dec 11.
- Version files now match the release (1.21.0 shipped with 1.20.0 still shown).
- Tests: test/prospect_meetings.test.mjs (Basil accepted, blue refused).

## 1.21.0 — 2026-12-11
- Prospect meeting talking points built by the app from the hourly cron (functions/_prospect_meetings.js), emailed to Olivier only.

## 1.20.0 — 2026-12-09
- "Their words — mirror them" (Chris Voss mirroring, Olivier 2026-12-09): internal talking points now carry the prospect's own key words and up to 5 sentences from the previous conversation, each with what to say back (mirror, label or calibrated question). Card sits after "Previous conversation".
- Nothing is kept unless it is literally in what the app read from Streak (box comments, box notes, call logs / meeting notes): a reworded quote is dropped (functions/_engine.js buildMirror).
- Internal only: `mirror` is in INTERNAL_SECTIONS, so no client email or client dashboard view shows it.
- Call logs / meeting notes of the box are now read into the conversation (optional call, never blocks a talking point).
- Tests: test/mirror.test.mjs (96 tests total).

## 1.19.0 — 2026-12-07
- POST /api/matrix-stats: Talking Points status for the weekly platform status report.

## 1.17.0 — 2026-11-26
- OpenAI writer (functions/_openai.js): when the OPENAI_API_KEY secret is set on the Pages project, talking points (engine + quick talking points) are written by OpenAI first (gpt-5, then gpt-4.1; override with the OPENAI_MODEL variable). Workers AI stays as the automatic fallback if OpenAI fails or the key is removed. The model used is recorded as openai/<model>.
- Key added by Olivier in Cloudflare → gershon-talkingpoints → Settings → Variables and secrets (Secret, Production).
- Tests: test/openai.test.mjs (66 tests total).

## 1.18.0 — 2026-12-02
- Hourly run split into one short call per client and step (it timed out and built/sent nothing since Nov 30).

## 1.17.1 — 2026-11-26
- Events follow the client's market: a Canada-focused ICP (Altavia) gets Canadian trade shows and a Canada events search; US clients unchanged. Card title "Next important Canada events". Cause: Altavia / Kawartha Dairy / Lou Russo talking point (graded D by Olivier) listed NRF/FMI then Anaheim/NY/Chicago shows for an Ontario dairy. Tests: test/events_market.test.mjs.

## 1.16.1 — 2026-11-26
- Live engine test on Phytokana and Ansana: search results that do not name the company are dropped (keyless Bing returned Microsoft pages as "news"); snapshot rows split when the model collapses them; SEC Form D lookup retries with the first word and reports its status; 2 events searches (conference / trade show 2027) keeping only dated results; industry pulse = home market + US; research diagnostics in research_stats.

## 1.16.0 — 2026-11-26
- Research engine rebuild after the Phytokana talking point (Nov 25, to Julien): no grade, no financials, no research, Gershon boilerplate as "Lead with this", invented "$100 million from 1,000 accounts" (Olivier: "Rebuild everything. Our structure is fundamental to follow. Grade and research are important.").
- New research pass (functions/_research.js) before writing: web search on the company and the person, news of the last 12 months, social audit with follower counts per channel, GLEIF legal entity / parent (worldwide), SEC EDGAR Form D raises, US events search for the sector. Search uses Tavily or Brave when TAVILY_API_KEY / BRAVE_API_KEY is set, else keyless DuckDuckGo / Bing.
- Social Network Effectiveness Grade always present, computed from the follower counts on the published scale (provisional * when counts could not be read). Never "Not rated".
- New writer (functions/_engine.js): strongest Workers AI model first (gpt-oss-120b, then Llama 4 Scout, then Llama 3.3 70B); Ansana structure (context alert, snapshot, 3 prospect-specific angles, person, company, financials + registries, previous conversation as said / proposed / open items, social table with counts, industry pulse, 7-9 questions, dated US events, needs your attention, real sources with URLs).
- Number check: any sentence with a figure not found in the research, website, Streak or knowledge base is removed and listed under Needs your attention. Generic angles that do not name a fact about the prospect are dropped.
- Quality gate (held for Olivier, never sent): grade, 3 prospect-specific angles, 6+ questions, outside research (3+ facts), 2+ US events, industry pulse, person, website, ICP verdict.
- Format: "What you have in common" moves after the person (Ansana order); the four signed-in LinkedIn sections fold into one line when empty.
- Automatic sends stay paused (AUTO_SEND_PAUSED, PR #43) until Olivier approves the new output. Builds per hourly run: 3 (was 8).
- POST /api/cron/engine-test + .github/workflows/engine-test.yml: build talking points for real leads without saving or sending (optional test email to Olivier only).
- Tests: test/research_engine.test.mjs (36 tests total).

## 1.15.0 — 2026-11-23
- Engine fix after the AbelZeta brief (Meteor Biotech) went out off-format (Olivier: "OK fix engine").
- Lead website: found from the Streak website field, every contact's work email, emails/links in the Streak conversation (never the client's or Gershon's own), then the company name as a .com, kept only if the page names the company. No more "Website: AbelZeta".
- Format: every section of the agreed format always shows (grade, person, company, financials, network, posts, groups, events attended, social, industry, questions, US events) with a "not found" line when empty; sections switched off in Settings stay off. One Website line in the Snapshot. AI now adds 2-3 recurring US events.
- Quality check: an AI talking point without the lead's website, without an ICP verdict, or whose person section is only a job title is held — emailed once to Olivier for review ([Held — not sent to client]), never to the client team. Enforced in emailBrief, so every automatic send path follows it.
- Admin rebuild: { box_key, force: true } rebuilds a lead already sent.
- Tests: test/format_and_website.test.mjs.

## 1.14.1 — 2026-11-20
- Admin: POST /api/admin/send-now runs the send step immediately (GitHub hourly schedule runs late).

## 1.14.0 — 2026-11-20
- Talking points engine (Cloudflare AI): uses the client knowledge base in every section, reads the Streak conversation (box comments), adds history, industry, LinkedIn link; 3 angles tied to concrete offer/proof points, 6 specific questions.
- Quality check: an AI talking point that is too light is not sent automatically.
- Admin: POST /api/admin/rebuild { client } rebuilds unsent talking points with the engine.
- Automatic sends held (AUTO_SEND_PAUSED) until the rebuild is done.

# Talking Points — versions

Shown in the app sidebar, the Admin page and the home page footer. Bump on every release.

- **v1.13.0** (2026-11-19; merged with main 2026-11-20) — Same-day talking points with Cloudflare AI (Olivier: "We need to use Cloudflare AI for that using the format we created"). Every hourly run, each new Streak lead (created since the same-day start; Gershon's own pipelines: "Scheduled" only) without a talking point gets one built by Workers AI in the brief format (functions/_auto.js): Streak record (stage, contact, notes) + the lead company's website (from the contact's work email) + registry financials + the client's company, ICP and team. Saved as ready; a researched brief published later replaces it. Sending: every hourly run from 4 PM New York time (Fridays from 7 AM) emails the new leads not sent yet to the client's whole team — never twice (send_log, "same-day run"). Clients without an ICP get nothing. At most 8 AI talking points per hourly run. Safety defaults (review, 2026-11-20): no same-day sends on Saturday/Sunday New York time (NO_WEEKEND_SENDS) and no backlog — the first run only considers leads created in the last 24h (FIRST_RUN_LOOKBACK_HOURS, start stored once as SAME_DAY_STARTED_AT); Friday sends of researched briefs keep their 14-day rule. Builds on v1.12.5's buildAutoBrief (test mode kept) and v1.12.6 naming. Tests: test/auto_brief.test.mjs, test/same_day_window.test.mjs.
- **v1.12.6** (2026-11-20) — Naming: page titles and product footers read "Talking Points by Gershon.AI" (footer: "Talking Points by Gershon.AI · v<version>"). Legal lines (© Gershon Consulting LLC, privacy/terms text) unchanged. Client emails and brief rendering untouched.
- **v1.12.5** (2026-11-19) — Test of the Cloudflare AI talking point for a Streak lead (owner only): POST /api/admin/auto-test { client, box_key } builds it from the Streak record + lead website + financials + client ICP/team (functions/_auto.js) without saving anything, and emails it only to olivier@gershonconsulting.com. No change to what clients receive.
- **v1.12.4** (2026-11-18) — The internal Friday report to report@gershonconsulting.com goes out at most once per date (idempotency key), so a repeated hourly run no longer resends it. Version sync: html ?v= cache-busters and footer text brought to 1.12.4 (`node scripts/version.mjs sync`).
- **v1.12.3** (2026-11-16) — Fix: the footer showed v1.12.1 while /version.txt said 1.12.2. VERSION is now the single source: `node scripts/version.mjs sync` rewrites every copy (version.txt, APP_VERSION, functions/_lib.js, ?v= cache-busters, footer text) and `node scripts/version.mjs check` fails if any copy differs. The footers (home, app sidebar, admin) also read /version.txt at load via public/version.js, so they show the deployed version. (v1.12.2, 2026-11-15: stale colour comment removed from unified-theme.css, no visual change.)
- **v1.12.1** (2026-11-14; replaces #6) — Security: the dashboard no longer shows internal blocks (“Needs your attention”, CRM/Streak flags, internal notes) to client users — `GET /api/leads/:box` returns `data` and `html` through `forViewer()` (functions/_audience.js); `/api/me` exposes `is_internal` (owner or a gershonconsulting.com / gershon.ai address); the Settings switch for that block is hidden for client users. Same rule as the v1.5.4 client-safe emails.
- **v1.12.0** (2026-11-07, renumbered 2026-11-14 to follow v1.11.2) — Unified Gershon design (rebuilt from #18 on v1.9.3): public/unified-theme.css on every page (brand red #FE1B04 (dark #d11200), white 240px sidebar with red active pill, 12px cards, #1d1d1f text, #e5e7eb borders, red buttons/focus rings), menu icons (incl. the owner's Admin item in Admin view), red sign-in button and logo, phone menu; Admin tables scroll inside their box on a phone. The v1.9.2 User view / Admin view switch is unchanged (switch, banner and red edge now follow the theme red).
- **v1.11.2** (2026-11-13, renumbered from v1.11.1 on 2026-11-14 after main reached v1.11.1) — Fridays all day: from 7 AM New York time every hourly run sends the researched new leads not sent yet (no duplicate, send_log), so a talking point researched during the day still goes out that Friday. The report to report@gershonconsulting.com goes out at the end of the day (first run from 6 PM NY, or Saturday as a fallback) and covers the whole Friday.
- **v1.11.1** (2026-11-13) — Fix: restore the email subject Olivier set on Nov 3, lost in later merges, without “[21]”: “Talking Points by Gershon.ai : Client - Lead company - Lead - Date” (client name without #number or (person)). Applies to Friday, daily, meeting, manual and quick talking-point emails.
- **v1.11.0** (2026-11-13) — Friday run widened: EVERY new lead in a client's Streak pipeline (created in the last 14 days, not only the newest 5) gets its researched talking point on Friday, never twice. Talking points now go to the client's whole team: Settings recipients + logins + the client's “send report” list in client.gershon.ai (v3:settings.clientEmails, by client number). Gershon's own pipelines keep the “Scheduled” rule.
- **v1.10.0** (2026-11-12) — New talking point on the fly: sidebar → “New talking point”, paste a company website or a professional email (personal mailboxes like Gmail are refused). The app reads the public website (home + about/team/contact pages) and Cloudflare Workers AI (Llama 3.3 70B) writes the talking point against the campaign's company, ICP and team: ICP fit verdict, snapshot, the company, the person (from the email), lead with this, call hooks, social channels linked from the site, questions, needs-your-attention. Labelled “Quick — AI from website/email”; saved per campaign (table quick_briefs) with Download PDF/HTML, Send by email (same client/internal rules and send log) and Delete. Never in the Leads list, the daily run or the Friday run. Limit 40 a day per campaign.
- **v1.9.4** (2026-11-11) — Friday report: once the Friday run is done, one email goes to report@gershonconsulting.com — “Talking Points Report — <date> (Friday run)” — with the number of talking points sent per client (from the send log), the leads, recipients, leads already sent earlier, research needed, and clients skipped (no ICP / no recipients). Sent once per Friday. Owner: GET /api/admin/friday-report?day=YYYY-MM-DD previews a Friday's report, POST resends it.
- **v1.9.3** (2026-11-05) — Friday talking points: every Friday (first hourly run after 7 AM New York time) each client's 5 newest Streak leads get their researched talking point emailed to the client's recipients — never twice for the same lead (any earlier send counts), and never for a client whose ICP is not set. Gershon's own pipelines keep the “Scheduled” rule. Admin → “Friday talking points” shows, per client, the 5 newest leads: ✅ sent, 📨 goes out Friday, ❌ research needed. Owner-only POST /api/admin/briefs publishes a researched talking point from the browser (checks the lead is in that client's pipeline, never emails). Fix: the empty duplicate “#229 Altavia (Anne)” (slug altavia) no longer comes back — it was re-created from seed.sql on every cold start; Anne's real campaign is altavia-anne. Fix: app.js APP_VERSION matched to version.txt (a mismatch made open tabs reload in a loop).
- **v1.9.0** (2026-11-03) — Admin → Dashboard (owner only, live): every client in one table — Streak link ✅/❌ with a link to its pipeline, client logins, talking-point recipients, ICP ✅/❌, researched talking points, old drafts, talking points sent, date of the last one — plus totals.
- **v1.8.0** (2026-11-03) — Gershon's own pipelines are in Talking Points: “Gershon Consulting (Olivier)” = GC Pipeline, “Gershon Consulting (Julien)” = GC Campaigns (Julien signs in with his LinkedIn email). For these two, talking points are made ONLY for leads in the “Scheduled” stage (call booked): the Leads page lists only those, and the daily run asks for research on each scheduled lead without a brief. Client campaigns are unchanged (every new lead).
- **v1.7.0** (2026-10-30) — Admin → Add a client asks for everything at once: company name, client number, contact, professional email, LinkedIn login email, Streak pipeline, who receives the talking points, company description and ICP. Picking a company from client.gershon.ai fills number, pipeline and report emails; the ICP and company text come from its ICP.gershon.ai report (read-only KV links CRM_KV / ICP_KV).
- **v1.6.0** (2026-10-30) — No more quick AI drafts: only fully researched briefs are listed, opened, sent or emailed. “Create draft” is gone (leads show “Research in progress”); the daily run reports new leads as needing research instead of drafting them; the meeting run only sends a researched brief.
- **v1.5.5** (2026-10-30) — Fix: a lead can only be briefed for the client whose Streak pipeline it is in. “Create draft” refuses a lead from another campaign (it had filed 3 PhiTech leads — NxGen MDx, TrilliumBiO, Golden Valley — under Finance Montréal (Steve) after the campaign was switched in another tab); the meeting run no longer falls back to another client's Streak box.
- **v1.5.4** (2026-10-30) — Security: brief emails with any recipient outside gershonconsulting.com / gershon.ai are the client version (no “Needs your attention”, CRM/Streak flags or internal notes; sender “Gershon Consulting”); all-Gershon lists get the internal version (sender “GC Talking Points”); subject starts with “[21]” (functions/_audience.js).
- **v1.5.3** (2026-10-28) — Open tabs reload themselves when a new version is deployed (public/version.txt; bump it with VERSION and APP_VERSION in app.js).
- **v1.5.2** (2026-10-28) — Save email settings accepts any pasted format (names, one per line, “Name <email>”), keeps only the addresses and shows how many people will receive the talking points.
- **v1.5.1** (2026-10-28) — Settings no longer pre-fills your own address in “Send talking points to” when the list is empty (it looked saved but wasn't); email subject dates in New York time.
- **v1.5.0** (2026-10-28) — Send log (every talking-point email, who/to whom/when/result, under each brief and in Admin); separate LinkedIn sign-in email from work email; new-lead talking points once a day for every client pipeline; Settings shows the client's Streak pipeline link (no Streak API key for clients); 12 Social Selling campaigns + client logins; version number.
- **v1.4.0** (2026-10-26) — Send by email via social.gershon.ai relay; Download PDF/HTML; network in common from the client's side; posts, groups, events, call hooks.
- **v1.3.0** (2026-10-26) — Admin: live campaigns with Streak links, Test this campaign, talking-points template in Settings.
- **v1.2.0** (2026-10-22) — Researched briefs published from research/*.json; social effectiveness grade.
- **v1.0.0** (2026-10-20) — First release: LinkedIn sign-in, leads from Streak, briefs, Settings.

## 1.18.1 — 2026-12-02
- Email subjects follow the Gershon.AI standard once: "Talking Points by Gershon.AI - <Client company> - Talking points <Lead company> - <Lead> · <Mon D>". Old "Talking Points by Gershon.ai : …" form removed (the Social relay was adding the new prefix on top, with the client taken from the email domain: "Finance-montreal").
- Held / For review / Test markers moved from a subject prefix into Major elements; Friday and Monday reports use the standard too ("All clients").
- Tests: test/subject_standard.test.mjs.
