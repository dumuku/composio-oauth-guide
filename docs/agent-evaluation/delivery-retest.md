# Can an unfamiliar app return a usable first draft?

**27 December 2026 · Delivery retest.** Six fresh requests saved six partial guides. Two ran on the public demo. All six flagged gaps. None was verified by connecting an account.

## Why change the model?

In the [original experiment](agent-v1-v2.md), only one of six attempts saved a guide. Three stopped after HTTP 503 errors, one timed out and one hit a quota. The first priority was getting a developer to a source-backed plan. I switched hosted research to Gemini 3.5 Flash-Lite, keeping the existing search, prompts, validation, retry limits and 280-second deadline. The earlier experimental prompt changes remain out of the release.

## What happened on each run?

| App | Environment | Seconds | Model requests | Actions | Steps | Distinct source URLs | Saved result |
|---|---|---:|---:|---:|---:|---:|---|
| Todoist | Isolated | 89 | 5 | 3 | 11 | 4 | Partial, recovered from one 503 |
| Dropbox | Isolated | 40 | 4 | 2 | 8 | 3 | Partial |
| Notion | Isolated | 38 | 4 | 2 | 5 | 3 | Partial |
| Calendly | Isolated | 38 | 4 | 3 | 7 | 3 | Partial |
| [Airtable](https://oauth-guide-chandra.suedeskink16.chatgpt.site/airtable) | Public demo | 40 | 4 | 2 | 8 | 5 | Partial, reopened |
| [Figma](https://oauth-guide-chandra.suedeskink16.chatgpt.site/figma) | Public demo | 38 | 4 | 2 | 6 | 4 | Partial, reopened |

Each row represents one user request including automatic retries. Elapsed time is rounded to seconds. The first four used real retrieval and model calls with temporary SQLite storage. The final two started with a confirmed cache miss on the deployed API. A second lookup returned the saved ID and I retrieved each guide. The first three apps repeat the original sample. The remaining three were new to this comparison.

**Limits of the evidence.** The original six attempts used two configurations on three apps. This follow-up used one configuration on six apps at a different time. Provider availability may have changed. This small test does not establish a future success rate or a gain in factual accuracy.

## What can the developer trust?

I checked that the suggested scope names appear in the official [Airtable](https://airtable.com/developers/web/api/scopes.md) and [Figma](https://developers.figma.com/docs/rest-api/scopes/) references. Airtable listed `data.records:read` and `data.records:write`. Figma listed `file_content:read` and `file_comments:write`. These checks leave endpoint coverage, account eligibility and production approval open. The [original quality gates](release-decision.md) still apply.

**If generation fails**, the hosted app can still show a separate quick setup card drawn from Composio's catalog and toolkit page. It links to the source, flags a potential domain match and shows an example action if available. It makes no claim about exact permissions or timelines. Missing or inconsistent evidence suppresses the card. Quick setup never counts as a saved guide.

To repeat the delivery check, choose a public app outside the library and saved results. Start research once, record elapsed time and the final status, then search again. Count a delivery only if a guide was saved. Score individual claims separately using the [rubric](evaluation-rubric.md).
