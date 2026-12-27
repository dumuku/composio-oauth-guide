# OAuth Guide for Composio

[**Back to README**](../README.md) · [**Live demo**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Research agent evaluation**](agent-evaluation/README.md) · [**Source repository**](https://github.com/dumuku/composio-oauth-guide)

**Can a developer skip OAuth registration?** Across 84 configurations, the guide recommended skipping registration in 18, required a developer-owned app in 33 and flagged uncertain coverage in 33. I designed the product to explain what would change that decision.

[Customer problem](#2-problem-statement) · [Hands-on research](#5-product-discovery-and-research) · [Product decisions](#8-key-product-decisions-and-trade-offs) · [AI strategy](#10-ai-agent-strategy) · [Evaluation results](#11-product-validation-and-evaluation) · [Roadmap](#13-product-roadmap) · [Setup](#14-getting-started-and-supporting-documentation)

## 1. Executive Summary

### The Problem

Developers building AI agents often commit to integration timelines before understanding the permissions, engineering effort and approval dependencies involved. This creates planning uncertainty, increases implementation costs and can lead to integration abandonment.

### Target Customers

I segmented customers based on their intended audience, a key determinant of integration complexity and approval requirements.

The MVP prioritizes three customer segments:

- **Individual developers** — Prototyping and personal use.
- **Internal development teams** — Organizational deployment.
- **Customer-facing product teams** — Commercial deployment.

### The Solution

I built **OAuth Guide for Composio** to help developers assess integration feasibility before committing engineering resources.

The product translates three inputs into a personalized, shareable integration plan.

**Application + Required Capabilities + Intended Audience**  
↓  
**Personalized OAuth Integration Plan**

Each plan covers authentication recommendations, capability coverage, implementation effort, approval timelines, potential blockers and step-by-step execution guidance.

### MVP Scope and Prioritization

| **4** | **12** | **3** | **On-demand** |
|:---:|:---:|:---:|:---:|
| Curated applications | Capabilities mapped | Customer segments | AI-powered research |

I prioritized functionality that directly influences integration feasibility, delivery timelines and successful implementation.

| MVP priority | Supporting evidence and rationale |
|---|---|
| Capability-based recommendations | Changing capabilities altered the recommended authentication route in **2 of 4 applications**. |
| Audience-specific guidance | Approval requirements varied by audience across **all 4 applications** for developer-owned OAuth. |
| Functional validation | **2 of 4 investigations** revealed permission failures concealed by seemingly successful responses. |
| AI-powered guide generation | Enables on-demand coverage beyond the curated library and supports expansion toward 100 applications. |

### Success Measurement

I defined success across four dimensions, covering product reliability and business impact.

| Success dimension | Key metric | Status |
|---|---|---|
| Guidance quality | Accuracy, completeness and actionability | Initially evaluated |
| Developer activation | Independent task success rate | Proposed |
| Time to value | Time to first successful integration | Proposed |
| Developer retention through setup | Integration abandonment rate | Proposed |

**The initial Asana review** found fewer failures on the second run, from 14 to 5 across 57 comparable checks. Only four original failures became passes. Incomplete answers increased from 16 to 21, so I withheld verification.

**The cross-app evaluation** exposed two separate problems. I removed an unnecessary delete or archive instruction from 60 of 72 creation plans. After a hosted model change, six of six fresh requests saved partial guides, up from one of six initial attempts. I tracked [delivery and guide quality separately](agent-evaluation/README.md) because a successful generation can still leave developers with an unsupported step.

### Future Scope and Scalability

| Priority | Focus | Prioritization rationale |
|---|---|---|
| **P0 — Reliability** | Improve guidance accuracy and verification | Address identified quality gaps before scaling. |
| **P1 — Coverage** | Expand to 100 applications, additional capabilities and customer segments | Prioritize unmet demand, unsuccessful searches and adoption patterns. |
| **P2 — Automation** | Assisted registration, approval tracking and persistent progress | Address recurring execution bottlenecks identified through customer usage. |

The strategic objective is to **improve developer activation, reduce integration abandonment and accelerate time to value for Composio customers.**

*Subsequent sections detail the customer research, product decisions, prioritization methodology, evaluation findings and product roadmap.*

[**Live Application**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Explore an AI-generated Guide**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal)

## 2. Problem Statement

A developer finds an application in Composio’s toolkit directory. Before promising a launch date, the team needs to know whether one connection can perform every required action and who can authorize access.

Registering an unnecessary OAuth app wastes engineering time. Assuming managed coverage without checking permissions can force a team to repeat setup or revise a customer commitment.

**Where I’d put this in Composio.** I’d introduce the guide on the toolkit page, carry the chosen actions into authentication setup and end with a test of the first intended operation. The business question is whether more developers reach that operation successfully.

## 3. Customer Segmentation and Prioritization

I’d prioritize **teams moving a working prototype into customer-facing deployment**. They face the greatest change in distribution requirements and may already have made a delivery commitment. This is a hypothesis about the consequences of delay. I haven’t measured demand or revenue by segment.

| Segment | Decision to support | Evidence from the guides |
|---|---|---|
| Customer-facing teams | Can an external customer connect? | Shopify distinguishes a single-merchant installation from public distribution. |
| Internal teams | Who can authorize rollout? | All four developer-owned routes flag administrator or owner involvement for internal use. |
| Individual developers | What’s the minimum access for a test? | One Slack permission was enough to list channels in my test. |

## 4. Current User Journey and Pain Points

**Discover a toolkit → Choose authentication → Configure access → Obtain approval → Execute an action**

| Where teams lose time | Intervention | Outcome to measure |
|---|---|---|
| Choosing the wrong OAuth route | Compare permissions before registration | Fewer restarts |
| Discovering approvals late | Name the owner and separate waiting time from work | Fewer unexpected blockers |
| Treating a connection as proof of success | Verify the intended action and expected result | More working integrations |

## 5. Product Discovery and Research

I used agents to attempt real setup with developer-owned apps. I selected four providers to investigate permissions, workspace policy, production verification and distribution. These observations informed product design. They do not establish how often developers encounter each problem.

| Investigation | What the agent did | Where I took over |
|---|---|---|
| [Slack](../guides/slack.json) | Reused an existing app, configured the redirect, reduced 47 preselected scopes to one and ran two checks. | Entered the client secret and granted consent. |
| [GitHub](../guides/github.json) | Cleared seven scopes and handled a client secret with my permission. | Signed in and authorized secret generation. I subsequently reserved credential handling for developers in the product. |
| [Gmail](../guides/gmail.json) | Enabled the API, added a test user, removed 11 preselected scopes and ran two checks. | Completed account verification, entered the secret and granted consent. |
| [Shopify](../guides/shopify.json) | Created the app, removed 35 of 36 preselected scopes and checked four read-only operations against provider logs. | Prepared the trial store, entered credentials and installed the app. |

### What Changed in the Product

**All four connections succeeded. Two exposed misleading responses.** Slack returned HTTP 200 with a missing-permission error. Shopify confirmed zero products, but a checkout count of zero concealed an access denial. I added operation-specific tests and recovery steps.

GitHub still displayed seven scopes after we cleared them. The cause remains unresolved, so the guide asks developers to inspect the actual grant. Gmail connected in about 17 minutes for a test user. Production timing remained unknown, so the guide separates active work from approval waits.

## 6. Product Goals and Success Metrics

**Independent task success** is my primary measure of guide usefulness. It is an early indicator of activation. A developer who identifies a legitimate blocker and takes the right next step can succeed at planning without activating an integration.

| Proposed metric | Definition |
|---|---|
| Independent task success | Share of assigned tasks where the developer chooses a viable route or identifies a verified blocker, then takes the correct next step unaided |
| Developer activation | Share of developers with feasible tasks who execute the intended action successfully within the study window |
| Time to value | Median time from setup start to first successful operation, with approval waits reported separately |
| Abandonment | Share of feasible attempts abandoned during setup, excluding pending approvals |
| Critical guidance error rate | Share of reviewed plans with an error that could block launch, request unnecessary access or misreport success |

I’d assign equivalent tasks across all three segments to two groups, one using the guide and one using provider and Composio documentation alone. I’d compare outcomes by audience and report blocked tasks separately. **Customer impact remains unmeasured.**

## 7. Proposed Solution and Product Experience

Select the app, actions and audience. The guide compares OAuth routes, identifies approval owners and shows how to configure, test and share the plan.

![Slack recommendations for an internal team before and after adding canvas creation.](images/slack-comparison.png)

| Slack requirements for the same team | Route | Estimated active work |
|---|---|---:|
| [Read public channels](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels&audience=internal) | Managed OAuth | 5–15 min |
| [Also create canvases](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels,create-canvases&audience=internal) | Developer-owned OAuth | 15–45 min |

Canvas creation requires `canvases:write`, absent from the managed configuration documented in the guide. The team can defer that feature or register its own app. The ranges estimate work from setup steps and the assisted investigation. Neither is a measured end-to-end duration. Workspace approval may add time to either route.

## 8. Key Product Decisions and Trade-offs

I checked the [recommendation rules](../lib/route.ts) for every nonempty action combination and audience in the four guides. **4 apps × 7 action combinations × 3 audiences = 84 configurations.**

| Application | Managed sufficient | Own app required | Managed coverage uncertain |
|---|---:|---:|---:|
| Slack | 9 | 12 | 0 |
| GitHub | 9 | 0 | 12 |
| Gmail | 0 | 0 | 21 |
| Shopify | 0 | 21 | 0 |
| **Total** | **18** | **33** | **33** |

These are modeled configurations. They carry equal weight here, regardless of actual customer demand.

- **Prefer managed OAuth when sufficient.** This avoids registration in 18 configurations. I keep both routes visible so developers can assess the cost of owning an app.
- **Treat every selected action as required.** Nine Slack configurations had partial managed coverage. Developers must remove optional actions to explore a simpler route.
- **Expose uncertainty.** All 33 unresolved cases came from Gmail and GitHub. I’d verify those managed grants first. Recommending a documented custom path is different from proving it’s mandatory.

## 9. MVP Scope and Prioritization

| Priority | Investment | Reason |
|---|---|---|
| P0 | Personalized route and approval assessment | The recommendation varied by action in two guides. Approval guidance varied by audience in all four. |
| P0 | Registration, approval and functional checks | Two investigations surfaced misleading success signals. |
| P0 | Live research, citations and reusable guides | Customers need a path when the app falls outside the curated library. |
| P1 | Shareable configurations | The developer and the person approving access can review the same requirements. |

I deferred manual scope editing, persistent progress and automatic registration. I’d prioritize them only after observing where customers lose time or abandon setup.

## 10. AI Agent Strategy

**Research once per application. Personalize through rules.** Each curated guide supports 21 combinations of actions and audiences. Recalculating a plan or reopening a saved guide requires no additional model call.

| Stage | What the agent does | How the product handles risk |
|---|---|---|
| Identify | Confirm app identity, OAuth support and Composio availability. | Resolve ambiguous names before continuing. Stop if OAuth support cannot be established. |
| Investigate | Research actions, scopes, registration, workspace policies and review requirements. | Distinguish provider approval from workspace distribution and marketplace listing. |
| Consolidate | Produce a sourced guide with prerequisites, blockers and action-level tests. | Allow one targeted correction. Flag weak claims and leave unsupported deadlines unknown. |

The hosted workflow uses **Gemini 3.5 Flash-Lite and Tavily**, with up to four logical model calls including the correction and a 280-second deadline. Rules calculate the route, coverage and effort. Developers handle credentials, consent and final testing. The research agent does not register apps or connect accounts.

I distinguish **tested**, **documented**, **inferred** and **uncertain** claims. Inference is limited to curated guides. A complete guide can still contain unsupported instructions. All guides retain **Unverified** status pending review.

[Research workflow](technical-decisions.md) · [Evidence checks](research-reliability.md)

## 11. Product Validation and Evaluation

### 11.1 What Changed Between Asana Runs

I selected Asana because it was outside the curated library. I reviewed the original saved guide, revised the research instructions and publication checks, then generated a fresh guide using the same requested model and domain.

| Original problem | Intervention | What I saw in the fresh guide |
|---|---|---|
| A profile lookup stood in for task validation. | Require a separate test for each action and check for unrelated operations. | The read test checked a known task’s ID and title. The creation test still required deletion. |
| A response target became a 5–7 business-day approval estimate. | Require retrieved provider text to support a final decision window. | The guide left the approval deadline open. |
| Setup delegated credential handling to an agent. | Flag secret-handling instructions for correction and reserve credential entry for the developer. | The revised instructions kept the secret with the user. |

The first run used four model requests including a retry. The fresh run used four including a correction. Searches rose from eight to ten. Both runs opened 12 pages. Live evidence, retry behavior and measurement conditions differed, so I cannot isolate the effect of any individual change.

### 11.2 Results and Release Decision

I applied the same 60 criteria to both developer-facing outputs before manual edits. The revised guide dropped update and standalone deletion. I excluded the three affected checks from both totals and gave no credit for reduced scope.

| Outcome | Original | Revised |
|---|---:|---:|
| Passed | 21 | 25 |
| Failed | 14 | 5 |
| Incomplete | 16 | 21 |
| Unknown | 6 | 6 |
| **Comparable checks** | **57** | **57** |
| Observed time to result | 130 s | 188 s |

**I withheld verification.** Of 14 original failures, four passed, seven became incomplete and three still failed. Two previously incomplete checks failed. The observed 58-second increase compares a client measurement with an evaluation harness measurement. Neither run establishes typical latency.

### 11.3 What the Score Missed

All **42 permission summaries** matched their declared actions. Yet **24 of 24 task-creation plans** told developers to delete the new task, which requires separate permission. That single issue accounted for four of the five remaining failures.

I changed the [saved Asana example](https://oauth-guide-chandra.suedeskink16.chatgpt.site/asana/) to verify the returned task ID and title in the provider interface, leave optional cleanup to the owner and confirm workspace access before consent. I did not execute live Asana operations. The correction applies to that example only.

**Next release criterion.** Review every setup, validation and cleanup operation against the requested permissions. Hold verification if any required instruction needs undeclared access.

[All 60 scoring decisions](asana-checks.csv) · [Evaluation report](quality-check.md)

### 11.4 Hosted Generation and Reuse

The first Linear attempt stopped after **69 seconds**. Two temporary service errors consumed half the available model calls. I separated retries from research steps.

The next attempt produced a [partial guide with five sources](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal) in **182 seconds**, using four model calls, ten searches, twelve page reads and twelve reported search credits. A repeat search reopened the saved guide without another research run.

This verified the hosted flow and reuse. The guide still flagged unresolved claims. I did not connect a Linear account or measure monetary cost.

### 11.5 What I shipped after testing unfamiliar applications

I separated two decisions. Could a developer safely follow a generated plan? Could the agent reliably produce one?

I replayed 126 configurations from unedited Asana, Linear and Notion guides. Of 72 plans involving creation, 60 also told the developer to delete or archive an item. The revised validation step removed those instructions while retaining the creation tool in all 72 plans. One blind AI reviewer preferred the revised step for each application but flagged the loss of provider-specific detail.

In the initial Gemini 3.6 Flash comparison, the original workflow returned one partial guide in three attempts. The candidate returned none. Both failed on Todoist, the held-out application. I held back the candidate’s prompt, search and retry changes. I shipped the validation check alongside a recovery link to documentation the agent had actually opened.

[Five specialist review roles and decisions](agent-evaluation/README.md#what-the-five-review-roles-contributed) · [Original scorecard](agent-evaluation/evaluation-overview.md) · [30 scenarios](agent-evaluation/evidence-matrix.csv)

### 11.6 Restoring delivery for unfamiliar apps

Five of six initial requests ended without a saved guide. I switched the hosted model to Gemini 3.5 Flash-Lite and added a separate quick setup card. When Composio’s catalog and toolkit page agree, developers can inspect the route and source even if generation stops. This card never counts as a generated guide.

All six follow-up requests saved partial guides in 38–89 seconds. Four used isolated storage. [Airtable](https://oauth-guide-chandra.suedeskink16.chatgpt.site/airtable) and [Figma](https://oauth-guide-chandra.suedeskink16.chatgpt.site/figma) started as cache misses on the public demo and reopened on a second lookup. Three apps were new to the comparison and service conditions may have changed, so the retest cannot isolate the effect of the model.

**Release decision.** Keep live research available with explicit gaps. Keep verification pending until an authorized developer can complete the intended action. [Run-by-run results and remaining questions](agent-evaluation/delivery-retest.md)

**Latest round.** On six other unfamiliar apps, that hosted version delivered three guides and a revised version delivered six, with a median time of 21 instead of 40 seconds on the five planned apps. Quality still missed the release gates. [Causes, changes and scorecard](agent-evaluation/reliability-optimization.md)

## 12. Limitations and Risks

| Risk | Decision |
|---|---|
| Managed access and production approvals remain untested end to end. | Verify high-demand routes against authorized accounts before claiming readiness. |
| A stale source can affect every plan for an app. | Prioritize changed scopes, distribution rules and review timelines for revalidation. |
| One application cannot establish comparative research quality. | Run the pending [paired benchmark](../eval/METHODOLOGY.md) across 43 checks, including 23 critical checks. |
| Quotas and regional availability can interrupt research. | Preserve saved guides and surface incomplete results explicitly. |

## 13. Product Roadmap

### First — Establish Reliability

I’d prioritize the unresolved Gmail and GitHub grants and the permissions needed by validation steps. I’d adopt the staged workflow over a single prompt only if the paired benchmark shows fewer critical failures, no additional wrong answers and equal or better claim accuracy.

### Next — Scale Toward 100 Applications

I’d rank apps by unsuccessful searches and repeated requests, then expand in reviewed batches. I’d use unsupported actions and recurring policy exceptions to decide which capabilities and customer segments to add.

**Illustrative capacity scenario.** I used the successful Linear run as a single example to estimate the workload for 100 new guides.

| Resource | One observed run | 100 equivalent runs |
|---|---:|---:|
| Model calls | 4 | 400 |
| Web searches | 10 | 1,000 |
| Page reads | 12 | 1,200 |
| Tavily credits | 12 | 1,200 |
| Sequential generation time | 182 seconds | 5 hours 3 minutes 20 seconds |

The estimate excludes failures, quota delays, human review and maintenance. With the demo capped at 12 starts per rolling 24 hours, the 100th attempt could start no earlier than day nine. I’d track **review minutes and cost per verified guide** before committing to a rollout schedule.

### Then — Automate Repeated Work

If approval waits drive abandonment, I’d prioritize saved progress and reminders. If developers repeatedly restart registration, I’d prioritize assisted setup while keeping credentials and consent with the developer.

## 14. Getting Started and Supporting Documentation

[Live application](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [Source repository](https://github.com/dumuku/composio-oauth-guide) · [Local setup](../README.md#4-run-locally)

1. Compare the two [Slack scenarios](#7-proposed-solution-and-product-experience) and inspect the setup responsibilities.
2. Enter a public app name or domain. Select **Find app**, then **Research OAuth setup** for an unfamiliar app. Keep the tab open for up to 280 seconds.
3. Review sources, unresolved claims and approval owners. Select **Share** to preserve the plan.

Live research is region-dependent and limited to 5 starts per visitor and 12 overall per rolling 24 hours. The [Linear result](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal) and [reviewed Asana example](https://oauth-guide-chandra.suedeskink16.chatgpt.site/asana/) are available without starting another run.

[Local live research configuration](live-research.md) · [Architecture and deployment](technical-decisions.md) · [Research reliability](research-reliability.md)
