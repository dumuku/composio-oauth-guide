# OAuth Guide for Composio

[**Live Application**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Product Case Study**](docs/product-case-study.md) · [**Agent Evaluation**](docs/agent-evaluation/README.md) · [**Local Setup**](#4-run-locally)

## 1. Executive Summary

### The Problem

Developers building AI agents often commit to integration timelines before they know which permissions they need, whether they must register an OAuth app or who must approve access. A working prototype can still leave a customer launch blocked.

### Target Customers

I segmented developers by **who will use the integration**. The audience can change who approves access and whether the provider reviews the app.

- **Individual developers** need the minimum permissions to test a prototype.
- **Internal development teams** need to know who can authorize a rollout.
- **Customer-facing product teams** need to plan for external access, distribution and review.

I prioritized **customer-facing teams** because a late approval requirement can put a launch commitment at risk.

### The Solution

I built **OAuth Guide for Composio** to help developers assess integration feasibility before committing engineering resources.

**Application + Required Capabilities + Intended Audience**<br>
↓<br>
**Personalized, Shareable OAuth Integration Plan**

Each plan compares Composio Managed OAuth with registering an app, separates hands-on effort from approval time and provides step-by-step setup and validation guidance.

### MVP Scope and Prioritization

| **4** | **12** | **3** | **On demand** |
|:---:|:---:|:---:|:---:|
| Curated applications | Capabilities mapped | Customer segments | AI-powered research |

| MVP priority | Evidence behind the decision |
|---|---|
| Recommend the simplest viable setup | Of [84 modeled configurations](docs/product-case-study.md#8-key-product-decisions-and-trade-offs), **18** could use managed OAuth, **33** required a developer-owned app and **33** had uncertain coverage. |
| Identify approvals early | For developer-owned OAuth apps, approval requirements varied by audience across [all four providers](docs/product-case-study.md#5-product-discovery-and-research). |
| Verify the intended action | All four accounts connected. In **2 of 4** investigations, Slack and Shopify responses masked permission errors. |
| Research unfamiliar applications | The agent uses provider and Composio documentation to draft guides beyond the curated library, with sources and gaps visible. |

### Success Measurement

**Developer activation** is the primary business outcome. Independent task success is an earlier signal. A developer can identify a blocker and take the right next step before the first successful action.

| Dimension | Success metric | Status |
|---|---|---|
| Developer activation | Share of developers with feasible tasks who successfully run their intended action within the study window | Proposed |
| Time to value | Median time to first successful action, with approval waits reported separately | Proposed |
| Abandonment | Share of feasible setups abandoned, excluding pending approvals | Proposed |
| Guidance quality | Share of guides accepted by a majority of AI reviewers | Evaluated |

**[Evaluation results](docs/agent-evaluation/reliability-optimization.md).** In a local comparison on five unfamiliar apps, the agent delivered **5/5** partial guides, up from **3/5**. In a follow-up blind review, AI reviewers accepted **2/5** guides with caveats, below my **4/5** target. I kept generated guides unverified. Customer impact remains unmeasured.

### Future Scope and Scalability

| Priority | Focus | Rationale |
|---|---|---|
| **P0 — Reliability** | Verify permissions for each action | All **33** uncertain configurations came from GitHub and Gmail. I’d start there. |
| **P1 — Coverage** | Expand toward 100 applications, additional capabilities and customer segments | Use unsuccessful searches and repeated requests to prioritize demand. |
| **P2 — Automation** | Assist registration and track approvals | Prioritize the steps where developers repeatedly stall or abandon setup. |

*The following sections cover the demo, evidence and limitations. The [full case study](docs/product-case-study.md) details the research, product decisions and roadmap.*

## 2. Try the Product

**Compare two Slack plans.** [Reading public channels](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels&audience=internal) can use managed OAuth (**5–15 min**). [Adding canvas creation](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels,create-canvases&audience=internal) requires `canvases:write`, so the guide recommends registering an app (**15–45 min**). Both estimates exclude approval waits.

![Slack plans for the same team. Adding canvas creation changes the recommendation from managed OAuth to a developer-owned app.](docs/images/slack-comparison.png)

**Research a new application.** Enter a public domain in the [live demo](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) and select **Find app** → **Research OAuth setup**.

**[Open the Cal.com plan](https://oauth-guide-chandra.suedeskink16.chatgpt.site/cal-com?capabilities=read-booking-attendees&audience=external&route=own-app).** The public demo saved this partial guide in **30 seconds**. I reopened the shared link and confirmed it preserved the action, audience and OAuth route. The guide flags seven unconfirmed claims.

## 3. Evidence and Limitations

| What I tested | What I learned |
|---|---|
| [Hands-on setup](docs/product-case-study.md#5-product-discovery-and-research) across Slack, GitHub, Gmail and Shopify | The agent narrowed 47 Slack permissions to one and listed channels successfully. I handled credentials and consent for Slack. |
| [Validation instructions](docs/agent-evaluation/README.md#one-decision-in-detail) across three generated guides | I separated creation from cleanup. On replay, plans asking developers to delete or archive an item fell from **60/72 to 0/72**. |
| [Research efficiency](docs/agent-evaluation/reliability-optimization.md) on five unfamiliar applications | With shorter excerpts and targeted corrections, median time to completion or failure fell from **39.6 to 20.7 seconds**. Median input tokens fell **69%** in local tests. |

**All guides remain unverified.** Three AI reviewers identified a Gong transcript test that lacked the required permission. The final prompt has yet to be rescored. Managed OAuth and production approvals still need end-to-end testing.

## 4. Run Locally

Use Node.js 22.13 or later. The four curated guides need no credentials.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For simulated research, replace `npm run dev` with `npm run dev:simulated` and open [localhost:3200](http://localhost:3200).

Live research availability varies by region. Keep the tab open for up to 4 minutes 40 seconds. The demo allows 5 starts per visitor and 12 overall per rolling 24 hours.

[Live research setup](docs/live-research.md) · [Technical decisions](docs/technical-decisions.md) · [Evidence checks](docs/research-reliability.md)
