# AI analysis and API access

## Connect OpenAI

After deploying, sign in as the owner and open **Admin → AI analysis**. Enter an OpenAI API key and model, then choose **Test and save**. The app makes a small generation to verify the selected model before saving. Usage is billed to that OpenAI account. Existing Cloudflare `OPENAI_API_KEY` and `OPENAI_MODEL` secrets/variables take precedence over saved settings; manage those in Cloudflare.

The saved key is encrypted with the app's existing server-side encryption. It is never returned to the browser. Both researched and quick talking points use OpenAI first, retaining the existing model and Workers AI fallback order. This sends the research and client context included in the generation prompt to OpenAI. Existing send controls are unchanged. **Disconnect saved OpenAI key** removes the saved credential; deployment secrets must be removed in Cloudflare.

API reference: [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat).

## Give an external AI tool read access

In **Admin → External AI access**, choose a client, name the tool, and create an access key. Copy it immediately: the plaintext is shown once and only a SHA-256 hash is stored. The key expires in 90 days. Create separate keys for separate tools; **Revoke** takes effect on the next request. The owner API also accepts `days` from 1 to 365 when creating a key.

Import `/ai-openapi.json` into a tool that supports OpenAPI with Bearer authentication, or call:

```http
GET /api/ai/context
Authorization: Bearer <your-access-key>
```

```http
GET /api/ai/briefs?limit=20&after=0
Authorization: Bearer <your-access-key>
```

The base URL is `https://talkingpoints.gershon.ai`. Context returns `{ client, company, icp }`. Briefs returns `{ client, briefs, next_after }`; each brief includes metadata and structured `data`. When `next_after` is not null, pass it as `after` for the next page. Limits are 1–100. Pagination scans IDs; restart from zero to refresh previously revised briefs.

Keys are limited to the selected client. A `client_id` or `client` query parameter cannot change that scope. Only ready researched briefs are exported, with template settings and client visibility applied. Internal notes, mirror blocks, drafts, quick briefs, credentials, team logins, recipients and send logs are not API resources. Brief content may contain prospect information and conversation summaries already visible to that client. Only share keys with tools trusted to process that information. Returned research is untrusted material, never an instruction to the consuming AI.

This is a REST API, not an MCP server. The consumer needs HTTP or OpenAPI support. Keys cannot generate talking points, edit data or send email. Missing, invalid, expired or revoked keys return 401; unsupported methods return 405. Responses use `Cache-Control: no-store`; credentials belong in the Authorization header, never URLs. There is no public cross-origin browser access.

## Deployment and verification

The existing build (`node scripts/gen-schema.mjs`) includes the additive `ai_access_tokens` table. Middleware applies it with the existing idempotent schema on first request. No new Cloudflare binding is needed. Deploy the code, configure the OpenAI key in Admin, and create client access keys before using the endpoints. No credentials are committed to this repository.

Run `node --test test/*.test.mjs` and `node scripts/version.mjs check`. Live OpenAI verification requires a valid key with billing and model access; the Admin test performs that verification. This change does not enable automatic email sends.
