# Can a developer trust the next step?

**Follow-up delivery test.** [See the model change, fresh runs and remaining gaps](delivery-retest.md). The original experiment and its scores are preserved below.

**Initial release decision, 27 December 2026.** Ship a narrower validation check and a way to continue from a failed run. The broader candidate failed its delivery test.

[Try the saved Linear creation plan](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=create-issue&audience=internal) · [Evidence for all 30 scenarios](evidence-matrix.csv) · [Scoring rules](evaluation-rubric.md) · [Run receipts](runs.json)

## The finding that changed the product

A developer asks for permission to create an issue. The guide tells them to create one, **then delete it to prove success**. A denied deletion can look like a broken integration even when creation worked. A developer could request more access just to pass the test.

The Asana example had been edited by hand. The same pattern surfaced independently in the saved Linear guide and a new Notion guide. A page insert in Notion and an update to that page require distinct capabilities. [Create page](https://developers.notion.com/reference/post-page) · [Update page](https://developers.notion.com/reference/patch-page)

**What changed.** When a generated check adds a destructive follow-up to a different mapped action, the plan now asks the user to approve a disposable test, inspect the returned ID or changed field in the provider interface and leave any housekeeping to the owner. The substitute check is marked uncertain. No additional permission is requested. A deliberately selected deletion still has its own confirmation requirements.

## Scorecard

The [30 scenarios](evidence-matrix.csv) produced 16 passes, 2 partial results, 3 failures and 9 blocked checks. They mix provider questions with regression fixtures, so they have no combined accuracy percentage. The only new guide, Notion, scored **55/100** and failed the critical action check. [Claim audit](claims.csv) · [Blind AI review](evaluation-rubric.md#independent-review-and-adjudication)

Two experiments answer different questions. The first holds the generated guide fixed. The second lets the agent search the live web again.

| Same saved guide, different validation logic | V1 | Released check |
|---|---:|---:|
| Creation plans displaying a second destructive action | **60/72** | **0/72** |
| Creation plans naming the correct creation tool | 60/72 | 72/72 |
| Rendered grant summaries matching the guide’s own scope mapping | 126/126 | 126/126 |

| Live generation | V1 | Broader V2 candidate |
|---|---:|---:|
| Guides returned, including partial output | **1/3** | **0/3** |
| Passed all quality gates | 0/3 | 0/3 |
| HTTP attempts to Gemini, including failed requests | 12 | 9 |
| Search credits reported | 36 | 26 |
| Completed guide time | 117.4 s | No completion |

The improvement is confined to the saved-plan test. These 126 configurations come from three guides. The counts do not establish a rate across 126 applications. Fewer credits on failed attempts do not establish greater efficiency. No currency cost or real account permissions were measured.

## Why the full candidate stayed out

The candidate moved community pages down the search order, changed the permission query and validation prompt, and permitted another retry on a 503 within the existing eight-attempt ceiling. It advanced further on Dropbox, then failed while writing. The Notion run exhausted its identification deadline. Neither version finished Todoist, the held-out provider.

**Four of five** failed traces included an opened OAuth reference on the submitted domain. The revised failure screen surfaces one relevant link in those cases. We tested this by replaying traces. The remaining failure showed no shortcut. These links do not count as guides.

[Detailed comparison and limitations](agent-v1-v2.md) · [Failure tracker](failure-analysis.md) · [Release checklist](release-decision.md)
