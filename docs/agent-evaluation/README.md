# How I evaluated the research agent

[Product overview](../../README.md) · [Case study](../product-case-study.md#11-product-validation-and-evaluation) · [Live demo](https://oauth-guide-chandra.suedeskink16.chatgpt.site/)

**Latest round:** [Why live research failed, what changed and the scorecard for six unfamiliar apps](reliability-optimization.md). The rounds below came first and are kept as recorded.

I used three questions to decide what could ship. Each requires different evidence.

| Question | Test | Decision |
|---|---|---|
| Can a developer get a guide for an unfamiliar app? | [Six initial attempts](agent-v1-v2.md) saved one partial guide. A [follow-up](delivery-retest.md) saved six partial guides in six attempts. | **Ship the model change** and a separate quick setup card when Composio’s catalog and toolkit page agree. |
| Can the developer follow a test with the permissions requested? | I replayed the same three guides across [126 plans](plans.csv). Of the 72 involving creation, 60 introduced a delete or archive instruction. The revision reduced that count to zero. | **Ship the narrower test.** Keep the success check tied to the selected action. |
| Is the guidance accurate enough to call verified? | The initial Notion guide [scored 55/100](evaluation-rubric.md). The experimental workflow produced no guide on any of the three matched apps. | **Withhold verification.** Keep the broader prompt, search and retry experiment out of the release. |

## One decision in detail

**Developer goal** — Create a page in a shared Notion workspace. The integration has permission to insert content in an accessible parent.

| | What the developer was asked to do | Why it matters |
|---|---|---|
| Original | Create a disposable page, then archive it. | Creation can succeed while archiving fails. The developer could misdiagnose a working integration or request a broader grant. |
| Released | With the user’s approval, create a disposable page, check the returned ID or change in the provider interface, and leave cleanup to the owner. | The test answers the question the developer asked. The generated replacement still carries an uncertainty label. |
| Next improvement | Tell the developer exactly which parent and page title to check, when supported by the evidence. | The reviewer preferred the narrower instruction but flagged the loss of destination detail. |

The [Notion claim audit](claims.csv) separates the evidence for creating a page from the evidence for updating it. The same issue appeared in Asana and Linear. A manual edit to one example would have left future guides exposed.

| Fixed guide input | Plans with an extra operation before | After |
|---|---:|---:|
| Asana | 24 of 24 | 0 of 24 |
| Linear | 12 of 24 | 0 of 24 |
| Notion | 24 of 24 | 0 of 24 |

I held the generated text fixed and changed the displayed validation step. These are repeated configurations of three guides. The test checks the specific extra operations observed in those guides. It cannot establish that every future instruction is safe. [Experiment design and reproduction](agent-v1-v2.md#fixed-output-replay)

## What the five review roles contributed

Claude Code used **five specialist roles across six subagent calls**. The workflow received separate reviews before and after the runs. The reviewers shared a model family and worked from selected material. Codex checked references and reconciled disagreements. These were AI-assisted reviews, with no human usability study.

| Review role | What it examined | Finding and disposition |
|---|---|---|
| Reference reviewer | Documentation excerpts before seeing generated answers | Distinguished provider requirements from Composio-specific configuration. I scored the redirect instruction against the relevant Composio setup. |
| Workflow reviewer | Likely failure points, followed by a separate review of run traces | The candidate retrieved fewer community results for Dropbox but failed while writing. I rejected the broader change because no candidate guide could be evaluated. |
| Technical reviewer | Notion setup sequence and action tests | Saving an auth configuration still leaves account authorization outstanding. I deducted setup credit and kept the gap visible. |
| Citation reviewer | Whether retrieved pages supported individual claims | The toolkit inventory resolved a challenge to the tool names. Token invalidation timing lacked direct evidence and remains unresolved. |
| Developer advocate | Three pairs of instructions with version labels hidden | Preferred the revised step in all three pairs. Flagged weaker success criteria, which informed the proposed destination check above. |

**How I handled disagreement.** One review flagged missing parent access in a Notion excerpt. The full guide already included that prerequisite, so I excluded the finding. The [review record](evaluation-rubric.md#independent-review-and-adjudication) documents what reviewers saw and how the versions were presented.

## How to read the scores

- **30 scenarios** covered provider questions, failures and regression fixtures. There were 16 passes, two partial results, three failures and nine blocked checks. A blocked check provides no evidence of correctness. [Cases](evaluation-cases.json) · [Row-level decisions](evidence-matrix.csv)
- **Ten weighted dimensions** assessed the one scorable live guide in the initial comparison. A critical permission error could block release regardless of score. The later six guides did not receive this full review. [Scoring rubric](evaluation-rubric.md) · [Ten audited claims](claims.csv)
- **Six follow-up attempts** used Gemini 3.5 Flash-Lite. Four used isolated storage and two ran on the public site. The app mix and time changed. This sample does not isolate the model’s effect. [Timings, sources and caveats](delivery-retest.md)

## What would change the decision?

Before expanding coverage, I would have developers attempt an unfamiliar integration without guidance from the team. I would record whether they chose a viable route, completed one authorized action or correctly identified a blocker, and where they needed help. A saved guide counts toward delivery. Only a successful action counts toward activation.

[Original release criteria](release-decision.md) · [Failure analysis](failure-analysis.md) · [Initial run data](runs.json) · [Product success metrics](../product-case-study.md#6-product-goals-and-success-metrics)
