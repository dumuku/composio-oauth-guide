# Making live research finish, faster and with fewer tokens

[Product overview](../../README.md) · [Evaluation overview](README.md) · [All runs](reliability-runs.csv) · 27–28 December 2026

**Result.** On six unfamiliar apps, the deployed version delivered three guides. The new version delivered six. On the five planned apps, median time fell from 39.6 to 20.7 seconds and input tokens fell by 69%. **Guide quality did not clearly improve, and no guide reached the release quality gates.** Every generated guide therefore stays unverified.

| | Deployed version | New version, first attempts | Version 3, repeat runs |
|---|---:|---:|---:|
| Guides delivered, five planned apps | 3 of 5 | **5 of 5** | 5 of 5 |
| Sixth app, first attempt | 0 of 1 | **1 of 1** | 1 of 1 |
| Median time, five apps | 39.6 s | **20.7 s** (−48%) | 24.3 s (−39%) |
| Median input tokens | 64,309 | **19,621** (−69%) | 21,288 (−67%) |
| Median output tokens | 13,256 | **4,827** (−64%) | 4,146 (−69%) |
| Median Gemini requests | 4 | **3** | 3 |

The first attempts are the result. The sixth app, YNAB, first ran on version 2. The repeat runs came after fixes based on the first reviews, so those five apps were no longer unseen. This is a small sample. The delivery difference on the five planned apps could be chance (exact McNemar test, p = 0.5).

## The problem

A developer enters an app that is not in the library, waits about 40 seconds and gets an error. They used one of five daily starts and still do not know where to register the app or who must approve it.

## Why runs failed

**Confirmed** means that a recorded run or an offline replay shows the cause. The production log was not available, so no failure on the public site is attributed to a cause.

| # | Cause | Evidence | Status |
|---|---|---|---|
| 1 | **The first draft almost always failed the app’s own checks.** The model then rewrote the whole guide. | All six deployed runs needed a fourth request. It took a median of 10 s on the five planned apps. | Confirmed |
| 2 | **The rewrite often did not fix the error.** | Strava: one extra brace, and the correction returned the identical text. Basecamp: waits without a source, then a label that the format does not allow. YNAB also stayed unusable after its correction. | Confirmed |
| 3 | **A busy service ended the run after one retry.** | Three of the six [original attempts](agent-v1-v2.md) stopped after HTTP 503. None of the six deployed runs here met one. | Confirmed |
| 4 | **Every rate limit counted as a used-up quota**, even one that clears within a minute. | Code and offline replay | Confirmed in code, frequency unknown |
| 5 | **One slow page held up all pages** for up to 20 s, and a usable draft was lost at the deadline. | Code and offline tests | Confirmed in code, frequency unknown |
| 6 | **Interrupted runs stayed open** and blocked a slot. | Code | Hypothesis |

Causes 1 and 2 explain all three failures in this comparison. Retries alone would not have prevented any of them.

## What changed, and why in this order

| Priority | Change | Effect for the developer |
|---|---|---|
| 1 | Google enforces the structure of the guide. Code repairs or removes small unsupported details. A correction asks only for the broken parts. | Fewer failed runs, about 10 s less waiting |
| 2 | The model gets the passages about permissions, registration and approval, not whole pages. | Fewer tokens, faster answers |
| 3 | Up to 3 tries per question and 8 requests per run, with growing random pauses. Used-up quotas and refused keys stop at once. | Short outages no longer end a run. Five attempts on the new version met a 503 or needed a correction, and all five delivered a guide. |
| 4 | An outage is reported as an outage. It is never stored or shown as “no OAuth”. | No false dead end |
| 5 | The progress view names retries and failures plainly. | The developer knows whether to wait or try later |

**Considered and rejected.** Another provider or a paid plan was out of scope. More searches or a second reviewing model would add time and tokens. A longer deadline would not help, because no run in the comparison came near 280 seconds. Rules for single apps would only improve this test.

The limits did not change: 12 searches, 15 pages, 280 seconds, the visitor limits and the free-plan checks.

## How it was tested

