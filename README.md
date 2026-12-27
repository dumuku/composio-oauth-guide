# OAuth Guide for Composio

[**Try live research**](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [**Product case study**](docs/product-case-study.md) · [**How I evaluated the agent**](docs/agent-evaluation/README.md) · [**Run locally**](#4-run-locally)

**Can my agent perform this action, who needs to approve it, and how long will setup take?** In [two of four setup investigations](docs/product-case-study.md#5-product-discovery-and-research), Slack and Shopify, the account connected but an action still failed a permission check.

I built a guide that researches an unfamiliar app, then uses the developer’s **intended actions and audience** to recommend a Composio setup route. It separates hands-on effort from approval time and gives the developer a way to test the requested action.

## 1. What changed after evaluation

| Developer problem | Evidence | Product decision |
|---|---|---|
| Research ended without a guide. | **1/6** initial attempts saved a guide. **6/6** follow-up attempts saved partial guides in 38–89 seconds. | Switched models and added a separate setup summary from Composio docs. [Inspect the runs](docs/agent-evaluation/delivery-retest.md) |
| A creation test also required deletion or archiving. | **60/72 → 0/72** creation plans included the extra operation when replaying the same three guides. | Verify the created item and leave cleanup to the owner. [Compare the instructions](docs/agent-evaluation/README.md#one-decision-in-detail) |
| A plausible guide gave the wrong next step. | The initial Notion guide scored **55/100**. A broader experimental workflow delivered **0/3** guides. | Held back the experimental changes and kept every guide unverified. [See the scoring rubric](docs/agent-evaluation/evaluation-rubric.md) |

**[How five specialist AI review roles informed the release](docs/agent-evaluation/README.md#what-the-five-review-roles-contributed)** · See the 30 evaluation scenarios, the blind comparison of three instruction pairs, and which findings I accepted or rejected.

**What the results mean.** The follow-up used a different mix of apps at a later time. Four runs used isolated storage and two ran on the public demo. All six guides flagged gaps. Delivery improved in this sample. End-to-end correctness and customer impact remain open.

## 2. Try the product

**Research an unfamiliar app.** Enter a public domain in the [demo](https://oauth-guide-chandra.suedeskink16.chatgpt.site/), choose **Find app**, then **Research OAuth setup**. Review the sources and unresolved questions before choosing actions. A repeat search opens the saved guide.

[Explore Airtable](https://oauth-guide-chandra.suedeskink16.chatgpt.site/airtable) · [Explore Figma](https://oauth-guide-chandra.suedeskink16.chatgpt.site/figma) · Both were generated on the public demo. Saved examples use no research quota.

**Compare two plans for the same Slack team.** [Reading channels](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels&audience=internal) can use managed OAuth. [Adding canvas creation](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack?capabilities=read-channels,create-canvases&audience=internal) requires `canvases:write`, missing from the documented managed configuration. The recommendation changes to a developer-owned app.

![Slack comparison showing how adding canvas creation changes the recommended OAuth route.](docs/images/slack-comparison.png)

Live research is region-dependent. Keep the tab open for up to 280 seconds. The demo allows five starts per visitor and 12 overall per rolling 24 hours.

## 3. Product decisions and evidence

I prioritized teams moving from a prototype to a customer-facing integration. A route that works for one developer can introduce approval or distribution requirements when customers connect.

| Question | Where to look |
|---|---|
| Who faces the highest cost of delay? | [Customer segments](docs/product-case-study.md#3-customer-segmentation-and-prioritization) · [User journey](docs/product-case-study.md#4-current-user-journey-and-pain-points) |
| What did real setup attempts reveal? | [Slack, GitHub, Gmail and Shopify investigations](docs/product-case-study.md#5-product-discovery-and-research) |
| When can developers skip registration? | [84 configurations](docs/product-case-study.md#8-key-product-decisions-and-trade-offs) across four curated apps yielded 18 managed, 33 custom and 33 uncertain recommendations. |
| How did I decide what to ship? | [Five review roles and 30 scenarios](docs/agent-evaluation/README.md) · [Asana before and after](docs/product-case-study.md#11-product-validation-and-evaluation) |
| What would I measure next? | [Independent task success and first successful action](docs/product-case-study.md#6-product-goals-and-success-metrics) · [Roadmap](docs/product-case-study.md#13-product-roadmap) |

## 4. Run Locally

Use Node.js 22.13 or later.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Curated guides need no credentials. For simulation, replace `npm run dev` with `npm run dev:simulated` and open [localhost:3200](http://localhost:3200).

[Live research setup](docs/live-research.md) · [Technical decisions](docs/technical-decisions.md) · [Evidence checks](docs/research-reliability.md)
