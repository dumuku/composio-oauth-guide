# Changes that concern the evaluation

## 2026-12-27 · Gemini evaluation

The [six-run Gemini study](../docs/agent-evaluation/evaluation-overview.md) used isolated hosted builds and a separate rubric. It compared the deployed workflow with an experimental revision and replayed fixed outputs at the plan layer. The historical single-prompt versus staged Claude experiment below remains unrun. Its frozen files are unchanged.

The frozen files have not changed: cases, checks, baseline prompt, methodology and the baseline request still match `frozen.json`. No measured run exists yet, so no result is affected.

## 2026-12-25: another provider for live research

**What changed.** The website can now research with Gemini 3.8 Flash and Tavily (`RESEARCH_PROVIDER=gemini`). The reason is cost: there are no Anthropic credits. The evaluation still tests Claude Opus 5.6 with Claude's own web tools.

| | Evaluation, as frozen | Live pilot |
|---|---|---|
| Model | `claude-opus-5-6` | `gemini-3.8-flash` |
| Who searches | The model, with its own tools | Code, with fixed Tavily Basic searches |
| Evidence in the prompt | None, the model opens pages | Excerpts of the pages that code opened |
| Counts as seen | Search results and opened pages | Only opened pages |
| Limits | 12 searches, 15 page reads, 20,000 tokens per page | The same, and at most 4 model requests |
| Output format | Enforced by the API | Enforced for the first two steps, as text for the guide. The same Zod schema checks both. |

**What that means.** Results of the frozen evaluation would say nothing about guides from the pilot, and the other way round. Never compare them or report them together.

**What the code does.** Every evaluation command stops with an error if `RESEARCH_PROVIDER` is `gemini`. A paid run needs `RESEARCH_PROVIDER=anthropic`. The prompts for Claude are the same, byte for byte. The three limits moved from `lib/research/claude.ts` to `lib/research/researcher.ts` with the same values.

## Open gap: there is no evaluation for Gemini

A fair comparison of a single prompt and the staged workflow with Gemini would need this, decided and frozen before the first run:

1. **The same evidence.** Code searches and reads once per case, and saves the excerpts in `eval/raw/`. Both workflows get exactly this text. In the pilot, the second set of searches depends on the first answer, so the evaluation has to use fixed searches for the name and domain of the case.
2. **The same model and limits.** `gemini-3.8-flash`, the same maximum output, the same time limit and the same way to give the format.
3. **A new baseline request.** The frozen prompt tells the model how many searches it may make. Without web tools, that sentence must be replaced for both workflows. That is a change to a frozen file, so it needs a new version and a new hash.
4. **The same inputs, checks and grading** as now, on the same day, one run directly after the other. The holdout stays separate.
5. **The rules for data.** Google may use what is sent on the free tier, and people may read it. The checks, the holdout and private notes must therefore never be part of a request.
