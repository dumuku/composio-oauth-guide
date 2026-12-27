# V1 and V2 experiment log

[Run data](runs.json) · [Release decision](release-decision.md)

## Live web · 27 December 2026

The baseline was commit `82e0ab8`. The subsequent README and case study update changed no agent code. Isolated copies of the hosted Worker workflow used Gemini 3.6 Flash, Tavily Basic, the Composio reader, fresh local SQLite storage, no paid fallback and a 280-second ceiling. No production cache reads or writes were used for new runs. Each version had one attempt per public domain. Todoist stayed outside tuning and was run last after both versions were frozen.

| App | Version | Outcome | Seconds | Gemini HTTP statuses in order | Searches / pages opened | Search credits |
|---|---|---|---:|---|---:|---:|
| Notion | V1 | Partial, correction failed | 117.4 | 200, 200, 200, 503, 503 | 10 / 10 | 12 |
| Notion | Candidate | Identification timeout | 33.1 | No response | 2 / 2 | 2 |
| Dropbox | V1 | Investigation failed | 49.8 | 200, 503, 503 | 10 / 11 | 12 |
| Dropbox | Candidate | Writing failed | 61.0 | 503, 200, 200, 503, 503, 503 | 10 / 12 | 13 |
| Todoist | V1 | Investigation failed | 83.1 | 503, 200, 503, 503 | 10 / 11 | 12 |
| Todoist | Candidate | Quota during investigation | 62.5 | 200, 429 | 10 / 10 | 11 |

Times use the application timer, excluding preflight. Each attempt includes retries. The displayed statuses are transport requests, including failed calls. Local runs can overlap and share upstream quotas. Live results are descriptive. Provider load and quota changed between attempts. The 429 does not establish its reset time or that the candidate caused it.

**What changed in the experiment.** The shared prompt previously requested recovery and cleanup. The candidate instead specified a single operation, a returned ID or changed field, and owner-managed housekeeping. It also changed the permission search to include capabilities, ordered community sources last and allowed two retries on 503 with 2 s then 4 s delays, still capped at eight total attempts. Dropbox opened two community threads in V1 and none in the candidate. No paired guides establish whether any of these changes improved the answer. The release leaves all four of those generation choices at V1.

## Fixed output replay

The same three unedited inputs went through both versions of the plan renderer. This isolates post-processing. It is **not** a fixed-excerpt test of model reasoning. Historical Asana and Linear page excerpts were incomplete, and generating fresh pairs would have exceeded this experiment’s six-run limit.

Each input has three actions, seven nonempty selections, three audiences and two routes. We rendered expanded validation steps and compared their text, named action, performer and the scope summary. This includes uncertain routes. It does not imply that every plan was eligible.

| Input | Plans including creation | V1 extra operation | Release extra operation | Visible creation tool, V1 → release |
|---|---:|---:|---:|---:|
| Asana, historical raw guide before manual edits | 24 | 24 | 0 | 24 → 24 |
| Linear, public saved guide | 24 | 12 | 0 | 12 → 24 |
| Notion, new V1 output | 24 | 24 | 0 | 24 → 24 |

Linear’s remaining 12 plans had already replaced the conflicting test with a generic permission check. They received no credit for showing the creation tool in V1. Each version matched its own internal scope union in all 126 views. This checks consistency, not whether every provider scope is correct.

**Detection.** The audit looked for the specific extra delete tools or endpoints and archive or cleanup wording observed in these guides. The released check runs for generated validation steps with mapped actions. It replaces the offending step only in the selected plan. It does not rewrite cached records or alter curated guides. English phrasing, tool names and unrecognized side effects limit coverage. Inspect all material instructions before relying on them.

## Reproduce locally

Run `npm ci`, then `npm test -- tests/reliability.test.ts tests/research-recovery.test.tsx tests/gemini-live.test.ts`. These use synthetic inputs and require no keys. The [per-plan observations](plans.csv) and [trace summaries](runs.json) are available for audit. Raw provider payloads, account details and unpublished guide drafts are excluded.

The live evaluation did not use the older Anthropic-only CLI. The public [hosted setup](../technical-decisions.md) describes the actual code path. Repeating live discovery later may produce different evidence and answers.
