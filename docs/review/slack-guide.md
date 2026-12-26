# Slack: set up OAuth and get it approved

**Status:** Unverified. Last researched on 2026-12-24.

## Do you need your own app?

This guide covers 3 actions: read public channels, send messages, create canvases. Who connects does not change the answer:

| Your agent should | Need your own app? | Start here |
|---|---|---|
| Read public channels | No | [Composio's managed app, step 1](#steps-with-composios-managed-app) |
| Send messages | No | [Composio's managed app, step 1](#steps-with-composios-managed-app) |
| Create canvases | Yes | [Your own app, step 1](#steps-with-your-own-app) |
| Do all of this | Yes | [Your own app, step 1](#steps-with-your-own-app) |

### Before you choose

- Use your own Slack app if people must see your app's name on the consent screen, if you need scopes that neither managed app has (such as canvases), if you need message triggers under your own name, or if you expect high volume and don't want to share limits with other Composio customers. *(Documented)*
- Choose Slack, not Slackbot. With Slack, your agent acts as the person who connects. Slackbot is a separate toolkit that acts as a bot, and this guide does not cover it. *(Documented)*
- Composio runs two Slack apps, so the managed route has one more choice. Pick Standard. Slack has approved it, so users see no Marketplace warning, and it reads up to 999 messages per call. *(Documented)*
- Pick Legacy only if your agent must react to new messages, or must search messages in a workspace on Slack's free plan. Slack has not approved Legacy: users see a warning, some workspaces block it, and it reads only 15 messages per call, about once a minute. *(Documented)*
- Check the Managed App box before you save. It starts on Legacy in projects created before 1 December 2026, and on Standard in newer ones. In our project it was Legacy. *(Documented)*
- Search works differently in the two apps. On paid Slack plans, Standard searches with the tool SLACK_ASSISTANT_SEARCH_CONTEXT. On the free plan that tool fails, and only Legacy's older search tools work. *(Documented)*
- Standard and Legacy are not interchangeable. An auth config keeps the app it was created with. To switch, create a new auth config and ask everyone to connect again. Keep the old one until they have. *(Documented)*
- One connection can cover every action that its route supports. You don't need an auth config for each one. *(Inferred: Slack puts all scopes that a person grants on the same token, and one auth config can request several scopes. Our own run used only one scope.)*
- Composio's form has a field for a Verification Token, which only triggers use. It probably belongs to an older setup. *(Inferred: Slack has replaced verification tokens with signing secrets, and Composio's page about triggers on your own app asks only for the Signing Secret and an app-level token.)*
- Composio does not say whether triggers still need that field. To find out, leave it empty, set up the webhook endpoint, and post in a public test channel. If no event arrives, ask Composio's support. *(Uncertain)*

## Words used in this guide

- **Slack app:** the registration that Slack shows when it asks for consent. It belongs to you or to Composio.
- **Auth config:** Composio's record of which app and which scopes to use.
- **Connected account:** one person's consent, stored in Composio.
- **Scope:** one permission that a person grants to an app.
- **Tool:** one action that your agent can run through Composio.
- **Session:** Composio's link between one user, their connected accounts and the tools.
- **Tested:** we did it ourselves. **Documented:** Slack or Composio says so. **Inferred:** our conclusion, with the reasoning. **Uncertain:** the sources are missing or disagree.

## Scopes for each capability

| Capability | Scope | Composio tool | Your own app | Composio's managed app |
|---|---|---|---|---|
| Read public channels | `channels:read` (user), `channels:history` (user) | `SLACK_FETCH_CONVERSATION_HISTORY` | Covered. In the organization where you created the app, it reads up to 999 messages per request, 50 or more times a minute. In any other organization, an installation made after 29 May 2025 gets 15 messages per request, once a minute, until Slack approves the app for the Marketplace. We listed channels ourselves, but did not read messages. *(Documented)* | Covered. Use Standard. It reads up to 999 messages per call. Legacy gets at most 15 per call, about once a minute. *(Documented)* |
| Send messages | `chat:write` (user) | `SLACK_SEND_MESSAGE` | Covered. Slack's method for sending messages needs chat:write and accepts it for a user. *(Documented)* | Covered. Use Standard. It should send messages. *(Inferred: Composio names the few Slack tools that fail with Standard, and this is not one of them. No page lists Standard's exact scopes, and we have not run this tool with it.)* |
| Create canvases | `canvases:write` (user) | `SLACK_CREATE_CANVAS` | Covered. Your own app can ask for canvases:write, which is all that Slack's method needs. *(Documented)* | Not covered. Neither of Composio's Slack apps asks for the canvas permission, so the canvas tools fail with both. *(Documented)* |

- Read public channels: The tool that reads messages needs a channel ID, not a name. SLACK_LIST_ALL_CHANNELS returns the IDs, which is why this action needs two scopes. *(Documented)*
- Read public channels: On Slack's free plan, only the last 90 days of messages are available. *(Documented)*
- Read public channels: The low limit of 15 messages covers only two Slack methods, conversations.history and conversations.replies, which read messages and thread replies. Listing channels and sending messages are not affected. It applies to apps outside the Marketplace that were created after 29 May 2025, and to new installations of older apps. Installations made before that date, apps used only in the organization that created them, and Marketplace apps keep the normal limit. *(Documented)*
- Send messages: The person who connects must be a member of the channel. Otherwise Slack answers with not_in_channel. *(Documented)*
- Send messages: Every call posts again, so a repeated call creates a duplicate. Slack accepts about one message per second. *(Documented)*
- Create canvases: On Slack's free plan, a canvas must belong to a channel, and each channel can have only one canvas tab. *(Documented)*

## Difficulty, time and approval

### Only me

|  | Your own app | Composio's managed app |
|---|---|---|
| Can you use it? | Yes. Your app works in the workspace where you create it. We connected one this way. | Yes. You connect through Composio's Slack app and register nothing with Slack. |
| Overall difficulty | Easy. | Not rated. This route does not cover everything you selected. |
| Your work (estimate) | **10–30 minutes.** Our estimate for starting from nothing. Our own run took about 6 minutes until the connection was active, but the Slack app already existed and an agent did most of the clicking. | **5–15 minutes.** Our estimate from the number of dashboard steps. We have not timed this route. |
| Wait for an owner or admin | **None.** You own the workspace, so nobody else has to agree. | **None.** You own the workspace, so nobody else has to agree. |
| Wait for Slack | **None.** Slack reviews apps only for its Marketplace. An app that stays in its own workspace does not need that. | **None.** Slack has already approved Composio's Standard app. |
| Estimated completion time | 10–30 minutes | 5–15 minutes |
| Primary blocker | None known | None known |
| What to do about it | Nothing. Start with step 1. | Nothing. Start with step 1. |
| We assume | You connect a workspace that you own. Time for code in your own application is not included. | You connect a workspace that you own. You pick the Standard app. Time for code in your own application is not included. |

### My team

|  | Your own app | Composio's managed app |
|---|---|---|
| Can you use it? | Yes. Teammates can use your app in the workspace where you create it, and Slack does not review it. If you also need a workspace outside your organization, follow the steps for customers. | Yes. Everyone on your team can connect through Composio's Slack app, also in production. |
| Overall difficulty | Easy if no approval is needed. Otherwise, the completion time depends on your workspace owner. | Not rated. This route does not cover everything you selected. |
| Your work (estimate) | **15–45 minutes.** Our estimate for your own workspace, plus time to write an approval request and send connection links. We did not time those parts. | **5–15 minutes.** Our estimate from the number of dashboard steps. We have not timed this route. |
| Wait for an owner or admin | **Not known in advance.** There is no wait if your workspace does not require app approval, which is Slack's default. If it does, a workspace owner decides, and nobody publishes how long that takes. | **Not known in advance.** There is no wait if your workspace does not require app approval, which is Slack's default. If it does, a workspace owner decides, and nobody publishes how long that takes. |
| Wait for Slack | **None.** Slack reviews apps only for its Marketplace. An app that stays in its own workspace does not need that. | **None.** Slack has already approved Composio's Standard app. |
| Estimated completion time | 15–45 minutes of work, plus any wait for your workspace owner | 5–15 minutes of work, plus any wait for your workspace owner |
| Primary blocker | Your workspace may require an owner to approve the app first. | Your workspace may require an owner to approve the app first. |
| What to do about it | Ask a workspace owner whether Require approved apps is on. If it is, send them the app's purpose and the exact scopes before your team connects. | Ask a workspace owner whether Require approved apps is on. If it is, ask the owner to connect first: an app that an owner installs counts as approved for everyone. |
| We assume | Your team uses one workspace. Time for code in your own application is not included. | You pick the Standard app. Time for code in your own application is not included. |

### My customers

|  | Your own app | Composio's managed app |
|---|---|---|
| Can you use it? | Yes, in two stages. A pilot with early customers needs no review by Slack. A commercial release must go through Slack's Marketplace, which reviews your app. Slack calls it commercial as soon as users could pay for your product, even if the Slack app itself is free. | Yes. Customers connect through Composio's Slack app, also in production. Slack's consent screen shows Composio's app, not yours. |
| Overall difficulty | Moderate to high. The completion time depends on Slack's review and each customer's workspace owner. | Not rated. This route does not cover everything you selected. |
| Your work (estimate) | **At least 4 hours.** Our estimate for a commercial release: at least half a day for the setup, a landing page, a privacy policy, a support contact, a test account and a demo video. Finding 10 workspaces comes on top. We did not prepare a submission, so we give no upper limit. A pilot takes less: the setup, a privacy policy and a user agreement. | **5–15 minutes.** Our estimate from the number of dashboard steps. We have not timed this route. |
| Wait for an owner or admin | **Not known in advance.** Each customer's workspace owner decides, and nobody publishes how long that takes. Some workspaces accept only Marketplace apps. Ask each customer before they connect. | **Not known in advance.** Customers don't wait if their workspace does not require app approval, which is Slack's default. For the others, their own workspace owner decides, and nobody publishes how long that takes. |
| Wait for Slack | **No guaranteed maximum.** A pilot needs no review. For a commercial release, Slack says that first feedback takes up to 10 business days, and that feedback in the functional review generally takes up to 10 weeks. Corrections add time. Your app's submission page shows Slack's current estimate. | **None.** Slack has already approved Composio's Standard app. |
| Estimated completion time | At least 4 hours of work, plus Slack's review and any wait for each customer's workspace owner | 5–15 minutes of work, plus any wait for each customer's workspace owner |
| Primary blocker | For a commercial release, Slack must review your app, and you can't submit it until 10 active workspaces have installed it. | A customer's workspace may require its owner to approve the app first. |
| What to do about it | Start a pilot with early customers, which needs no review. Prepare the submission at the same time. | Tell customers before they connect that a workspace owner may have to approve the app, and send them the list of scopes. Start with customers who need no approval. |
| We assume | You release the app commercially, so Slack's Marketplace review applies. Finding 10 pilot customers is not included, because nobody can say how long it takes you. Time for code in your own application is not included. | You pick the Standard app. Time for code in your own application is not included. |

**Your own app, with "Read public channels":** Slack says it is unlikely to approve history scopes for users without a clear use case. It also examines every app with a history scope more closely. Explain in your submission why your product needs channels:history. A pilot with early customers needs no review.

## Steps with your own app

### Before you start

- A Slack account in the workspace you want to connect. For a first test, use a workspace that you own. *(Documented)*
- A Composio project, its API key, and Composio's SDK for Python or TypeScript in your application. The API key is under Settings in the Composio dashboard. *(Documented)*
- If an agent should do the browser steps, a browser that it can control and where you are signed in to Slack and Composio. You can also do every step yourself. *(Tested)*
- The name of a workspace owner or app manager who can approve apps, if your workspace requires approval. (only for my team) *(Documented)*
- A privacy policy and a user agreement. Slack requires both as soon as people outside your organization use your app, also in a pilot. (only for my customers) *(Documented)*
- For a commercial release: 10 active workspaces that use the app, a public landing page and a support contact. (only for my customers) *(Documented)*
- For a commercial release: an app that does something useful inside Slack. An agent that only reads channels may not qualify. (only for my customers) *(Inferred: Slack does not list apps without functionality in Slack, and an agent that only reads shows nothing there.)*

### Set it up

#### 1. Create the Slack app

- **Who:** You
- **Where:** [Your Slack apps](https://api.slack.com/apps)
- **Do this:** Click Create New App. If Slack asks how to start, choose From scratch or Pick features, not the option with a manifest. Enter a name, which people will see when they connect, choose your workspace, and create the app. If Slack warns that the app can't do anything yet, click Create Anyway.
- **You should see:** Slack opens the settings of your new app.
- **Good to know:** Slack does not review anything at this point. Creating an app, installing it and offering it to others are separate stages.
- **If it fails:** If the screen looks different, take the option that asks only for a name and a workspace. Slack's page, Composio's page and our run each showed other wording.
- **An agent can prepare:** An app name and the list of scopes to add.
- *Documented: [Creating an app from app settings](https://docs.slack.dev/app-management/quickstart-app-settings), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack)*

#### 2. Copy the redirect URL from Composio

- **Who:** Your agent, or you
- **Where:** [Composio dashboard, Auth Configs](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** Click Create, choose Slack (not Slackbot), enter a name, and select Your Own Credentials. Copy the redirect URL that the form shows, and keep the form open. Slack sends people back to this address after they consent.
- **You should see:** You have the redirect URL for this auth config.
- **Good to know:** Use the URL from your own form, even if an article shows another one. Composio's pages mention two: one ends in /api/v1/auth-apps/add, which our form showed, and the other in /api/v3/toolkits/auth/callback.
- **If it fails:** If you see no redirect URL, check that Your Own Credentials is selected and not Composio Managed.
- *Tested: our run, [Programmatic auth configs (redirect URLs)](https://docs.composio.dev/docs/authentication/programmatic-auth-configs)*

#### 3. Save the redirect URL in Slack

- **Who:** Your agent, or you
- **Where:** [Your Slack app, OAuth & Permissions, Redirect URLs](https://api.slack.com/apps)
- **Do this:** Click Add New Redirect URL, paste the URL, and click Add. Then click Save URLs, which is a separate button and easy to miss.
- **You should see:** The URL is still listed after you reload the page.
- **If it fails:** If Slack later reports a redirect error, compare the two URLs character by character and click Save URLs again.
- *Tested: our run, [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack)*

#### 4. Add the scopes in Slack

- **Who:** Your agent, or you
- **Where:** [Your Slack app, OAuth & Permissions, Scopes](https://api.slack.com/apps)
- **Do this:** Under User Token Scopes, add the scope for each capability you need: channels:read and channels:history to read channels, chat:write to send messages, canvases:write to create canvases. Leave Bot Token Scopes empty.
- **You should see:** User Token Scopes lists exactly the scopes you need.
- **Good to know:** Slack's own quickstart adds bot scopes. Composio's Slack toolkit acts as the person who connects, so it needs user scopes.
- **If it fails:** If Slack says to add at least one feature or permission scope, the list is still empty.
- *Tested: our run, [Getting started with Bolt for Java (message about adding a scope before installing)](https://docs.slack.dev/tools/java-slack-sdk/guides/getting-started-with-bolt/), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack)*

#### 5. Reduce the scopes in Composio

- **Who:** Your agent, or you
- **Where:** [The open auth config form in Composio](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** The form starts with 47 scopes selected. Remove all of them except the ones you added in Slack.
- **You should see:** Composio and Slack list the same scopes.
- **Good to know:** Do this before anyone connects. Slack adds new scopes to an existing token and never removes old ones.
- **If it fails:** If Slack shows a scope error when you connect, Composio is asking for a scope that your Slack app does not have. Compare the two lists.
- *Tested: our run, [Installing via OAuth](https://docs.slack.dev/authentication/installing-with-oauth), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack)*

#### 6. Add the canvas scope in Composio (only for "Create canvases")

- **Who:** Your agent, or you
- **Where:** [The open auth config form in Composio](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** In the same scope field, add canvases:write. Composio does not select it for you.
- **You should see:** Composio lists canvases:write, exactly as Slack does.
- **Good to know:** Composio describes this scope as not granted by default. We did not add it in our run.
- **If it fails:** If a canvas tool fails with missing_scope later, the scope is missing in one of the two lists. Add it there and connect again.
- *Documented: [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [How to choose between the Slack Legacy and Standard apps](https://composio.dev/auth/slack_legacy_vs_standard)*

#### 7. Enter the client ID and secret yourself

- **Who:** You
- **Where:** [Your Slack app, Basic Information, App Credentials](https://api.slack.com/apps)
- **Do this:** Copy the Client ID and Client Secret into Composio's form, then click Create Auth Config. Move the secret yourself, and never paste it into a chat with an agent.
- **You should see:** The auth config shows Enabled, with no connected accounts yet.
- **Good to know:** You need only these two values to connect accounts. The Signing Secret, the Verification Token and app-level tokens are for triggers.
- **If it fails:** If connecting fails later because of the client ID or secret, copy both values again from the same Slack app.
- **An agent can prepare:** The client ID, which is not secret, and every other field of the form.
- *Tested: our run, [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Custom OAuth webhooks](https://docs.composio.dev/docs/setting-up-triggers/custom-oauth-webhooks)*

#### 8. Use this auth config in your code

- **Who:** Your agent, or you
- **Where:** [Your application's code. Composio's page has complete examples](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app)
- **Do this:** Copy the auth config ID, which starts with ac_. An auth config that you made in the dashboard also needs one setting: update it in code with is_enabled_for_tool_router set to true (isEnabledForToolRouter in TypeScript). Then create a session with your own ID for the user, and pass the auth config ID under slack in auth_configs (Python) or authConfigs (TypeScript).
- **You should see:** You have a session. It is Composio's link between one user, their connected accounts and the tools.
- **Good to know:** If you leave out the auth config ID, the session uses Composio's default Slack app instead of the one you set up.
- **If it fails:** If creating the session fails, check that the API key belongs to the project that holds the auth config.
- *Documented: [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Approve and connect

#### 9. Get your app approved in your workspace (only for my team)

- **Who:** Your workspace owner
- **When:** Only if your workspace requires app approval
- **Where:** Slack. Owners get the request as a Slack message
- **Do this:** Skip this step if you own the workspace. Otherwise, ask a workspace owner whether Require approved apps is on. If it is off, you are done here. If it is on, send the request that Slack shows when you connect.
- **You should see:** The owner tells you that the app is approved, or that no approval is needed.
- **Good to know:** Composio's page suggests that your own app avoids this approval. Slack's help page mentions approval for internally developed apps too, so ask first.
- **If it fails:** If the owner restricts the app, nobody in the workspace can install or request it. Ask which scope caused concern.
- **An agent can prepare:** A short request: what the app does, that it acts as the person who connects, and why it needs each scope.
- **Who approves:** Your workspace owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Create a second app in a workspace that you own and test there. An app works only in the workspace where you created it.
- *Documented: [App lifecycle and distribution](https://docs.slack.dev/app-management/distribution), [Manage app approval for your workspace](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace), [Manage app requests for your workspace](https://slack.com/help/articles/360024269514-Manage-app-requests-for-your-workspace), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack)*

#### 10. Connect your own account

- **Who:** You
- **Where:** [Your code, in the session you created](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Call session.authorize("slack") and open the link that it returns. In Slack, check the workspace, the app name and the permissions, then click Allow.
- **You should see:** The connected account changes from Initiated to Active.
- **Good to know:** You can also click Connect Account in the dashboard, as we did with our own app. An account made there can belong to a different user ID, and then your session does not find it.
- **If it fails:** If it stays Initiated, nobody finished the consent. Slack may have opened a separate window that is hidden or blocked. Find it, or allow pop-ups and connect again.
- **An agent can prepare:** The code that asks for the link. You review the permissions and give consent.
- **Who approves:** You, as the person who connects
- *Documented: [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

#### 11. Check early whether Slack would list your app (only for my customers)

- **Who:** You
- **When:** Only if you release the app commercially
- **Where:** [Slack: apps unsuitable for the Marketplace](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements#suitable)
- **Do this:** Do this before you invest in a pilot, if you plan a commercial release. (Slack's commercial rule does not cover an app that you built for a single customer.) Compare your app with Slack's list of unsuitable apps. It names apps without functionality in Slack, apps that export or back up messages, and apps that only provide an MCP server.
- **You should see:** Nothing on the list describes your app.
- **Good to know:** Slack also returns apps that use user scopes without needing them. Be ready to explain why your app acts as a person and not as a bot.
- **If it fails:** If your app is on the list, add a feature that people use inside Slack, or use Composio's Standard app for everything that it covers.
- **An agent can prepare:** A comparison of your app with Slack's list.
- **Who approves:** Nobody yet. You check this yourself
- *Documented: [Slack Marketplace guidelines and requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements), [Slack API Terms of Service, commercial distribution](https://slack.com/terms-of-service/api)*

#### 12. Turn on distribution for a pilot (only for my customers)

- **Who:** You
- **Where:** [Your Slack app, Manage Distribution](https://api.slack.com/apps)
- **Do this:** Under Share Your App with Other Workspaces, complete every item in the checklist and click Activate Public Distribution.
- **You should see:** Slack shows a link that installs the app in other workspaces.
- **Good to know:** Slack does not review this and does not list your app. It is meant for a pilot with early customers. Commercial distribution needs the Marketplace.
- **If it fails:** If a customer sees invalid_team_for_non_distributed_app, distribution is still off.
- **An agent can prepare:** A comparison of your app's settings with Slack's checklist.
- **Who approves:** Nobody. You confirm Slack's checklist
- **Have ready:** A privacy policy and a user agreement; Redirect URLs that use HTTPS; Every item in Slack's checklist
- *Documented: [Installing via OAuth](https://docs.slack.dev/authentication/installing-with-oauth), [App lifecycle and distribution](https://docs.slack.dev/app-management/distribution), [Slack API Terms of Service, commercial distribution](https://slack.com/terms-of-service/api)*

#### 13. Get approval in each customer's workspace (only for my customers)

- **Who:** Each customer's workspace owner
- **When:** Only if a customer's workspace requires app approval
- **Where:** The customer's Slack workspace
- **Do this:** Ask each customer whether their workspace requires app approval, and whether it accepts apps from outside the Marketplace. If it requires approval, their workspace owner approves your app before people connect.
- **You should see:** The customer tells you that the app is approved, or that no approval is needed.
- **Good to know:** Until Slack lists your app, it counts as unlisted in every workspace outside your organization.
- **If it fails:** If a workspace accepts only Marketplace apps, your app can't be installed there yet. Composio's Standard app can, for everything that it covers.
- **An agent can prepare:** A message for customers: what the app does, that it acts as the person who connects, and why it needs each scope.
- **Who approves:** Each customer's workspace owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Connect customers whose workspaces need no approval.
- *Documented: [App lifecycle and distribution](https://docs.slack.dev/app-management/distribution), [Manage app approval for your workspace](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace), [Composio managed OAuth apps](https://docs.composio.dev/toolkits/managed-auth)*

#### 14. Let your users connect their own accounts (only for my team and my customers)

- **Who:** You
- **Where:** [Your application](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Create a session for each user with that user's own ID, and send them the link from session.authorize("slack"). They choose their workspace, review the permissions and click Allow.
- **You should see:** Each person has their own Active connected account in Composio.
- **Good to know:** Each connection acts as the person who made it. Never share one connection between people.
- **If it fails:** If a connection stays Initiated, that person did not finish. Send them a new link.
- **An agent can prepare:** The code that creates a session for each user and calls session.authorize("slack").
- **Who approves:** Each person who connects
- *Documented: [Slack Marketplace guidelines and requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements), [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

#### 15. Reach 10 active workspaces (only for my customers)

- **Who:** You
- **When:** Only if you release the app commercially
- **Where:** Your pilot customers
- **Do this:** For a commercial release, find 10 organizations that install your app. In workspaces other than your own, test the whole path as a new customer would: installing, setting up, using and removing the app.
- **You should see:** At least 10 workspaces that used Slack in the past 28 days have your app installed. Sandboxes don't count.
- **Good to know:** You can't submit the app before this, and the number must stay at 10 or more during the whole review. If you plan to list the app, Slack lets you charge customers in the meantime.
- **If it fails:** If you start without customers, this can take longer than the review itself. Until then, use Composio's Standard app for everything that it covers. It needs no review of your own.
- **An agent can prepare:** An invitation for early customers and a test checklist.
- **Who approves:** Slack checks the number when you submit
- **Have ready:** 10 active workspaces with the app installed
- **In the meantime:** Prepare the submission. That step does not depend on this one.
- *Documented: [Slack Marketplace review process](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide), [Slack Marketplace guidelines and requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements), [Updated installation requirement for Marketplace apps, September 2026](https://docs.slack.dev/changelog/2026/09/01/slack-marketplace-install-requirement)*

#### 16. Prepare the Marketplace submission (only for my customers)

- **Who:** You
- **When:** Only if you release the app commercially
- **Where:** [Slack: how to submit](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide#how-to-submit)
- **Do this:** Publish a landing page, a privacy policy and a support contact. Record a video of the app from installation to removal. Create a test account for every service that Slack needs to try the app.
- **You should see:** Everything under Have ready below exists, and each scope has a reason that describes a feature.
- **Good to know:** Settle the scopes now. Slack reviews only scopes that a working feature uses, and new scopes need another review.
- **If it fails:** If you can't explain why the app needs a scope, remove the scope.
- **An agent can prepare:** Draft listing text, a reason for each scope, and a script for the demo video.
- **Who approves:** Slack's Marketplace team, after you submit
- **Have ready:** A public landing page with a privacy policy and a support contact; A video of installation, setup, use and removal; Test accounts with dummy data; A reason for each scope
- **In the meantime:** Continue the pilot.
- *Documented: [Slack Marketplace review process](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide), [Slack Marketplace guidelines and requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements)*

#### 17. Submit the app and pass the preliminary review (only for my customers)

- **Who:** You
- **When:** Only if you release the app commercially
- **Where:** [Your Slack app, Submit to the Slack Marketplace](https://api.slack.com/apps)
- **Do this:** Submit the app once 10 active workspaces use it and the materials are ready. Slack checks the listing, the links, the scopes and whether the app installs. It does not test the features yet.
- **You should see:** Slack assigns the submission to a reviewer for the functional review.
- **Good to know:** Slack says that feedback takes up to 10 business days. This part repeats until nothing is missing.
- **If it fails:** Fix every point before you submit again. Each new submission during this part puts you at the back of the queue.
- **An agent can prepare:** A check of the listing, links and scopes against Slack's guidelines.
- **Who approves:** Slack's Marketplace team
- **Have ready:** The materials from the previous step
- **In the meantime:** Continue the pilot, and keep at least 10 active workspaces.
- *Documented: [Slack Marketplace review process](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide), [Updated installation requirement for Marketplace apps, September 2026](https://docs.slack.dev/changelog/2026/09/01/slack-marketplace-install-requirement)*

#### 18. Pass the functional review and publish (only for my customers)

- **Who:** You
- **When:** Only if you release the app commercially
- **Where:** [Your Slack app, Submit to the Slack Marketplace](https://api.slack.com/apps)
- **Do this:** Slack installs and tests the app. Answer its questions and fix what it finds. After approval, publish the app from the same page when you are ready.
- **You should see:** Slack approves the app, and you can publish it.
- **Good to know:** Slack says that feedback generally takes up to 10 weeks for a new app. That is not a guaranteed maximum. The submission page shows the current estimate.
- **If it fails:** Fix the points and submit again. In this part you keep your place in the queue.
- **An agent can prepare:** Fixes for the points that Slack raises.
- **Who approves:** Slack's Marketplace team
- **Have ready:** Quick answers to the reviewer's questions
- **In the meantime:** Continue the pilot. Don't announce a release date that depends on the review.
- *Documented: [Slack Marketplace review process](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide)*

### Check that it works

#### 19. List a few public channels (only for "Read public channels")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("SLACK_LIST_ALL_CHANNELS", ...) with the argument limit set to 5. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize the channel names in data.
- **Good to know:** In our run, this returned channels with channels:read as the only scope. The limit is the size of one page, not the number of channels. Private channels are not included.
- **If it fails:** If the error is missing_scope, add channels:read to the auth config, and to your Slack app if you use your own. Then connect again.
- *Tested: our run, [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 20. Read messages from a test channel (only for "Read public channels")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a public channel without sensitive content. Call session.execute("SLACK_FETCH_CONVERSATION_HISTORY", ...) with the arguments channel (an ID from the list of channels) and limit set to 5. The response contains message text.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize the latest messages in data.
- **Good to know:** Replies in threads are not included. They need the tool SLACK_FETCH_MESSAGE_THREAD_FROM_A_CONVERSATION.
- **If it fails:** If the error is missing_scope, add channels:history to the auth config, and to your Slack app if you use your own. Then connect again. If it is channel_not_found, check that you used the ID and not the name.
- *Documented: [conversations.history method](https://docs.slack.dev/reference/methods/conversations.history), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 21. Send one message to a test channel (only for "Send messages")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a public test channel that you are a member of. Call session.execute("SLACK_SEND_MESSAGE", ...) once, with the arguments channel (its name or ID) and markdown_text. People in the channel will see the message.
- **You should see:** result_type (resultType in TypeScript) is completed, and the message appears in Slack under your name.
- **Good to know:** Look in Slack itself. If you are unsure whether the call worked, don't repeat it before you looked, because every call posts again.
- **If it fails:** If the error is not_in_channel, join the channel first. If it is missing_scope, add chat:write to the auth config, and to your Slack app if you use your own. Then connect again.
- *Documented: [chat.postMessage method](https://docs.slack.dev/reference/methods/chat.postMessage), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 22. Create one canvas in a test channel (only for "Create canvases")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a test channel that has no canvas yet. Call session.execute("SLACK_CREATE_CANVAS", ...) once, with the arguments title and channel_id. People in the channel will see the canvas.
- **You should see:** result_type (resultType in TypeScript) is completed, and the channel shows a new canvas tab.
- **Good to know:** Open the canvas in Slack. Delete it there when you are done.
- **If it fails:** If the error is missing_scope, add canvases:write in Slack and in the auth config, and connect again. If it is free_team_canvas_tab_already_exists, choose a channel without a canvas.
- *Documented: [canvases.create method](https://docs.slack.dev/reference/methods/canvases.create), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 23. Confirm that nothing extra was granted

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Run a read-only tool whose scope you left out. SLACK_FETCH_TEAM_INFO is a good choice: it needs team:read, which this guide never asks for. Read result_type and error in the response.
- **You should see:** The call fails with missing_scope.
- **Good to know:** Don't rely on the HTTP status or on Active. In our run, SLACK_FETCH_TEAM_INFO was refused with HTTP 200 while the account was Active.
- **If it fails:** If the call works, the connection has more access than you planned. Ask a workspace admin to remove the app in Slack under Manage apps, reduce the scopes, and connect again.
- *Tested: our run, [team.info method](https://docs.slack.dev/reference/methods/team.info), [Using the Web API: evaluating responses](https://docs.slack.dev/apis/web-api), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

### If something goes wrong

- **A tool fails with missing_scope, although the account is Active.** Read the missing scope in the response. Add it to the auth config and, if you use your own app, under User Token Scopes in Slack. Then connect again. We saw this error with our own app, in a response with HTTP 200. *(Documented)*
- **The account is Active, but your session can't find it.** Check that the session uses the same user ID and the same auth config as the account, and that is_enabled_for_tool_router is on. You can't change the user ID of an existing account, so connect again under the right one. *(Documented)*
- **The connection stays Initiated.** Nobody finished the consent. Look for a separate Slack window, allow pop-ups, check the workspace, and connect again. This happened once with our own app. The old attempt can stay in the list until it expires. *(Documented)*
- **Slack reports a redirect URL error, such as bad_redirect_uri.** Copy the redirect URL from your Composio auth config again, compare it with the one in Slack, and click Save URLs. *(Documented)*
- **Slack asks you to submit a request, or says that the app isn't in the Slack Marketplace.** A request means that the workspace requires approval, so ask its owner. The Marketplace message appears for apps that Slack has not approved, such as Legacy. Switch to Standard, or ask the owner to allow the app. *(Documented)*
- **You removed a scope, but the connection still has it.** Slack never takes a scope away from an existing token. Ask a workspace admin to remove the app from the workspace, which ends the old access. Then connect again with the shorter list. *(Documented)*
- **In customers' workspaces, your app reads only 15 messages or thread replies per request, once a minute.** (only for my customers, "Read public channels") This is Slack's limit for apps outside the Marketplace, for installations made after 29 May 2025. Wait for the number of seconds in Retry-After and fetch the next page with the cursor from the last response. The limit ends when Slack approves your app for the Marketplace. *(Documented)*
- **A trigger never fires. (A trigger tells your agent that something happened in Slack.)** Triggers on your own app need extra setup. Register a webhook endpoint with Composio, store your app's Signing Secret there, and then save the endpoint's URL in Slack under Event Subscriptions. Direct messages, private channels and reactions also need an app-level token with authorizations:read. *(Documented)*

## Steps with Composio's managed app

### Before you start

- A Slack account in the workspace you want to connect. For a first test, use a workspace that you own. *(Documented)*
- A Composio project, its API key, and Composio's SDK for Python or TypeScript in your application. The API key is under Settings in the Composio dashboard. *(Documented)*
- If an agent should do the browser steps, a browser that it can control and where you are signed in to Composio. You can also do every step yourself. *(Inferred: An agent completed the same kind of form in Composio's dashboard during our own-app run.)*
- The name of a workspace owner or app manager who can approve apps, if your workspace requires approval. (only for my team) *(Documented)*

### Set it up

#### 1. Create an auth config with the Standard app

- **Who:** Your agent, or you
- **Where:** [Composio dashboard, Auth Configs](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** Click Create, choose Slack (not Slackbot), enter a name and click Next. Keep Composio Managed. Set Managed App to Standard. Keep only the scopes you need: channels:read and channels:history to read channels, chat:write to send messages. Then click Create Auth Config.
- **You should see:** The new auth config is listed, with no connected accounts yet.
- **Good to know:** Check the Managed App box even if you didn't touch it. Older projects start on Legacy, and you can't change the app later.
- **If it fails:** If the form does not offer a scope you need, use your own Slack app instead.
- *Documented: [How to choose between the Slack Legacy and Standard apps](https://composio.dev/auth/slack_legacy_vs_standard), [Move Slack to the Standard managed app](https://docs.composio.dev/docs/migration-guide/slack-legacy-to-standard), [Controlling scopes](https://docs.composio.dev/docs/authentication/controlling-scopes)*

#### 2. Use this auth config in your code

- **Who:** Your agent, or you
- **Where:** [Your application's code. Composio's page has complete examples](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app)
- **Do this:** Copy the auth config ID, which starts with ac_. An auth config that you made in the dashboard also needs one setting: update it in code with is_enabled_for_tool_router set to true (isEnabledForToolRouter in TypeScript). Then create a session with your own ID for the user, and pass the auth config ID under slack in auth_configs (Python) or authConfigs (TypeScript).
- **You should see:** You have a session. It is Composio's link between one user, their connected accounts and the tools.
- **Good to know:** If you leave out the auth config ID, the session uses Composio's default Slack app instead of the one you set up.
- **If it fails:** If creating the session fails, check that the API key belongs to the project that holds the auth config.
- *Documented: [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Approve and connect

#### 3. Get Composio's app approved in your workspace (only for my team)

- **Who:** Your workspace owner
- **When:** Only if your workspace requires app approval
- **Where:** Slack. Owners get the request as a Slack message
- **Do this:** Skip this step if you own the workspace. Otherwise, ask a workspace owner whether Require approved apps is on. If it is off, you are done here. If it is on, ask the owner to connect first, or send the request that Slack shows when you connect.
- **You should see:** The owner tells you that the app is approved, or that no approval is needed.
- **Good to know:** Slack has approved the Standard app for its Marketplace. That does not replace your own workspace's approval.
- **If it fails:** If the owner restricts the app, nobody in the workspace can install or request it. Ask which scope caused concern.
- **An agent can prepare:** A short message to the owner: what your agent does, that it acts as the person who connects, and why it needs each scope.
- **Who approves:** Your workspace owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Test in a workspace that you own.
- *Documented: [Manage app approval for your workspace](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace), [Manage app requests for your workspace](https://slack.com/help/articles/360024269514-Manage-app-requests-for-your-workspace)*

#### 4. Connect your own account

- **Who:** You
- **Where:** [Your code, in the session you created](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Call session.authorize("slack") and open the link that it returns. In Slack, check the workspace, the app name and the permissions, then click Allow.
- **You should see:** The connected account changes from Initiated to Active.
- **Good to know:** You can also click Connect Account in the dashboard, as we did with our own app. An account made there can belong to a different user ID, and then your session does not find it.
- **If it fails:** If it stays Initiated, nobody finished the consent. Slack may have opened a separate window that is hidden or blocked. Find it, or allow pop-ups and connect again.
- **An agent can prepare:** The code that asks for the link. You review the permissions and give consent.
- **Who approves:** You, as the person who connects
- *Documented: [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

#### 5. Get approval in each customer's workspace (only for my customers)

- **Who:** Each customer's workspace owner
- **When:** Only if a customer's workspace requires app approval
- **Where:** The customer's Slack workspace
- **Do this:** Ask each customer whether their workspace requires app approval. If it does, their workspace owner approves Composio's app before people connect.
- **You should see:** The customer tells you that the app is approved, or that no approval is needed.
- **Good to know:** Slack has approved the Standard app for its Marketplace. That does not replace the approval in a customer's workspace.
- **If it fails:** If the owner refuses, ask which scope caused concern and whether you can do without it.
- **An agent can prepare:** A message for customers: what your product does in Slack, that it acts as the person who connects, and why it needs each scope.
- **Who approves:** Each customer's workspace owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Connect customers whose workspaces need no approval.
- *Documented: [Manage app approval for your workspace](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace), [Manage app requests for your workspace](https://slack.com/help/articles/360024269514-Manage-app-requests-for-your-workspace), [Composio managed OAuth apps](https://docs.composio.dev/toolkits/managed-auth)*

#### 6. Let your users connect their own accounts (only for my team and my customers)

- **Who:** You
- **Where:** [Your application](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Create a session for each user with that user's own ID, and send them the link from session.authorize("slack"). They choose their workspace, review the permissions and click Allow.
- **You should see:** Each person has their own Active connected account in Composio.
- **Good to know:** Each connection acts as the person who made it. Never share one connection between people.
- **If it fails:** If a connection stays Initiated, that person did not finish. Send them a new link.
- **An agent can prepare:** The code that creates a session for each user and calls session.authorize("slack").
- **Who approves:** Each person who connects
- *Documented: [Slack Marketplace guidelines and requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements), [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Check that it works

#### 7. List a few public channels (only for "Read public channels")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("SLACK_LIST_ALL_CHANNELS", ...) with the argument limit set to 5. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize the channel names in data.
- **Good to know:** The limit is the size of one page, not the number of channels. Private channels are not included.
- **If it fails:** If the error is missing_scope, add channels:read to the auth config and connect again.
- *Documented: [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 8. Read messages from a test channel (only for "Read public channels")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a public channel without sensitive content. Call session.execute("SLACK_FETCH_CONVERSATION_HISTORY", ...) with the arguments channel (an ID from the list of channels) and limit set to 5. The response contains message text.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize the latest messages in data.
- **Good to know:** Replies in threads are not included. They need the tool SLACK_FETCH_MESSAGE_THREAD_FROM_A_CONVERSATION.
- **If it fails:** If the error is missing_scope, add channels:history to the auth config, and to your Slack app if you use your own. Then connect again. If it is channel_not_found, check that you used the ID and not the name.
- *Documented: [conversations.history method](https://docs.slack.dev/reference/methods/conversations.history), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 9. Send one message to a test channel (only for "Send messages")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a public test channel that you are a member of. Call session.execute("SLACK_SEND_MESSAGE", ...) once, with the arguments channel (its name or ID) and markdown_text. People in the channel will see the message.
- **You should see:** result_type (resultType in TypeScript) is completed, and the message appears in Slack under your name.
- **Good to know:** Look in Slack itself. If you are unsure whether the call worked, don't repeat it before you looked, because every call posts again.
- **If it fails:** If the error is not_in_channel, join the channel first. If it is missing_scope, add chat:write to the auth config, and to your Slack app if you use your own. Then connect again.
- *Documented: [chat.postMessage method](https://docs.slack.dev/reference/methods/chat.postMessage), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 10. Confirm that nothing extra was granted

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Run a read-only tool whose scope you left out. SLACK_FETCH_TEAM_INFO is a good choice: it needs team:read, which this guide never asks for. Read result_type and error in the response.
- **You should see:** The call fails with missing_scope.
- **Good to know:** Don't rely on the HTTP status or on Active. Slack reports a missing scope in the response body, and we saw the same in our own-app run.
- **If it fails:** If the call works, the connection has more access than you planned. Ask a workspace admin to remove the app in Slack under Manage apps, reduce the scopes, and connect again.
- *Documented: [team.info method](https://docs.slack.dev/reference/methods/team.info), [Using the Web API: evaluating responses](https://docs.slack.dev/apis/web-api), [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

### If something goes wrong

- **A tool fails with missing_scope, although the account is Active.** Read the missing scope in the response. Add it to the auth config and, if you use your own app, under User Token Scopes in Slack. Then connect again. We saw this error with our own app, in a response with HTTP 200. *(Documented)*
- **The account is Active, but your session can't find it.** Check that the session uses the same user ID and the same auth config as the account, and that is_enabled_for_tool_router is on. You can't change the user ID of an existing account, so connect again under the right one. *(Documented)*
- **The connection stays Initiated.** Nobody finished the consent. Look for a separate Slack window, allow pop-ups, check the workspace, and connect again. This happened once with our own app. The old attempt can stay in the list until it expires. *(Documented)*
- **Slack asks you to submit a request, or says that the app isn't in the Slack Marketplace.** A request means that the workspace requires approval, so ask its owner. The Marketplace message appears for apps that Slack has not approved, such as Legacy. Switch to Standard, or ask the owner to allow the app. *(Documented)*
- **You removed a scope, but the connection still has it.** Slack never takes a scope away from an existing token. Ask a workspace admin to remove the app from the workspace, which ends the old access. Then connect again with the shorter list. *(Documented)*
- **Reading messages stops with ratelimited (HTTP 429), or returns only 15 messages.** (only for "Read public channels") You are probably on Legacy. Wait for the number of seconds in Retry-After. Then create an auth config with Standard and connect again. If the error code is 7800, the limit comes from Composio and not from Slack. *(Documented)*
- **A trigger for new messages never fires. (A trigger tells your agent that something happened in Slack.)** Standard never receives the four new-message triggers. Composio lets you create them and does not warn you. Create an auth config with Legacy for them, or use your own app. *(Documented)*

## What an agent can do

**An agent can carry out:** Copy the redirect URL from Composio; Save the redirect URL in Slack; Add the scopes in Slack; Reduce the scopes in Composio; Add the canvas scope in Composio; Create an auth config with the Standard app; Use this auth config in your code; List a few public channels; Read messages from a test channel; Send one message to a test channel; Create one canvas in a test channel; Confirm that nothing extra was granted.

**A person must do:** Create the Slack app; Enter the client ID and secret yourself; Get Composio's app approved in your workspace; Get your app approved in your workspace; Connect your own account; Check early whether Slack would list your app; Turn on distribution for a pilot; Get approval in each customer's workspace; Let your users connect their own accounts; Reach 10 active workspaces; Prepare the Marketplace submission; Submit the app and pass the preliminary review; Pass the functional review and publish.

## What we tested

**2026-12-24.** We connected one workspace through our own Slack app with only channels:read, then ran one allowed and one refused tool. The first connection stayed Initiated. The second became Active, about 6 minutes after the start. SLACK_LIST_ALL_CHANNELS returned channels. SLACK_FETCH_TEAM_INFO was refused as expected: HTTP 200 with missing_scope for team:read.

- The agent: Reused an existing Slack app that had no features yet; Added the redirect URL and clicked Save URLs; Added channels:read under User Token Scopes; Chose Slack and Your Own Credentials in Composio, reduced 47 scopes to one, and entered the client ID; Ran the two read-only tools.
- A person: Entered the client secret and created the auth config; Gave consent in Slack's window, which the agent could not see.

### Corrected after checking the documentation

- We first noted: Composio preselects the Legacy app, as we saw in our run. Correct is: It depends on when the project was created: Legacy before 1 December 2026, Standard after that.
- We first noted: The limit of 15 messages applies to certain unlisted apps that are sold commercially. Correct is: It applies when an app that is not approved for the Marketplace was installed outside its own organization after 29 May 2025. It covers only conversations.history and conversations.replies. Older installations keep the normal limit.

### Not verified

- Creating a Slack app from scratch. We reused an existing app.
- Composio's managed apps, Standard and Legacy. This route comes from documentation only.
- Reading messages, sending messages and creating canvases.
- Several scopes together in one connection.
- Connecting and running tools from application code with a session.
- The wording of Slack's consent screen and the app name it shows.
- Approval by a workspace owner, and how long it takes.
- Installing the app in another workspace, public distribution and the Marketplace review.
- Triggers, and which credentials they need on your own app.

## Sources

- [Creating an app from app settings](https://docs.slack.dev/app-management/quickstart-app-settings), read on 2026-12-24
- [Installing via OAuth](https://docs.slack.dev/authentication/installing-with-oauth), read on 2026-12-24
- [Getting started with Bolt for Java (message about adding a scope before installing)](https://docs.slack.dev/tools/java-slack-sdk/guides/getting-started-with-bolt/), read on 2026-12-24
- [App lifecycle and distribution](https://docs.slack.dev/app-management/distribution), read on 2026-12-24
- [Manage app approval for your workspace](https://slack.com/help/articles/222386767-Manage-app-approval-for-your-workspace), read on 2026-12-24
- [Manage app requests for your workspace](https://slack.com/help/articles/360024269514-Manage-app-requests-for-your-workspace), read on 2026-12-24
- [Slack Marketplace review process](https://docs.slack.dev/slack-marketplace/slack-marketplace-review-guide), read on 2026-12-24
- [Slack Marketplace guidelines and requirements](https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements), read on 2026-12-24
- [Updated installation requirement for Marketplace apps, September 2026](https://docs.slack.dev/changelog/2026/09/01/slack-marketplace-install-requirement), read on 2026-12-24
- [Rate limit and terms changes for non-Marketplace apps, May 2025](https://docs.slack.dev/changelog/2025/05/29/rate-limit-changes-for-non-marketplace-apps), read on 2026-12-24
- [channels:read scope](https://docs.slack.dev/reference/scopes/channels.read), read on 2026-12-24
- [team.info method](https://docs.slack.dev/reference/methods/team.info), read on 2026-12-24
- [conversations.history method](https://docs.slack.dev/reference/methods/conversations.history), read on 2026-12-24
- [chat.postMessage method](https://docs.slack.dev/reference/methods/chat.postMessage), read on 2026-12-24
- [canvases.create method](https://docs.slack.dev/reference/methods/canvases.create), read on 2026-12-24
- [Rate limits](https://docs.slack.dev/apis/web-api/rate-limits), read on 2026-12-24
- [Using the Web API: evaluating responses](https://docs.slack.dev/apis/web-api), read on 2026-12-24
- [Slack API Terms of Service, commercial distribution](https://slack.com/terms-of-service/api), read on 2026-12-24
- [conversations.replies method](https://docs.slack.dev/reference/methods/conversations.replies), read on 2026-12-24
- [Verifying requests from Slack (signing secrets)](https://docs.slack.dev/authentication/verifying-requests-from-slack), read on 2026-12-24
- [Composio Slack toolkit](https://docs.composio.dev/toolkits/slack), read on 2026-12-24
- [Composio Slackbot toolkit](https://docs.composio.dev/toolkits/slackbot), read on 2026-12-24
- [Composio managed OAuth apps](https://docs.composio.dev/toolkits/managed-auth), read on 2026-12-24
- [How to choose between the Slack Legacy and Standard apps](https://composio.dev/auth/slack_legacy_vs_standard), read on 2026-12-24
- [Move Slack to the Standard managed app](https://docs.composio.dev/docs/migration-guide/slack-legacy-to-standard), read on 2026-12-24
- [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), read on 2026-12-24
- [Controlling scopes](https://docs.composio.dev/docs/authentication/controlling-scopes), read on 2026-12-24
- [Programmatic auth configs (redirect URLs)](https://docs.composio.dev/docs/authentication/programmatic-auth-configs), read on 2026-12-24
- [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), read on 2026-12-24
- [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account), read on 2026-12-24
- [Custom OAuth webhooks](https://docs.composio.dev/docs/setting-up-triggers/custom-oauth-webhooks), read on 2026-12-24
- [Composio quickstart](https://docs.composio.dev/docs/quickstart), read on 2026-12-24
- [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools), read on 2026-12-24
- [Composio rate limits](https://docs.composio.dev/reference/rate-limits), read on 2026-12-24