1. The apps, reference facts from official pages, scoring criteria and both versions were frozen before the first run. Gong and Basecamp were holdouts. YNAB was the reserve and later served as a fresh check. The criteria follow the [existing rubric](evaluation-rubric.md).
2. Both versions ran on the same evening with the same model, search limits and free accounts, in isolated storage. On the five planned apps, the deployed version ran right after the new one.
3. Separate AI reviewers scored the guides without knowing the version: technical, evidence and developer experience. A fourth checked reliability.
4. The findings led to general fixes, with no app-specific rules. New AI reviewers then compared the first attempts with version 3.

**These are AI reviews, not human research.** The reviewers share a model family. No account was connected and no action was tested at a provider.

## Scorecard

### First attempts of the new version

All delivered guides are partial guides. Every run used 10 searches and no reasoning tokens. Quality is the mean of three reviewers, out of 100.

| App | Category | Deployed | New | Time | Requests | Retries | Input / output tokens | Pages | Tavily credits |
|---|---|---|---|---:|---:|---:|---:|---:|---:|
| Harvest | Straightforward OAuth | Partial, 37.9 s | Partial | 25.4 s | 3 | 0 | 19,621 / 6,326 | 10 | 11 |
| Twitch | Complex permissions | Partial, 45.6 s | Partial | 20.7 s | 3 | 0 | 22,978 / 4,827 | 11 | 12 |
| Gong (holdout) | Admin approval | Partial, 39.6 s | Partial | 19.6 s | 3 | 0 | 19,363 / 5,068 | 11 | 13 |
| Strava | Public app review | **Failed**, 36.0 s | Partial | 18.9 s | 3 | 0 | 16,330 / 4,056 | 11 | 13 |
| Basecamp (holdout) | Unusual OAuth | **Failed**, 45.7 s | Partial | 21.4 s | 3 | 0 | 22,427 / 4,178 | 10 | 12 |
| YNAB (sixth app, version 2) | Public app review | **Failed**, 42.1 s | Partial | 42.3 s | 3 | 0 | 16,552 / 3,921 | 7 | 11 |

### Quality

| App | Deployed (round 1) | First attempt (round 1 / 2) | Version 3 (round 2) | Citations supported, first → version 3 | Critical information missing in version 3 |
|---|---:|---:|---:|---:|---|
| Harvest | 39 | 62 / 60 | 55 | 11/17 → 11/15 | Token lifetime, account ID header |
| Twitch | 52 | 53 / 54 | 68 | 13/18 → 14/17 | Two-factor requirement, token refresh |
| Gong | 53 | 54 / 63 | 43 | 17/27 → 13/21 | Transcript permission, customer-specific API address |
| Strava | No guide | 48 / 42 | 50 | 14/17 → 10/16 | Token refresh |
| Basecamp | No guide | 23 / 18 | 34 | 8/18 → 12/24 | Account selection, required header |
| **Mean or total** | | **48 / 48** | **50** | **63/97 → 60/93** | |
| YNAB | No guide | 39 (round 2) | 41 | 9/19 → 8/13 | Registration path, 25-user limit, review time |

On the three apps where both versions delivered, the first attempts scored 56 and the deployed version 48.

**What the reviewers would do.** In version 3, at least two of three reviewers accepted Harvest and Twitch with caveats. All three advised against relying on Gong, Strava, Basecamp and YNAB. The first attempts also had two accepted guides in round 2.

### Critical errors

| Guide | Error | Reviewers | Status |
|---|---|---|---|
| Harvest, deployed | Cites a source that does not support the claim (fabricated citation) | 3 of 3 | Not found in the new version |
| Twitch, first attempt | Registers a localhost address instead of Composio’s redirect URI | 2 of 3 | Fixed by a general rule |
| Basecamp, first attempt | Invents the permissions `projects` and `todos` | 3 of 3 | Fixed by a general rule |
| Basecamp, version 3 | Lists a permission that the registration place ignores | 1 of 3 | **Open, disputed** |
| Gong, version 3 | Tests transcripts without the transcript permission | 3 of 3 | **Open** |
| YNAB, versions 2 and 3 | Lists `default` as a permission | 3 of 3 | Not present in the version 4 run, which had no review |

The Gong error has no safe general check today, because Composio’s page does not list the permission that each tool needs.

## Against the release targets

