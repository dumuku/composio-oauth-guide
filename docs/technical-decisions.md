# Implementation notes

- Next.js renders the library and personalized setup pages. A shared [guide schema](../lib/schema.ts) supports curated and generated content. The URL carries the selected actions, audience, route and tab.
- [Route selection](../lib/route.ts) and [effort estimates](../lib/assessment.ts) use rules. The researcher gathers evidence. A question about a different action set can reuse the same guide.
- The [research workflow](../lib/research/investigate.ts) checks identity and OAuth support before collecting evidence and drafting instructions. [Publication checks](research-reliability.md) can downgrade claims. They do not prove facts or replace human review.
- In the local Next.js version, Supabase stores generated guides and tracks usage. A local installation without services can read the four bundled guides. [Setup and limits](live-research.md) describe the optional providers.

## Hosted research

The [public app](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) runs the same guide components and research stages on a Cloudflare Worker. A D1 database stores generated guides and enforces 5 starts per visitor, 12 starts overall per rolling day and 3 concurrent runs. The demo stores a salted hash of the visitor identifier. It prunes run receipts older than 48 hours on subsequent completions.

For a reproducible build, run `node demo/prepare-hosted.mjs ../oauth-worker` in the repository, then run `npm ci` and `npm run build` inside that new directory. The hosted overlay includes the actual Worker, browser entry point, database schema and migrations. For a separate deployment use your own Site ID, a D1 binding named DB and three protected secrets named GEMINI_API_KEY, TAVILY_API_KEY and VISITOR_SALT. Use a random value for the salt. Apply the included migrations before traffic. Never put keys in a browser bundle. From the built Worker directory, run `node ../composio-oauth-guide/demo/check-hosted.cjs` (adjust the repository path if needed) to test limits, retries and storage with simulated requests and in-memory SQLite.

Hosted generation uses Gemini 3.5 Flash-Lite and Tavily. A [test with a stronger model](agent-evaluation/reliability-optimization.md#a-stronger-model-did-not-fix-quality) did not clearly improve quality. It asks at most four questions per run, with [bounded retries](live-research.md#one-run) and a 280-second deadline. It requires a free Tavily Researcher account with a credit reserve and excludes paid provider code. Use a Google project with billing disconnected and disable Tavily pay-as-you-go. Request limits cannot enforce account billing configuration. Live generation is limited to a subset of [supported regions](https://aistudio.google.com/docs/available-regions) and excludes locations where [Google requires paid access](https://aistudio.google.com/docs/terms). Saved guides remain available elsewhere.

On a library miss, the hosted app also checks Composio's public catalog and toolkit documentation independently of generation. Only a unique normalized name or slug match with consistent OAuth 2.0 and managed status produces a quick setup card. A domain label is only a possible match. The lookup has a separate 5.5-second deadline and never fetches a visitor-supplied URL. The result stays separate from saved guides and does not consume an AI research run.

## Optional static preview

From the repository root, run `node demo/prepare.mjs ../oauth-guide-demo` with a new output directory. Then run `npm ci` and `npm run build` inside that directory. Serve its `out` folder at the root of a static host that supports directory indexes.

The export reuses the guide components, adds a separately edited Asana example and omits API routes and environment files. It has no production database or model credentials. Run `npm test` and `npm run typecheck` in the original repository to check the full project.
