# Talking Points (talkingpoints.gershon.ai) — status
Last updated: 2026-12-11 · v1.23.0 (individual AI connections and external access keys in Settings) · deploy: push/merge to main → .github/workflows/deploy.yml
Release: edit VERSION, run `node scripts/version.mjs sync` (updates every copy), `node scripts/version.mjs check` must pass.

## Runs (hourly GitHub cron → POST /api/cron/run)
- Every run: new Streak leads (since the same-day start; first run last 24h) → talking point built by Cloudflare AI (functions/_auto.js), max 8 per run.
- Same day: every run from 4 PM NY Mon–Thu (Fridays from 7 AM; never Sat/Sun) sends new leads' talking points not sent yet (send_log, "same-day run").
- Meetings: daily Google discovery creates saved TalkingPoints for red/Basil meetings in the next 90 days. View on Leads; no automatic email in this flow. Setup: GOOGLE-CALENDAR.md.
- Fridays (every hourly run from 7 AM NY): every new lead (last 14 days) per client, researched only, never twice (send_log), to Settings + logins + client.gershon.ai report recipients.
- Friday report: first run from 6 PM NY Friday (Saturday fallback) → report@gershonconsulting.com, number sent per client. Once per date: atomic claim row WEEKLY_REPORT_SENT:<date> + Resend Idempotency-Key tp-report-<date>.