| Target | Result | Met? |
|---|---|---|
| At least 4 of 5 useful guides | 5 of 5 delivered, 2 of 5 accepted by most reviewers | **No** |
| No critical fabricated claims | Invented permissions in the first attempts. One disputed case in version 3. | **No** |
| No unsafe credential instructions | None found | Yes |
| No unsupported mandatory approvals or timelines | Six statements in version 3, found by the evidence reviewer. Example: “Gong review required” for the developer’s own team. | **No** |
| No unnecessary destructive tests | None found | Yes |
| Overall ≥ 85, facts ≥ 90%, citations ≥ 95%, setup ≥ 85% | Version 3: 50, 71/89 (80%), 60/93 (65%), 13/24 (54%) | **No** |
| Input tokens −40% to −60%, median time toward 45 s | −69% on first attempts, 20.7 s | Yes |

Facts were 68/81 (84%) for the first attempts in the same review round, so version 3 did not improve factual accuracy.

## Disagreements and corrections

- The same first-attempt guides got different scores in the two rounds. Gong moved from 54 to 63. Differences below about 10 points mean little.
- The developer reviewer preferred version 3 for Twitch, Strava and Basecamp, and the first attempt for Harvest and Gong.
- The provider’s own pages conflict on Strava’s review time. One names 7 to 10 business days, the policy commits to none. “Not known” counted as correct.
- A cleanup rule that I added after round 1 dropped provider documentation at the root of an API address, which cost YNAB its best page. I corrected it in version 4. The new run found the registration path, the right permission and the rule on AI assistants. It still reported the review time as unconfirmed, although YNAB publishes 2 to 4 weeks.

## A stronger model did not fix quality

After these rounds, I looked for where the critical facts got lost. Of 37 weak facts in version 3, about 34 were somewhere in the opened pages. The model noted too few of them. A stronger free model, Gemini Helium, was the obvious thing to try.

**Helium could not run every step.** All four attempts failed. Its free plan allows 20 requests a day, a guide needs three or four, and answers to short questions took up to a minute. So I tested Helium for the research step only, with one request per guide. Flash-Lite did the rest and took over when Helium was not available.

| Average of three AI reviewers, out of 100 | Harvest | Twitch | Gong | Mean |
|---|---:|---:|---:|---:|
| Flash-Lite only, version 3 | 55 | 68 | 43 | 55 |
| Helium for research | 63 | 50 | 53 | 56 |
| Helium, plus stricter writing instructions | 59 | 57 | 56 | **57** |

**Two points are no real improvement**, because reviewers differ by more than that. In the last set, 43 of 69 citations (62%) were fully supported. Helium’s notes mentioned more critical facts (17 of 18 available, against 11 of 18, by keyword) and named the right transcript permission for Gong. The writing step then left out much of the rest. The Twitch guides list a permission, `channel:bot`, that the action does not need. All reviewers called that a critical error, and it is **open**.

How this was tested: the new reviewers saw one version and were not told which. Helium’s notes were real, but its quota was used up afterwards. The guides were therefore written from the saved pages and notes. The first three were discarded, because the replay had mixed up page numbers.

**Decision: Helium is not in the release.** It adds 20 to 41 seconds and a small daily limit without a clear gain. The stricter writing instructions stay.

**What else came out of it.** Reviewers found that the page showed a provider review as “Required” when the guide only said “unknown”. That was an error in the display code and is fixed. A registration step that only names a redirect field now says to copy the address from Composio. Both fixes came after the last review or were corrected after it.

**Final live check.** Strava, Basecamp and YNAB ran while Helium’s quota was used up, so Flash-Lite did every step, as in the release. All three got a partial guide in 29 to 37 seconds, one of them after two 503 errors. These guides had no quality review.

## Limitations

- **The released writing instructions had no quality review with Flash-Lite notes.** Reviewers saw them only with Helium’s notes.
- The runs used a local test setup, not the hosted Worker. Its limits, storage and recovery were tested with simulated services.
- Before the freeze, 3 of 23 development runs failed, all while writing the guide.
- Part of the gain comes from code that now lowers or removes doubtful details where the old version asked for a correction. This helps delivery and leaves guides thinner.
- An extra brace in the answer can still end a run. The enforced structure makes this rarer.
- Failed runs still count toward the visitor limits.

## Release recommendation

**Replace the deployed version, and keep every generated guide unverified.** Delivery, time and tokens are better, and measured quality is not worse on the apps where both versions delivered. A different model is not the next step. Before wider use, compare each test with the permissions it needs, and have developers complete real setups. After deployment, one live run on the hosted app should confirm the result.
