# Evaluation methodology

This file, the baseline prompt, the four cases and their 43 checks are frozen. `tests/eval-cases.test.ts` fails if any of them changes. If a change is unavoidable, record what changed and why in `eval/CHANGES.md`, and rerun every affected case for both workflows.

## Question

Does the staged research workflow produce better guides than a single prompt that has the same model, inputs and evidence?

- **Baseline:** one execution of `baseline-prompt.md`, with no correction.
- **Final:** the staged workflow, with its discovery gate and its one targeted correction.

## Cases

| Set | Cases | Reported |
|---|---|---|
| Fixed | GitHub, Slack, Gmail, Shopify | Together |
| Holdout | One app, chosen by the owner | Separately, never added to the fixed totals |

The holdout stays undisclosed until the final prompts are frozen. Only then does the owner name it. Its checks are written from official documentation before any run on it, and both files stay in the git-ignored `eval/raw/` folder until the result is published. No prompt may change after the holdout is named.

## Same conditions for both workflows

- **Inputs:** the app name or website, and the Composio facts. The application reads those facts once per case and gives both workflows the same text.
- **Model and settings:** the shared values in `lib/research/claude.ts`. No fallback model is used, so a refusal counts as a failure of the tested model.
- **Evidence access:** the same web tools and the same limits per guide: 12 searches, 15 page reads and 20,000 tokens per page. The staged workflow shares these limits across its executions.
- **Output:** the same JSON format and the same format rules.
- **Time limit:** 280 seconds per guide.
- **Timing:** both workflows run on a case on the same day, one directly after the other.

Every run stores a fingerprint of its inputs, settings and output format. The report refuses to compare runs whose fingerprints or models differ, or that exceeded a limit.

## Runs

- The plan is one run per case and workflow. If the budget allows repeats, both workflows get the same number.
- Every run is reported. The best run is never selected.
- A timeout, refusal, cut-off or invalid answer is a result and counts as a failure.
- A service error or a request that the API rejects is not a result about quality. The run may be repeated, but it is never dropped silently: the report lists it, and gives the number and share of runs lost for each workflow. Failed requests that a retry made up for are counted as well, because they add time.

## Grading

The grader fills in one sheet per run. The sheet contains the guide and the checks, but not the workflow, time or cost. Claude Code proposes the grades. The owner reviews every critical failure, every wrong answer and every unclear result, plus one complete sheet per workflow.

Only the workflow's own answer is graded, before the application adds any warning or reminder to it.

**Checks.** Each of the 43 checks gets one result:

| Result | Meaning |
|---|---|
| `met` | The guide clearly states what the check expects |
| `missing` | The guide does not state it, or is too vague to act on |
| `wrong` | The guide states something that contradicts it |
| `unclear` | The grader cannot decide from the guide and the check's sources |
| `not-applicable` | The check has a condition, and the guide does not meet it |

`met` and `wrong` need an exact quote from the guide, which the scoring script looks up. The exception is a `met` unsupported-claim check, because it confirms that something is absent.

**Claims.** The script picks up to 10 different documented claims, evenly spaced from the first to the last. The grader opens the cited page and records `supported`, `contradicted`, `not-found` or `unreachable`.

**Next step.** One score per guide for the first action it gives:

| Score | Meaning |
|---|---|
| 2 | The developer can act now: the place, the action and the expected result are clear |
| 1 | The direction is right, but the developer must look something up |
| 0 | Missing, wrong or not usable |

**No guide.** If a run produces no readable guide, every check without a condition counts as `missing`, and the others as `not-applicable`. The next step scores 0.

## Measures

