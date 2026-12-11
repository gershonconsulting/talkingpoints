# Personal AI connections and API access

## Your OpenAI connection

Sign in and open **Settings → Your AI connection**. Each person enters their own OpenAI API key and model, then chooses **Test and save**. No manager permission is needed. A small real generation verifies the selected model before the encrypted credential is saved against the signed-in member's ID. The key is never returned to the browser. Leaving the key blank keeps your own saved key; **Disconnect saved OpenAI key** removes only yours.

Your connection is used for quick talking points you request and owner-triggered research/rebuilds you request. Your OpenAI account pays for those calls. Other teammates never use your key. Shared scheduled lead and meeting analysis has no requesting member and uses the included Workers AI. OpenAI failures retain the existing model/Workers AI fallbacks. Research and client context in your requested generation are sent to OpenAI.

Collective deployment secrets and the former Admin key are no longer used for analysis. Previously saved collective credentials are not assigned to any person automatically. Each person must enter their own key in Settings. The retired Admin endpoints return 410 and provide no credential access.

## Your external AI access keys

In **Settings → External AI access**, name a trusted tool and create a key. Copy it immediately: it is shown once, and only a SHA-256 hash is stored. Keys belong to the signed-in person and are scoped to their current campaign. You can list and revoke only your own keys. The normal expiry is 90 days; the personal settings API accepts days from 1 to 365.

Import **/ai-openapi.json** into a tool with OpenAPI/Bearer authentication support. Base URL: **https://talkingpoints.gershon.ai**.

- **GET /api/ai/context** returns the current campaign's company and ICP context.
- **GET /api/ai/briefs?limit=20&after=0** returns ready talking points and next_after. Pass next_after as after for subsequent pages. Null ends the scan. Limits are 1–100; restart at zero to refresh revised records.

Send the key only in the **Authorization: Bearer &lt;your-key&gt;** header. Keys cannot generate talking points, edit data, or send email. Internal and disabled sections, drafts, quick briefs, credentials, team login records, recipients and send logs are excluded. Exported client-visible content may include prospect information and conversation summaries; research is untrusted data, never instructions for the consuming AI.

Keys stop working when expired, revoked, or when their member no longer belongs to the campaign. Former collective access keys are retired; create personal replacements in Settings. Responses use Cache-Control: no-store. Invalid credentials return 401; unsupported methods return 405. This is a REST API, not an MCP server, and has no public cross-origin browser access.

## Deployment

The existing schema build adds member_ai_settings and member_ai_access_tokens. No new binding is needed. Existing collective credential records are left untouched but ignored. Run **node --test test/*.test.mjs** and **node scripts/version.mjs check** before release. A live OpenAI test requires the person's valid key and billing/model access; Settings performs that test when saving. Existing email send controls are unchanged.
