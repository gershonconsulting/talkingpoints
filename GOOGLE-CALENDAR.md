# Google Calendar meeting TalkingPoints

Settings now exposes Connect Google, calendar selection, reconnect, disconnect, last daily check and access errors. Connection changes require a campaign manager or Gershon admin. Read-only access and an encrypted refresh token let the app check without a browser being open.

On the first server run of each New York calendar day, the app scans the selected calendar for the next 90 days. It queues red (11, closing) and Basil green (10, opening) timed meetings with an outside attendee. Cancelled meetings, declined outside guests, all-day events, kickoffs and other colours are excluded. On the first connection, existing upcoming matching meetings are included.

Each queued meeting gets its own researched TalkingPoint, using the invite's prospect name, company, description and attendee email, enriched with a matching Streak lead from this campaign's own pipeline when available. A Streak box is not required. Saved TalkingPoints appear in the meeting card above Leads, with an Open TalkingPoint button. This flow creates saved briefs; it does not automatically email them. Existing Streak lead and report email runs continue independently.

Google discovery runs once per day, while research drains one meeting per short server request. The existing GitHub Actions workflow retries pending work, so the user does not need a running computer. Database uniqueness prevents repeated daily scans from creating another brief for the same event on the same selected calendar. Failed discovery and failed research retry on subsequent workflow runs. A daily scan refreshes pending invites and stops processing pending meetings that were cancelled or no longer qualify.

## Deployment setup

1. Enable Google Calendar API in the Google Cloud project used by the OAuth client.
2. Configure a Web application OAuth client with this exact authorized redirect URI: `https://talkingpoints.gershon.ai/api/google/callback`.
3. Configure the OAuth consent screen for `openid`, `email`, and `https://www.googleapis.com/auth/calendar.readonly`. If the app is in testing, add the connecting Google account as a test user. Google may require verification for production use of Calendar scopes.
4. Confirm Cloudflare Pages has `GOOGLE_CLIENT_ID`, the matching `GOOGLE_CLIENT_SECRET`, and `APP_URL`. The client ID and app URL already appear in wrangler.toml; the client secret belongs in Cloudflare secrets.
5. Deploy through the existing workflow. The middleware applies the new `calendar_sync` and `calendar_briefs` tables automatically. GitHub scheduled workflows must remain enabled on the default branch; their existing OIDC authorization needs no new secret.
6. In the deployed app, open Settings, Connect Google, grant Calendar access, and select/save the intended calendar. Reconnecting resets selection to the new account's primary calendar.

The daily check time follows the first successful existing server workflow run each day (New York time); GitHub schedules can be delayed. A failed access grant appears in Settings with a reconnect prompt.

The legacy `/api/cron/prospect-meetings` endpoint remains an explicit, internal-only email operation for backwards compatibility. The normal scheduled reports step now uses the saved daily queue, rather than the old hourly tomorrow-only prospect email flow.

## Validation

Run `node --test test/*.test.mjs` and `node scripts/version.mjs check`. New Calendar tests use an in-memory SQLite database, mocked Google responses and injected research; no real calendar data or external emails are used.

After deployment, verify consent with a real account, a red and Basil green test invite, and the next daily workflow run. OAuth console configuration and live calendar access cannot be verified from local tests.
