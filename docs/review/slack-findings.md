# Slack guide: evidence for review

This document supports the review of [slack-guide.md](slack-guide.md). The guide is **Unverified** until the owner approves it.

"Run" means the hands-on run on 24 December 2026. "Docs" means official Slack and Composio pages, read on the same day.

## 1. What happened to each finding

| Finding | Result | Basis | Reasoning |
|---|---|---|---|
| Slack and Slackbot are different toolkits | Incorporated | Run and docs | The run chose Slack. Slackbot acts as a bot. |
| User scopes, not bot scopes | Incorporated | Run and docs | The run used only User Token Scopes. The guide does not claim that bot scopes can't work, because nobody tested that. |
| 47 preselected scopes, reduced to `channels:read` | Incorporated | Run and docs | Enough for listing public channels. Reading messages also needs `channels:history`. |
| `SLACK_LIST_ALL_CHANNELS` succeeded | Incorporated | Run | Its check is marked Tested, only for your own app. The whole action also reads messages, so it is not. |
| `SLACK_FETCH_TEAM_INFO` refused with HTTP 200 and `missing_scope` | Incorporated | Run and docs | Used as the check that access is limited. No action in the guide needs `team:read`. |
| Redirect URL and separate Save URLs button | Incorporated | Run and docs | The guide says to copy the URL from your own form. |
| Hidden consent window, stalled at Initiated | Incorporated | Run | Described as something we saw once. |
| About 6 minutes until Active | Incorporated | Run | Never shown as the full setup time. The app already existed and an agent helped. |
| Composio preselects Legacy | Corrected | Run and docs | It depends on when the project was created. |
| 15-message limit for "certain commercially distributed" apps | Corrected | Docs | It covers two methods, for unlisted apps installed outside their own organization after 29 May 2025. See section 5 for the exceptions. |
| 60 business days for Slack's review | Corrected | Docs | Our own first version added up typical times and showed them as a maximum. Slack guarantees no maximum. |
| No approval for "Only me" | Decided by the owner | Docs | The guide assumes that you own the workspace, and says so. In a company workspace, one person can need approval too. Troubleshooting covers that. |
| Check `successful: true` in the response | Corrected | Docs | Also our own error. A session returns `result_type` with `completed` or `failed`. |
| What counts as commercial | Corrected | Docs | Slack's API terms call an app commercial as soon as users could pay for the product, even if the Slack app is free. |
| Workspace approval, distribution, Marketplace review | Incorporated | Docs | Never attempted. |
| Message triggers never fire on Standard | Incorporated | Docs | A reason to pick Legacy or your own app. |
| Whether triggers still need the Verification Token | Uncertain | Docs disagree | See section 6. |
| Dashboard help link opens Slack's developer homepage | Excluded | Run | It does not help anyone finish the setup. |
| Sending messages and creating canvases | Added | Docs | Not part of the run. Composio says that canvas tools work with neither of its Slack apps. |
| Searching | Excluded | Not tested | It appears only where Standard and Legacy differ. |

## 2. Where sources disagree

| Topic | Disagreement | We rely on |
|---|---|---|
| Who gets the 15-message limit | The May 2025 change page says "commercially distributed" apps. The method reference says any unlisted app outside its own organization. Both exempt installations from before 29 May 2025. | The method reference. It is current and specific. |
| Normal maximum per request | `conversations.history` says 999. The change page says 1,000. | 999, from the method itself. |
| Workspaces before a Marketplace submission | The guidelines also mention 20 monthly active users. The review page and the September 2026 change say 10 active workspaces. | The review page and the newer change. |
| Charging before approval | The API terms forbid commercial distribution without the Marketplace or a partner agreement. The guidelines allow charging before approval if you intend to list the app. | Both. We read the guidelines as the exception for apps on their way to the Marketplace. |
| Default managed app | Composio's November 2026 change says Legacy. Its guide page says Standard for projects created from 1 December 2026. | The guide page. The run's project showed Legacy. |
| Approval for your own app | Composio's page suggests that your own app avoids it. Slack's help page mentions approval for internal apps. | Slack, because Slack enforces it. |
| Redirect URL | Composio's pages show two paths. The run showed `/api/v1/auth-apps/add`. | The form in your own dashboard. |
| Wording for creating an app | Slack, Composio and the run each show other buttons. | A description of the choice, not a button name. |

## 3. Evidence labels

The guide has 86 labelled claims. Times are counted separately, because they use their own labels.

| Label | Claims | Where |
|---|---|---|
| Tested | 9 | 7 own-app steps, connecting your own workspace, and the browser an agent needs |
| Documented | 71 | Everything else |
| Inferred | 5 | See below |
| Uncertain | 1 | Whether triggers still need the Verification Token |

Each of the 5 inferences shows its reasoning in the guide:

1. Standard can send messages.
2. One connection can hold several scopes.
3. The Verification Token field belongs to an older setup.
4. An agent can complete the managed form in a browser.
5. An app that only reads channels may not qualify for the Marketplace.

Of the 33 times, 6 are estimates (all of them working time), 11 are documented and 16 are unknown. No approval wait is an estimate.

## 4. Standard or Legacy

