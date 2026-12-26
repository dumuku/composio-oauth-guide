# OAuth Guide for Composio

[Open the demo](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) · [Try Slack](https://oauth-guide-chandra.suedeskink16.chatgpt.site/slack/) · [See the Asana research example](https://oauth-guide-chandra.suedeskink16.chatgpt.site/asana/)

## The problem

It took me about 17 minutes to get a Gmail profile request working for one test user. I still couldn’t tell when I could launch to customers.

An agent developer needs to decide whether Composio’s managed OAuth covers the intended actions, which permissions to request and whose approval could delay launch. I built a guide that answers those questions before the developer starts registering an app.

## Who it serves

I segmented by audience because the same developer faces different decisions as an integration grows.

| Audience | Decision |
|---|---|
| Only me | What’s the shortest path to a working test? |
| My team | Can I install this myself, or do I need a workspace owner? |
| My customers | Do I need my own app, and what could delay rollout? |

## Try live research

Enter the name or domain of a public app outside the library and choose **Research OAuth setup**. Keep the tab open while the agent checks OAuth, reads documentation and writes the guide. The result includes sources, open questions and a link you can share. A repeat search reopens the saved guide. To inspect a live result immediately, open [the Linear plan](https://oauth-guide-chandra.suedeskink16.chatgpt.site/linear?capabilities=read-access&audience=internal).

## Try the decision in a minute

In Slack, select **Read public channels** for **My team**. The guide recommends managed OAuth. Add **Create canvases**. It switches to your own app because the managed configuration in the guide lacks `canvases:write`.

Compare both routes, inspect the blocker and follow the steps. Share the URL with a teammate to preserve the same choices.

## What shaped the MVP

| What I observed | Product decision |
|---|---|
| Slack let me register an app I couldn’t install. | Show who can unblock installation and what the agent can prepare. |
| GitHub showed seven scopes after I cleared the selection. The cause is unresolved. | Ask the developer to check the actual grant. |
| Gmail worked in testing. Production verification was still open. | Separate hands-on effort from approval waits. |
| Shopify returned zero products and zero checkouts. The store was empty, but checkout logs showed a 403. | Test the requested action and explain how to spot a permission failure. |

## Research beyond the library

For a new app, the agent checks OAuth support, researches setup and approvals, then writes a sourced guide. One guide supports multiple audiences and action sets. Changing a selection requires no further model call.

The public demo includes four curated guides and an edited example from a real Asana run. Live research is available in supported locations, subject to free quotas. The demo allows five starts per visitor and twelve in total per rolling 24 hours. All guides remain **Unverified**. Managed connections and production approvals haven’t been tested end to end.

## Quality and success

I reviewed two Asana outputs against 60 criteria. Across the 57 shared checks, passes rose from 21 to 25 and failures fell from 14 to 5. The new guide still required deletion to prove task creation. I corrected that in the demo. [Review the evidence and limitations](docs/quality-check.md).

My primary metric would be the share of developers who choose a viable route or identify the blocker and correct next step without help. I’d compare against provider docs alone and track decision time and missed blockers.

## Path to 100 apps

Prioritize unsuccessful searches, generate drafts in batches and review high-risk claims before marking a guide verified. Recheck changed sources first. Expand action coverage where missing permissions most often block users.

## Run locally

With Node.js 22.13+, run `npm ci` and `npm run dev`. Open [localhost:3000](http://localhost:3000). The four curated guides need no keys.

[Live research setup](docs/live-research.md) · [Technical decisions and demo build](docs/technical-decisions.md) · [Quality checks](docs/quality-check.md)
