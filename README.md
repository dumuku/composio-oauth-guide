# OAuth Guide for Composio

[**Live demo**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Product case study**](docs/product-case-study.md) · [**Evaluation**](docs/product-case-study.md#11-product-validation-and-evaluation) · [**Local setup**](#4-run-locally)

**Can a developer skip OAuth registration?** Of [84 configurations](docs/product-case-study.md#8-key-product-decisions-and-trade-offs), the guide identified **18** where managed OAuth sufficed, **33** requiring a custom app and **33** with uncertain coverage.

[Read Slack channels](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels&audience=internal) · [Add canvas creation](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels,create-canvases&audience=internal)

![Slack plans for the same team. Reading channels uses managed OAuth. Adding canvas creation requires a developer-owned app.](docs/images/slack-comparison.png)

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

**Initial evaluation results:** Across 57 comparable checks on two generated guides for the same application, failures decreased from **14 to 5**, while passes increased from **21 to 25**. Further validation is required to establish broader reliability and customer impact.

### Future Scope and Scalability

| Priority | Focus | Prioritization rationale |
|---|---|---|
| **P0 — Reliability** | Improve guidance accuracy and verification | Address identified quality gaps before scaling. |
| **P1 — Coverage** | Expand to 100 applications, additional capabilities and customer segments | Prioritize unmet demand, unsuccessful searches and adoption patterns. |
| **P2 — Automation** | Assisted registration, approval tracking and persistent progress | Address recurring execution bottlenecks identified through customer usage. |

The strategic objective is to **improve developer activation, reduce integration abandonment and accelerate time to value for Composio customers.**

*Subsequent sections detail the customer research, product decisions, prioritization methodology, evaluation findings and product roadmap.*

[**Live Application**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Explore an AI-generated Guide**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal)

## 2. Try the Product

**Compare the Slack plans above.** Canvas creation requires `canvases:write`, missing from the documented managed configuration. Select **Setup guide** or **Share**.

**Research a new app.** Enter a public domain in the [demo](https://oauth-guide-chandra.suedeskink16.chatgpt.site/), select **Find app**, then **Research OAuth setup**. Keep the tab open for up to 4 min 40 s. [Linear](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal) took 3 min 2 s.

Availability varies by region. The demo allows 5 starts per visitor and 12 overall per rolling 24 hours.

## 3. Evidence and Limitations

**[Research agent evaluation](docs/agent-evaluation/evaluation-overview.md)** · Replaying three generated guides exposed an extra deletion or archive instruction in 60 of 72 creation plans. The revised check removed all 60.

**[Live research retest](docs/agent-evaluation/delivery-retest.md)** · Only one of six initial attempts saved a guide. After switching models, six fresh attempts saved partial guides in 38–89 seconds, including [Airtable](https://oauth-guide-chandra.suedeskink16.chatgpt.site/airtable) and [Figma](https://oauth-guide-chandra.suedeskink16.chatgpt.site/figma) on the public demo. All six flagged details that still need verification.

All four developer-owned apps connected. Slack and Shopify still masked permission failures, so I added action-level checks.

Only four of 14 original Asana failures became passes. I corrected the [saved example](https://oauth-guide-chandra.suedeskink16.chatgpt.site/asana/) after all 24 creation plans required deletion permission. [Review the evidence](docs/product-case-study.md#11-product-validation-and-evaluation).

All guides remain **Unverified**. Managed OAuth and production approvals remain untested end to end. [Activation](docs/product-case-study.md#6-product-goals-and-success-metrics) requires a successful action.

## 4. Run Locally

Use Node.js 22.13 or later.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Curated guides need no credentials. For simulation, replace `npm run dev` with `npm run dev:simulated` and open [localhost:3200](http://localhost:3200).

[Live research setup](docs/live-research.md) · [Technical decisions](docs/technical-decisions.md) · [Evidence checks](docs/research-reliability.md)