| | Standard | Legacy |
|---|---|---|
| Approved by Slack | Yes, no warning | No. Users see a warning, and some workspaces block it |
| Reading messages | Up to 999 per call | 15 per call, about once a minute |
| Four new-message triggers | Never fire | Work |
| Search | Paid Slack plans only | Also on the free plan |
| Default | Projects created from 1 December 2026 | Older projects |
| Pick it for | Reading channels and sending messages | New-message triggers, or search on the free plan |

They are not interchangeable. Switching needs a new auth config, and every user must connect again.

## 5. Slack's 15-message limit

It covers only `conversations.history` and `conversations.replies`. Listing channels and sending messages are not affected. It applies to unlisted apps created after 29 May 2025, and to new installations of older apps.

| Installation | Messages per request | Requests per minute |
|---|---|---|
| Your own app, inside the organization that created it | 999 | 50 or more |
| Your own app, installed in a customer's workspace after 29 May 2025, not in the Marketplace | 15 | 1 |
| Your own app, after Marketplace approval | 999 | 50 or more |
| Any app, installed before 29 May 2025 | 999 | 50 or more |
| Composio Standard | 999 | Not stated. Composio can also limit its shared apps |
| Composio Legacy | 15 | About 1 |

These figures are for `conversations.history`. For `conversations.replies`, the normal maximum is 1,000.

Recovery: wait for the seconds in `Retry-After`, then continue with the cursor. If the error code is 7800, the limit is Composio's.

## 6. Which credential does what

| Credential | Needed to connect accounts? | Needed for triggers on your own app? |
|---|---|---|
| Client ID and Client Secret | Yes | They belong to the connection |
| Signing Secret | No | Yes, stored with Composio's webhook endpoint |
| App-level token with `authorizations:read` | No | Only for direct messages, private channels and reactions |
| Webhook URL from Composio | No | Yes, saved in Slack under Event Subscriptions |
| Verification Token | No | **Uncertain.** Composio's Slack page asks for it. Its webhook page does not, and Slack calls the token deprecated |

To settle the uncertain row, leave the field empty, set up the webhook endpoint and post in a public test channel.

## 7. Routes and audiences compared

| | Composio's managed app (Standard) | Your own app |
|---|---|---|
| **Only me** | Easy. 5–15 minutes. | Easy. 10–30 minutes. |
| **My team** | Easy if no approval is needed. 5–15 minutes of work. Otherwise the workspace owner decides how long it takes. | Easy if no approval is needed. 15–45 minutes of work. Otherwise the workspace owner decides how long it takes. |
| **My customers** | Easy if no approval is needed. 5–15 minutes of work. Otherwise each customer's workspace owner decides how long it takes. | Moderate to high. At least 4 hours of work, plus Slack's review (no guaranteed maximum) and any wait for customers' workspace owners. |

All working times are estimates. "Only me" assumes a workspace that you own. The managed column applies to reading and sending, because managed OAuth does not cover canvases.

**Your own app for customers has two stages:**

| | Pilot | Commercial release |
|---|---|---|
| Review by Slack | None | Preliminary, then functional |
| You need | Privacy policy, user agreement, distribution turned on | Also 10 active workspaces, a landing page, a support contact, a video and test accounts |
| Typical wait | None from Slack | First feedback up to 10 business days, then generally up to 10 weeks |
| After a correction | Not applicable | Preliminary: back of the queue. Functional: you keep your place |
| In parallel | Prepare the submission | Continue the pilot |

If you start without customers, finding 10 workspaces can take longer than the review. Until then, the guide suggests Composio's Standard app for everything that it covers.

## 8. All 42 assessments

7 capability combinations, 3 audiences and 2 routes give 42 assessments. Each one was computed and checked by a test.

| Check | Result |
|---|---|
| Own app | Covers everything in all 21 selections |
| Composio's managed app | Covers everything in the 9 selections without canvases, a part in 9, and nothing in the 3 with canvases only |
| Recommendation | Managed in 9 selections. Your own app in the 12 with canvases |
| Standard and Legacy mixed | Never. All managed steps use Standard. |

A route that does not cover the whole selection gets no rating. For the others, the rating depends only on the route and the audience. The four scores run from 1 (easiest) to 5:

| Route | Audience | Technical | Work | Approval | Wait | In the guide | Primary blocker |
|---|---|---|---|---|---|---|---|
| Managed | Only me | 1 | 1 | 1 | 1 | Easy | None known |
| Managed | My team | 1 | 1 | 2 | 1–5 | Easy if no approval is needed | Workspace owner's approval |
| Managed | My customers | 1 | 1 | 2 | 1–5 | Easy if no approval is needed | Customer's workspace owner |
| Own app | Only me | 3 | 1–2 | 1 | 1 | Easy | None known |
| Own app | My team | 3 | 1–2 | 2 | 1–5 | Easy if no approval is needed | Workspace owner's approval |
| Own app | My customers | 3 | 3–5 | 4 | 1–5 | Moderate to high | 10 active workspaces before Slack's review |

In the 4 combinations with reading channels, the last row has another blocker: Slack may refuse the scope `channels:history`.