## ✅ Done
- ✅ 2026-12-24 Test gate (branch ci/test-before-deploy): deploy.yml runs `node --test test/*.test.mjs` first; a failing test stops the deploy. Only public/ is published. No version change.
- ✅ v1.23.0: AI keys are per individual, managed in Settings. Only the requesting person’s OpenAI key can be used; scheduled work uses Workers AI. External read keys also belong to the individual and their campaign. Collective keys are retired; each person configures their own connection.
- ✅ v1.22.0 (2026-12-11): owner Admin → AI analysis validates and saves an encrypted OpenAI key/model; researched and quick generators load it, deployment secrets take precedence. Admin → External AI access creates/revokes hashed, expiring client-scoped Bearer keys. GET /api/ai/briefs exports paginated ready briefs with client visibility/template rules; GET /api/ai/context exports company/ICP only. OpenAPI: /ai-openapi.json; setup: AI-API.md. OpenAI activation and external access keys require owner configuration. Existing send controls unchanged.
- ✅ v1.21.1 (2026-12-11) Meeting talking points colours fixed (Olivier: "Red closing and Basil Opening meetings! Not blue!"): PROSPECT_COLORS = red 11 CLOSING + Basil 10 OPENING; blue removed. Bio-Gram Diagnostics (Basil, Dec 11) had been missed. test/prospect_meetings.test.mjs.
- ❌ To verify: first live run of the meeting step (no rows in `meetings`, no PROSPECT_* marker as of Dec 11); "Gershon Consulting (Olivier)" has no Google Calendar connection — the app borrows the oattia@gmail.com one, not confirmed it can read olivier@gershonconsulting.com.
- ✅ v1.21.0 (2026-12-11) Prospect meeting talking points built by the app from the hourly cron (functions/_prospect_meetings.js), emailed to Olivier only.
- ✅ v1.20.0 (2026-12-09) "Their words — mirror them": prospect's key words + up to 5 verbatim sentences with the move to make (mirror / label / calibrated question), internal talking points only (INTERNAL_SECTIONS), verbatim guard in buildMirror (functions/_engine.js), call logs / meeting notes read from Streak. test/mirror.test.mjs; 96/96.
- ✅ v1.19.0 (2026-12-07) POST /api/matrix-stats: Talking Points column in the Monday "Client by Gershon.ai ; Platforms Status" report (Olivier: "We are now missing Gauge and Talking Points status"). Same contract/secret hash as Social. Green = ≥1 talking point sent in 30 days, orange = built but never sent, red = nothing in 30 days or no client. People match via their own (non-admin) member email, else the client name. functions/_matrix.js, test/matrix_stats.test.mjs.
- ✅ v1.18.0 (2026-12-02) Hourly run fixed: since Nov 30 every GitHub cron run failed ("App not reachable" after ~2m10s — one request for all clients timed out once each talking point ran ~30 research calls), so nothing was built or sent from Nov 26 (BioNTech SE / Meteor missed its Dec 2 call). /api/cron/run now takes ?step=plan|leads|meetings|send|reports&client=<slug>&budget=N; cron.yml makes one short call per client and step, retries leads until done (8 max per client), a failed call never stops the others; two schedule slots per hour (:07 and :37) because GitHub skips scheduled runs; concurrency guard. test/cron_steps.test.mjs.
- ✅ v1.17.2 (2026-11-27) GC sender rule: internal-only mail = "GC Talking Points" (reports, held-for-review, engine-test, all-Gershon briefs); client-bound = "Gershon Consulting", unchanged. Safety net internalSender() in sendEmail. test/internal_sender.test.mjs; 75/75.
- ✅ v1.17.1 (2026-11-26) Kawartha Dairy / Lou Russo (Altavia) talking point, "D at best": it was the pre-v1.16 engine (built Nov 25 20:15 ET, held, never sent to Anne). Rebuilt with v1.17.0 (OpenAI gpt-5): ICP B, social B−*, quality OK — but events were US shows. Fix: events follow the client's ICP market (targetMarket in _research.js). 69/69 tests.
- ✅ 2026-11-26 ICP Match Grade on top of every talking point (functions/_icp.js): card right after the header, A+…D, criteria table (met / partly / missed / not verified, MUST flag, evidence). AI judges each criterion of the client's ICP; the letter is computed (met 1, partly .5, unknown .25, missed 0); a missed must-have caps at C−, two give D; mostly unverified = provisional *. Header chip "ICP MATCH: B+" first; quick talking points too; required template section; quality gate holds an automatic talking point without it; older ones graded from their ICP verdict (saveBrief + Monday report backfill); Monday report ICP column + mix. Tests: `node --test test/icp_grade.test.mjs` 9/9; all 59 tests pass.
- ✅ v1.16.1 (2026-11-26) Kingdee International Holdings brief (Nov 24, "one of the worst"): lead used a Gmail, kingdee.com was rejected (page lacks "Kingdee International"), no search fallback. Now: functions/_website.js — guessed site accepted when its domain + page carry the company's distinctive word; web search for the company's own site when Streak gives nothing; "Who is this person? Not verified" first in Needs your attention for personal-mailbox leads with no public tie to the company. Tests: `node --test test/website_identity.test.mjs` 7/7. VERSION not bumped (pushed via the GitHub connector).
- ✅ v1.16.0 (2026-11-26) research engine: web/news/person search, social audit + computed grade, GLEIF + SEC Form D, number check, Ansana structure, strict quality gate. Tests 36/36.
- ✅ PR #43 (2026-11-26) all automatic sends paused after the Phytokana brief.
- v1.9.3 Friday run; Nov 6 run sent 32 talking points to 11 clients, 0 failed.
- v1.10.0 "New talking point" on the fly (website / pro email → Workers AI, table quick_briefs).
- v1.11.0 Friday report email + every new lead + whole-team recipients.
- v1.11.2 (merged 2026-11-14) Friday sends all day; report 6 PM NY.
- v1.12.0 (merged 2026-11-14) unified Gershon design, brand red #FE1B04.
- v1.12.1 (merged 2026-11-14) client users no longer see internal "Needs your attention" block (PR #21).
- v1.12.2 (PR, 2026-11-15) stale old-red mention removed from unified-theme.css comment; no visual change.

- v1.12.3 (PR, 2026-11-16) footer shows the real version: one source (VERSION), sync/check script, footers read /version.txt.
- v1.12.4 (2026-11-18) internal Friday report can only go once per date (Nov 13 report had gone out twice); tests: `node --test test/friday_report_once.test.mjs`.
  HANDOFF: cause = read-send-write guard (race / lost marker); fix = claim-before-send + idempotency key; admin POST /api/admin/friday-report stays a deliberate resend; client emails untouched.
- v1.12.6 (2026-11-20) wording: titles + footer "Talking Points by Gershon.AI · v<version>"; client emails/briefs untouched.

## ❌ Open
- ❌ Mirror: live check on a GC Pipeline lead that has a logged conversation (rebuild in Admin) — also confirms the Streak call-log read (/v2/boxes/<box>/meetings) returns notes.
- ❌ Mirror sources still missing: the prospect's emails (Streak gives thread headers, not bodies — needs Gmail read access) and Google Meet / Gemini transcripts (live in the olivier@gershonconsulting.com Drive). Until then the section only shows what is logged on the Streak box.
- ❌ ICP grade: show "ICP B+" per lead in the Leads list (api/leads summary + app.js tag, not done to keep this push small); bump VERSION with `node scripts/version.mjs sync`.
- ❌ ICP grade: rebuild a few real leads (engine-test) and check the ICP grades against each client's ICP.
- ❌ Kingdee brief: rebuild in Admin with the v1.16.1 engine and check it live (needs the deploy of this change).
- ❌ v1.16.0 research engine: live check on real leads (engine-test workflow) then Olivier's OK to set AUTO_SEND_PAUSED = false (functions/_weekly.js). Until then no automatic talking point goes to any client or to Julien.
- ❌ Search quality: keyless DuckDuckGo/Bing from Cloudflare can be throttled; a TAVILY_API_KEY (or BRAVE_API_KEY) secret makes research reliable.
- v1.13.0 same-day Cloudflare AI talking points: PR #32 awaiting Olivier's OK (changes what clients receive). Merged with main 2026-11-20 (v1.12.5 test mode + v1.12.6 naming kept). Safety: no Sat/Sun sends; first run only leads created in the last 24h (no backlog).
- New leads need researched talking points before each Friday or nothing new goes out.
- No recipients: Wallix, Altavia (Alexandre).
- Duplicate empty client "#229 Altavia (Anne)" slug `altavia` (id 88475) in D1 — delete needs Olivier's OK.
- Quick talking points: live test with Workers AI on the real site.
- CI does not run `node scripts/version.mjs check` yet (workflow edit left for Ariel).
- v1.12.4 was pushed through the GitHub connector: VERSION, version.txt, _lib.js, app.js bumped; run `node scripts/version.mjs sync` to refresh the ?v= cache-busters and static footer text in the 6 html pages (cosmetic).
- Phytokana talking point sent twice on 11-16 with two senders: see PR description / report (client-facing, not changed here).
- ✅ 2026-11-26 Monday report: first run from 8 AM NY Monday (Tuesday fallback) → report@gershonconsulting.com, talking points generated per client last week with their grades; a talking point without a grade gets one first (engine scale, functions/_grade.js via saveBrief). Once per Monday (MONDAY_REPORT_SENT:<date> + key tp-monday-<date>). Owner preview GET /api/admin/monday-report?day=. Tests: test/monday_report.test.mjs. Version not bumped (pushed via the GitHub connector).
