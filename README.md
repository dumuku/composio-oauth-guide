# OAuth Guide for Composio

[**Live demo**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Full product case study**](docs/product-case-study.md) · [**Evaluation results**](docs/product-case-study.md#11-product-validation-and-evaluation) · [**Local setup**](#4-run-locally)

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

| Try it | What to look for |
|---|---|
| [Read public Slack channels](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels&audience=internal) | The guide recommends Composio Managed OAuth for an internal team. |
| [Add canvas creation](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels,create-canvases&audience=internal) | The additional permission requires a developer-owned app. Compare the setup effort and approval requirements. |
| [Research a new application](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) | Enter a public app name or domain, select **Find app**, then **Research OAuth setup** if no guide exists. Keep the tab open. Use **Share** to send the plan. |

## 3. What I Verified

I tested developer-owned OAuth apps across GitHub, Slack, Gmail and Shopify. All four connected. In two cases, permission failures looked like successful responses. That’s why each plan includes checks for the actions the developer needs.

In the [Asana evaluation](docs/quality-check.md), seven failed checks became incomplete answers. I corrected the [saved example](https://oauth-guide-chandra.suedeskink16.chatgpt.site/asana/) after finding that every task-creation plan also required deletion permission.

**All guides remain unverified.** I haven’t tested managed OAuth or production approvals end to end. Live research depends on region and free quotas. The demo allows 5 starts per visitor and 12 overall per rolling 24 hours. [Open a saved Linear plan](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal) without starting a run.

## 4. Run Locally

Use Node.js 22.13 or later. From the repository root, run

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The four curated guides need no keys or database. For simulated research, use `npm run dev:simulated` instead of `npm run dev` and open [localhost:3200](http://localhost:3200).

[Live research setup](docs/live-research.md) · [Technical decisions](docs/technical-decisions.md) · [Evidence checks](docs/research-reliability.md)
