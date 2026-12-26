# Did the research produce usable instructions?

I chose Asana because it was outside the four curated guides. I compared the first saved result with a fresh Gemini 3.6 Flash and Tavily run. I checked the final guide that a developer would see, including the app’s changes after generation. Claude reviewed selected excerpts as a second opinion.

| Output | Pass | Fail | Incomplete | Unknown | No longer offered |
|---|---:|---:|---:|---:|---:|
| Previous | 22 | 16 | 16 | 6 | 0 |
| Fresh | 25 | 5 | 21 | 6 | 3 |

[All 60 decisions, evidence and source links](asana-checks.csv)

Three checks covered update or standalone deletion. Dropping these options earned no credit. On the 57 shared checks the previous result had 21 passes and 14 failures. Four of those failures passed, seven became incomplete and three remained failures. Two incomplete checks became failures.

## What the score missed

The app rendered seven action combinations across three audiences and two routes. All 42 summaries contained the expected permissions. All 24 plans containing task creation also instructed the developer to delete the test task. [Asana requires a separate permission for deletion](https://developers.asana.com/docs/oauth-scopes). The guide also attempted consent before [workspace distribution](https://developers.asana.com/docs/share-your-app).

I edited the [demo example](../demo/asana.json) to verify creation using the returned ID and the provider interface, leave optional cleanup with the owner, and check workspace access before consent. The scores above apply to the unedited outputs. These edits are specific to the saved example. The research agent has no Asana-specific rule.

## Limits of the evidence

The original result took 130 seconds. The fresh run took 188 seconds, four model calls, ten searches and twelve page reads. I did not measure currency cost. One app cannot establish typical performance, and I did not execute OAuth or change real records in this evaluation.

The earlier local Linear attempt hit the run limit before any model call. A separate Claude exercise with fixed official-source summaries met four of seven checks. It left gaps around [scope syntax, implicit read access and token renewal](https://linear.app/developers/oauth-2-0-authentication). This exercise did not test live discovery. The [planned paired benchmark](../eval/METHODOLOGY.md) remains unrun.

## Live deployment check · 26 December 2026

I entered linear.app on the public site. No guide was cached. The first run ended after 69 seconds. Two temporary HTTP 503 responses consumed two of four calls, leaving no call to write the guide. I separated transport retries from the research steps and adjusted the error message.

On the second run, Gemini 3.6 Flash completed all four calls, including a correction. The deployed agent ran 10 searches, opened 12 pages and produced a [Linear guide with five sources](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal&tab=sources) in 182 seconds. The first and second attempts reported 13 and 12 Tavily credits respectively. These are reported credits. I did not measure currency costs.

I selected read access for my team, opened the plan and checked the source list. Searching for Linear by name reopened the same result. The run count remained at two. The guide is partial and unverified. No live account was connected. This checks the hosted user journey. It does not establish typical latency or factual accuracy across providers.