| Measure | Calculation | Source |
|---|---|---|
| Check accuracy | `met` / (`met` + `missing` + `wrong`) | Grader |
| Assessable checks | `met` + `missing` + `wrong`, shown next to the counts of `unclear` and `not-applicable` | Grader |
| Critical failures | Critical checks that are `missing` or `wrong` | Grader |
| Scopes, routes, steps, blockers | Check accuracy for each category | Grader |
| Claim accuracy | `supported` / (`supported` + `contradicted` + `not-found`), shown next to the count of `unreachable` | Grader |
| Unsupported claims | `contradicted` + `not-found` claims, plus `wrong` unsupported-claim checks | Grader |
| Next-step usefulness | 0 to 2 | Grader |
| Source traceability | Documented claims whose sources were all returned to the model in that run / all documented claims | Script |
| Completeness | Parts present / 8: OAuth and app details, two or more capabilities with a known action, prerequisites, setup steps, approval steps, validation steps, blockers, and known difficulty for every own-app audience | Script |
| Format reliability | Whether the answer is readable, and how many consistency rules it breaks | Script |
| Latency | Seconds from the first request to the last response | Script |
| Tokens and searches | Totals reported by the API for the run | Script |
| Cost | API usage multiplied by list prices | Script |

`unclear`, `unreachable` and `not-applicable` are never hidden: the report shows their counts next to every accuracy figure. There is no combined score.

Traceability shows only that a source was seen, not that it supports the claim. Claim accuracy covers that.

## Decision

The decision compares the two workflows check by check. A check counts only if it applies to both guides, so leaving a topic out cannot improve a verdict.

| Verdict | When |
|---|---|
| Better | The final workflow has fewer critical failures, no more wrong answers and no lower claim accuracy |
| Worse | It has more critical failures |
| No improvement shown | Neither of the above |
| Insufficient evidence | The comparison cannot be made, or uncertain results could change the verdict |
| Not run | No run exists |

**Uncertain results cannot help.** The script works out the verdict twice. First, every `unclear` check and `unreachable` claim counts against the final workflow and in favor of the baseline. Then the other way round. If the two verdicts differ, the result is "insufficient evidence".

**The comparison cannot be made** if a case lacks a graded result from either workflow, if the numbers of runs differ, if the inputs, settings, output format or model differ, if a limit was exceeded, or if one workflow has no claim that could be checked. The report names the reason.

Latency and cost are reported next to the decision, not mixed into it.

## Labels

| Label | Meaning |
|---|---|
| Measured | Recorded from a real run. The script sets this only when a real client was used |
| Calculated | Derived from measured usage, such as cost at list prices |
| Estimated | Worked out before a run. Always shown with its assumptions |
| Mocked | From a local test response. Never shown together with measured results |
| Not run | No result exists |

**Estimate before any run:** $0.90 to $1.90 per guide. This assumes 150,000 to 350,000 input tokens without caching, 12,000 to 20,000 output tokens and 8 to 12 searches, at list prices. It is not a measurement.

## How to run

```bash
npm run eval:run                  # one mocked run, free
npm run eval:report -- --mocked   # report on mocked runs
npm run eval:run -- --paid        # real runs, only after the owner's approval
npm run eval:report               # report on measured runs
```

A paid run also needs `ANTHROPIC_API_KEY`, a `DAILY_RESEARCH_BUDGET_USD` above 0 and the saved Composio facts. It stops before a case if the day's spending plus the upper estimate would exceed the budget. Runs and grading sheets are written to `eval/raw/`, which Git ignores. Only inspected, safe copies go to `eval/results/`, with the hash of the original from the report.

## Known limits

- Four apps and one run each can reveal defects, but not prove a general difference.
- Prior hands-on experience informed the topics of the checks, so the benchmark is not fully independent. The expectations come from official documentation.
- The author of the prompts has seen the checks. The prompts contain no case-specific content, and an automated test enforces that. The holdout is the stronger test.
- Both workflows receive the same Composio facts, so checks about managed OAuth say little about the difference between them.
- The output format asks for approval stages, owners, blocker categories and unknown times. It helps both workflows equally.
- One finding from the owner's attempts is kept out of both prompts on purpose: some success signals can mislead. The application will check for it later, after the point where answers are graded.
- Blind grading is imperfect, because the style of a guide can reveal its workflow.
- Claude Code proposes grades for a Claude model. The quote check and the owner's review limit that bias but do not remove it.
