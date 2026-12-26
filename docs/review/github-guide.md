# GitHub: set up OAuth and get it approved

**Status:** Unverified. Last researched on 2026-12-25.

## Do you need your own app?

This guide covers 3 actions: read code and open issues, edit GitHub Actions, see teams in an organization. Who connects does not change the answer:

| Your agent should | Need your own app? | Start here |
|---|---|---|
| Read code and open issues | No | [Composio's managed app, step 1](#steps-with-composios-managed-app) |
| Edit GitHub Actions | No | [Composio's managed app, step 1](#steps-with-composios-managed-app) |
| See teams in an organization | Unsure | [Your own app, step 1](#steps-with-your-own-app) |
| Do all of this | Unsure | [Your own app, step 1](#steps-with-your-own-app) |

### Before you choose

- Use your own GitHub app if people must see your app's name on the consent page, if your organization should own the app, if you need a scope that Composio's app can't ask for, or if you expect high volume and don't want to share limits with other Composio customers. *(Documented)*
- GitHub also has a second type of app, called a GitHub App. It can be limited to single repositories and to reading. Consider it if repo gives your agent too much access. *(Documented)*
- Composio supports your own GitHub App, but the setup differs. People must also install it, and you have to send them the installation link yourself. This guide covers OAuth apps only. *(Documented)*
- From 5 January 2027, access tokens of newly registered apps always expire after eight hours. Composio stores and refreshes credentials for you. *(Documented)*
- One connection can cover every action that its route supports. *(Inferred: GitHub puts all scopes that a person grants on the same token, and one auth config can request several scopes. We did not test this combination.)*

## Words used in this guide

- **GitHub app:** the registration that GitHub shows when it asks for consent. It belongs to you or to Composio.
- **Auth config:** Composio's record of which app and which scopes to use.
- **Connected account:** one person's consent, stored in Composio.
- **Scope:** one permission that a person grants to an app.
- **Tool:** one action that your agent can run through Composio.
- **Session:** Composio's link between one user, their connected accounts and the tools.
- **Tested:** we did it ourselves. **Documented:** GitHub or Composio says so. **Inferred:** our conclusion, with the reasoning. **Uncertain:** the sources are missing or disagree.

## Scopes for each capability

| Capability | Scope | Composio tool | Your own app | Composio's managed app |
|---|---|---|---|---|
| Read code and open issues | `repo` (user) | `GITHUB_GET_REPOSITORY_CONTENT` | Covered. Your app can ask for repo. *(Documented)* | Covered. Composio's app asks for repo by default. *(Documented)* |
| Edit GitHub Actions | `repo` (user), `workflow` (user) | `GITHUB_CREATE_OR_UPDATE_FILE_CONTENTS` | Covered. Your app can ask for both scopes. GitHub needs repo to write a file, and also workflow if the file is in .github/workflows. *(Documented)* | Covered. Composio's app asks for repo and workflow by default. *(Documented)* |
| See teams in an organization | `read:org` (user) | `GITHUB_LIST_TEAMS` | Covered. Your app can ask for read:org. Composio's own example for GitHub does the same. *(Documented)* | Uncertain. Composio's default list for GitHub does not include read:org, and no page says whether its app may ask for it. *(Uncertain)* |

- Read code and open issues: GitHub has no read-only permission for private code. With repo, your agent can also change every repository that the person can change. *(Documented)*
- Read code and open issues: If your agent only works with public repositories, public_repo is enough. Reading public data needs no scope at all. *(Documented)*
- Edit GitHub Actions: A workflow file can run code and use the repository's own access token. Let your agent work on a branch, and review each change before you merge it. *(Documented)*
- See teams in an organization: Only members of an organization can list its teams, and they see only the teams that are visible to them. *(Documented)*

## Difficulty, time and approval

### Only me

|  | Your own app | Composio's managed app |
|---|---|---|
| Can you use it? | Yes. You can register an OAuth app in your own account. We connected one this way. | Yes. You connect through Composio's GitHub app and register nothing with GitHub. |
| Overall difficulty | Easy. | Easy. |
| Your work (estimate) | **10–25 minutes.** Our estimate. After our own run we put it at about 15 minutes, but we did not measure it. | **5–15 minutes.** Our estimate from the number of steps. We have not tried this route. |
| Wait for an owner or admin | **None.** You decide for your own account and for an organization that you own. | **None.** You decide for your own account and for an organization that you own. |
| Wait for GitHub | **None.** GitHub's instructions for registering an app mention no review. Only a listing in GitHub's Marketplace has requirements to meet, and you don't need a listing. Our own app worked without one. | **None.** You use an app that Composio has already registered. |
| Estimated completion time | 10–25 minutes | 5–15 minutes |
| Primary blocker | None known | None known |
| What to do about it | Nothing. Start with step 1. | Nothing. Start with step 1. |
| We assume | You use your own GitHub account, or an organization that you own. Time for code in your own application is not included. | You use your own GitHub account, or an organization that you own. Time for code in your own application is not included. |

### My team

|  | Your own app | Composio's managed app |
|---|---|---|
| Can you use it? | Yes. Register the app in your organization. An app that the organization owns gets access to its repositories automatically. | Yes. Everyone on your team can connect through Composio's GitHub app, also in production. |
| Overall difficulty | Easy if no approval is needed. Otherwise, the completion time depends on your organization owner. | Easy if no approval is needed. Otherwise, the completion time depends on your organization owner. |
| Your work (estimate) | **15–40 minutes.** Our estimate for your own app, plus time to send connection links. We did not time it. | **5–15 minutes.** Our estimate from the number of steps. We have not tried this route. |
| Wait for an owner or admin | **Not known in advance.** There is no wait if you can register the app in the organization yourself. Otherwise you depend on someone who can, or on an owner's approval, and nobody publishes how long that takes. | **Not known in advance.** There is no wait if the organization does not restrict OAuth apps, but new organizations do by default. Then an owner decides, and nobody publishes how long that takes. |
| Wait for GitHub | **None.** GitHub's instructions for registering an app mention no review. Only a listing in GitHub's Marketplace has requirements to meet, and you don't need a listing. We only tried this with one personal account. | **None.** You use an app that Composio has already registered. |
| Estimated completion time | 15–40 minutes of work, plus any wait for your organization owner | 5–15 minutes of work, plus any wait for your organization owner |
| Primary blocker | You need permission to register an app in your organization. Otherwise an owner may have to approve the app. | Your organization may block Composio's app until an owner approves it. |
| What to do about it | Ask an organization owner to register the app, or to give you permission to manage the organization's apps. | Ask an organization owner whether OAuth apps are restricted. If they are, connect your own account first, because you can only send the request after that. |
| We assume | Your team's repositories belong to one organization. Time for code in your own application is not included. | Your team's repositories belong to one organization. Time for code in your own application is not included. |

### My customers

|  | Your own app | Composio's managed app |
|---|---|---|
| Can you use it? | Yes. Any GitHub user can authorize your app. | Yes. Customers connect through Composio's GitHub app, also in production. GitHub's consent page shows Composio's app, not yours. |
| Overall difficulty | Easy if no approval is needed. Otherwise, the completion time depends on each customer's organization owner. | Easy if no approval is needed. Otherwise, the completion time depends on each customer's organization owner. |
| Your work (estimate) | **20–60 minutes.** Our estimate for your own app, plus a message for customers and connection links. We did not time it. | **10–30 minutes.** Our estimate from the number of steps, plus a message for customers. We have not tried this route. |
| Wait for an owner or admin | **Not known in advance.** There is no wait if the organization does not restrict OAuth apps, but new organizations do by default. Then an owner decides, and nobody publishes how long that takes. | **Not known in advance.** There is no wait if the organization does not restrict OAuth apps, but new organizations do by default. Then an owner decides, and nobody publishes how long that takes. |
| Wait for GitHub | **None.** GitHub's instructions for registering an app mention no review. Only a listing in GitHub's Marketplace has requirements to meet, and you don't need a listing. We only tried this with one personal account. | **None.** You use an app that Composio has already registered. |
| Estimated completion time | 20–60 minutes of work, plus any wait for each customer's organization owner | 10–30 minutes of work, plus any wait for each customer's organization owner |
| Primary blocker | A customer's organization may block the app until its owner approves it. | A customer's organization may block the app until its owner approves it. |
| What to do about it | Tell customers before they connect that an organization owner may have to approve the app. Repositories in personal accounts need no approval. | Tell customers before they connect that an organization owner may have to approve the app. Repositories in personal accounts need no approval. |
| We assume | You don't list the app in GitHub's Marketplace. Time for code in your own application is not included. | Time for code in your own application is not included. |

## Steps with your own app

### Before you start

- A GitHub account with a verified email address. GitHub does not let you authorize an app without one. *(Documented)*
- A Composio project, its API key, and Composio's SDK for Python or TypeScript in your application. The API key is under Settings in the Composio dashboard. *(Documented)*
- If an agent should do the browser steps, a browser that it can control and where you are signed in to GitHub and Composio. You can also do every step yourself. *(Tested)*
- A name and a homepage address for your app. Both are public, so don't use internal addresses. *(Documented)*
- Permission to manage OAuth apps in your organization. An organization owner has it. (only for my team) *(Documented)*
- Membership in the organization whose teams your agent should see. (only for "See teams in an organization") *(Documented)*

### Set it up

#### 1. Copy the callback URL from Composio

- **Who:** Your agent, or you
- **Where:** [Composio dashboard, Auth Configs](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** Click Create, choose GitHub, and select Your Own Credentials with OAuth2. Copy the redirect URL that the form shows, which GitHub calls the callback URL. Keep the form open.
- **You should see:** You have the callback URL for this auth config.
- **Good to know:** Use the URL from your own form, even if an article shows another one. Ours ended in /api/v1/auth-apps/add, and that one worked.
- **If it fails:** If you see no redirect URL, check that Your Own Credentials is selected and not Composio Managed.
- *Tested: our run, [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github)*

#### 2. Register the OAuth app (only for only me and my customers)

- **Who:** You
- **Where:** [Your GitHub settings, Developer settings, OAuth Apps](https://github.com/settings/developers)
- **Do this:** Click New OAuth App, or Register a new application if it is your first one. Enter a name and a homepage address, paste the callback URL from Composio, and leave Enable Device Flow off. Then click Register application.
- **You should see:** GitHub shows the settings of your new app, with its Client ID.
- **Good to know:** If you see Expire user access tokens, leave it on. Composio refreshes stored credentials, but we did not test a connection for longer than GitHub's eight hours.
- **If it fails:** If you can't find the page, check that you are under OAuth Apps and not under GitHub Apps, which work differently.
- **An agent can prepare:** A name, a homepage address and a short description.
- *Tested: our run, [Creating an OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app)*

#### 3. Register the OAuth app in your organization (only for my team)

- **Who:** You
- **Where:** [Your organization's settings, Developer settings, OAuth Apps](https://github.com/settings/organizations)
- **Do this:** Open the organization's settings and click New OAuth App under Developer settings, OAuth Apps. Enter a name and a homepage address, paste the callback URL from Composio, and leave Enable Device Flow off. Then click Register application.
- **You should see:** The app's settings show your organization as the owner.
- **Good to know:** An app that the organization owns gets access automatically. An app in your personal account may need an owner's approval. If you see Expire user access tokens, leave it on. Composio refreshes stored credentials, but we did not test a connection for longer than GitHub's eight hours.
- **If it fails:** If you can't see the organization's settings, ask an owner to register the app or to give you permission.
- **An agent can prepare:** A name, a homepage address and a short description.
- *Documented: [Creating an OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app), [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app)*

#### 4. Choose the scopes in Composio

- **Who:** Your agent, or you
- **Where:** [The open auth config form in Composio](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** The form starts with seven scopes selected. Keep only what you need: repo to read code and open issues, repo and workflow to edit GitHub Actions, read:org to see teams. Composio does not preselect read:org, so add it yourself. Never leave the list empty.
- **You should see:** The list shows exactly the scopes you need, and at least one.
- **Good to know:** In our run we cleared all seven, and GitHub still recorded all seven, including access to private repositories. We don't know why. We did not test a shorter list, so compare the result later.
- **If it fails:** If you are unsure which scopes a tool needs, look at its entry on Composio's GitHub page.
- *Documented: [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Controlling scopes](https://docs.composio.dev/docs/authentication/controlling-scopes)*

#### 5. Enter the client ID and secret yourself

- **Who:** You
- **Where:** [Your GitHub settings, Developer settings, OAuth Apps](https://github.com/settings/developers)
- **Do this:** In your app's settings, click Generate a new client secret. Copy the Client ID and the secret into Composio's form, then click Create Auth Config. Move the secret yourself, and never paste it into a chat with an agent.
- **You should see:** The new auth config is listed, with no connected accounts yet.
- **Good to know:** GitHub shows the secret only once. If you lose it, generate a new one.
- **If it fails:** If connecting fails later with incorrect_client_credentials, copy both values again from the same app.
- **An agent can prepare:** The Client ID, which is not secret, and every other field of the form.
- *Documented: [Troubleshooting access token request errors](https://docs.github.com/en/apps/oauth-apps/maintaining-oauth-apps/troubleshooting-oauth-app-access-token-request-errors), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github)*

#### 6. Use this auth config in your code

- **Who:** Your agent, or you
- **Where:** [Your application's code. Composio's page has complete examples](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app)
- **Do this:** Copy the auth config ID, which starts with ac_. An auth config that you made in the dashboard also needs one setting: update it in code with is_enabled_for_tool_router set to true (isEnabledForToolRouter in TypeScript). Then create a session with your own ID for the user, and pass the auth config ID under github in auth_configs (Python) or authConfigs (TypeScript).
- **You should see:** You have a session. It is Composio's link between one user, their connected accounts and the tools.
- **Good to know:** If you leave out the auth config ID, the session uses Composio's default setup for GitHub instead of this auth config.
- **If it fails:** If creating the session fails, check that the API key belongs to the project that holds the auth config.
- *Documented: [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Approve and connect

#### 7. Connect your own account

- **Who:** You
- **Where:** [Your code, in the session you created](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Call session.authorize("github") and open the link that it returns. On GitHub, check that the page names your app, and check the permissions. If an organization that you need shows Request, click it. Then click Authorize.
- **You should see:** The connected account changes to Active.
- **Good to know:** If you own the organization, you can approve the app yourself. Active does not prove access to an organization's repositories.
- **If it fails:** If the page shows Composio's app instead of yours, the session does not use your auth config. Pass its ID and connect again.
- **An agent can prepare:** The code that asks for the link. You review the permissions and give consent.
- **Who approves:** You, as the person who connects
- *Documented: [Authorizing OAuth apps (for users)](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/authorizing-oauth-apps), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating)*

#### 8. Get your app approved in your organization (only for my team)

- **Who:** Your organization owner
- **When:** Only if the app does not belong to your organization
- **Where:** [GitHub. Owners review it under OAuth app policy](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)
- **Do this:** Skip this step if you registered the app in the organization. Otherwise, connect your own account first. Then open the app under Authorized OAuth Apps in your settings, and click Request access next to the organization. An owner opens the OAuth app policy, clicks Review and then Grant access.
- **You should see:** The app can see the organization's private repositories.
- **Good to know:** You can avoid this step if the organization owns the app.
- **If it fails:** If the owner refuses, ask which permission caused concern, or ask them to register the app in the organization.
- **An agent can prepare:** A short message to the owner: what the app does, and why it needs each scope.
- **Who approves:** Your organization owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Test with a repository in your own account.
- *Documented: [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Requesting organization approval for OAuth apps](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/requesting-organization-approval-for-oauth-apps), [Approving OAuth apps for your organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)*

#### 9. Get approval in each customer's organization (only for my customers)

- **Who:** Each customer's organization owner
- **When:** Only if a customer's organization restricts OAuth apps
- **Where:** [The customer's GitHub organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)
- **Do this:** Ask each customer whether their repositories belong to an organization that restricts OAuth apps. If so, one of their members connects and clicks Request, and an owner clicks Grant access under OAuth app policy.
- **You should see:** The customer's private repositories appear in your product.
- **Good to know:** Each organization decides for itself. Repositories in a personal account need no approval.
- **If it fails:** If the owner refuses, ask which permission caused concern and whether you can do without it.
- **An agent can prepare:** A message for customers: what your product does on GitHub, and why it needs each scope.
- **Who approves:** Each customer's organization owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Connect customers whose organizations need no approval.
- *Documented: [Authorizing OAuth apps (for users)](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/authorizing-oauth-apps), [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Requesting organization approval for OAuth apps](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/requesting-organization-approval-for-oauth-apps), [Approving OAuth apps for your organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)*

#### 10. Let your users connect their own accounts (only for my team and my customers)

- **Who:** You
- **Where:** [Your application](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Create a session for each user with that user's own ID, and send them the link from session.authorize("github"). They review the permissions and their organizations, and click Authorize.
- **You should see:** Each person has their own Active connected account in Composio.
- **Good to know:** Each connection acts as the person who made it. Never share one connection between people.
- **If it fails:** If a connection stays Initiated, that person did not finish. Send them a new link.
- **An agent can prepare:** The code that creates a session for each user and calls session.authorize("github").
- **Who approves:** Each person who connects
- *Documented: [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Check that it works

#### 11. Check which account is connected

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("GITHUB_GET_THE_AUTHENTICATED_USER", ...) without any arguments. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and data shows the account that you meant to connect.
- **Good to know:** This proves who is connected, and nothing about repositories. It works even without any scope.
- **If it fails:** If the session finds no account, check that it uses the same user ID and auth config as the connection.
- *Tested: our run, [REST API: users](https://docs.github.com/en/rest/users/users), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 12. Compare what GitHub really granted

- **Who:** You
- **Where:** [Your GitHub settings, Applications, Authorized OAuth Apps](https://github.com/settings/applications)
- **Do this:** Open the app in the list and compare its permissions with the scopes you chose.
- **You should see:** GitHub lists the permissions you chose, and no others.
- **Good to know:** Don't skip this. In our run, the account was Active and a tool worked, yet GitHub had recorded more permissions than we chose. People can also change permissions later.
- **If it fails:** If GitHub lists more, revoke the app on the same page. Then check the scopes in the auth config, keep at least one selected, and connect again.
- *Tested: our run, [Scopes for OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps), [Reviewing your authorized OAuth apps](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/reviewing-your-authorized-oauth-apps)*

#### 13. List a few private repositories (only for "Read code and open issues")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER", ...) with the arguments type set to private and per_page set to 5. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize a private repository in data.
- **Good to know:** An empty list proves nothing. Look for a repository that you know exists, also one from the organization you need.
- **If it fails:** If an organization's repositories are missing, its owner has probably not approved the app yet.
- *Documented: [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 14. Open one issue in a test repository (only for "Read code and open issues")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a repository that you use for tests. Call session.execute("GITHUB_CREATE_AN_ISSUE", ...) once, with the arguments owner, repo and title. People who watch the repository will see the issue.
- **You should see:** result_type (resultType in TypeScript) is completed, and the issue appears on GitHub under your name.
- **Good to know:** If you are unsure whether the call worked, look on GitHub before you repeat it. Close the issue when you are done.
- **If it fails:** If GitHub answers 404 for a repository that exists, the connection has no access to it. Check the scopes and the organization's approval.
- *Documented: [Troubleshooting the REST API](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 15. Add a harmless workflow on a test branch (only for "Edit GitHub Actions")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Create a branch in a repository that you use for tests. Call session.execute("GITHUB_CREATE_OR_UPDATE_FILE_CONTENTS", ...) once, with the arguments owner, repo, branch, path, content and message. Use a path in .github/workflows, and a workflow that starts only by hand.
- **You should see:** result_type (resultType in TypeScript) is completed, and the file is on your test branch.
- **Good to know:** Check that the branch exists first. If it doesn't, the tool may write to the default branch instead.
- **If it fails:** If other files work but this one does not, the workflow scope is missing. Add it to the auth config and connect again.
- *Documented: [REST API: repository contents](https://docs.github.com/en/rest/repos/contents), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 16. List a few teams (only for "See teams in an organization")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("GITHUB_LIST_TEAMS", ...) with the arguments org and per_page set to 5. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize the team names in data.
- **Good to know:** An empty list can mean that the organization has no teams that you can see. Compare it with the Teams page on GitHub.
- **If it fails:** If GitHub refuses the call, check that read:org was granted and that the organization's owner approved the app.
- *Documented: [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [REST API: teams](https://docs.github.com/en/rest/teams/teams), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

### If something goes wrong

- **An organization's repositories are missing, or GitHub answers 404 for a repository that exists.** (only for my team and my customers) GitHub answers 404 instead of naming a permission problem. Open the app under Authorized OAuth Apps and look at the organization. If it says Request access, click it and ask an owner to approve the app. *(Documented)*
- **The app can't reach an organization that uses single sign-on.** (only for my team and my customers) Revoke the app under Authorized OAuth Apps. Sign in to the organization through its single sign-on page, and connect again while that session is active. *(Documented)*
- **GitHub lists more permissions than you chose.** We saw this after clearing every scope in Composio, and don't know the cause. Revoke the app on GitHub, keep the scopes you need selected, and connect again. Then compare the list once more. GitHub also keeps earlier permissions for people who already authorized the app. *(Documented)*
- **GitHub reports redirect_uri_mismatch.** Copy the redirect URL from your Composio auth config again, and compare it with the callback URL in your GitHub app. They must match exactly. *(Documented)*
- **GitHub's consent page shows Composio's app instead of yours.** The session uses Composio's default app. Pass the ID of your own auth config when you create the session, and connect again. *(Documented)*
- **Your agent can change normal files, but not files in .github/workflows.** (only for "Edit GitHub Actions") The connection has repo but not workflow. Add workflow to the auth config and connect again. *(Documented)*
- **GitHub reports unverified_user_email, or does not let somebody authorize the app.** That person must verify the primary email address in their GitHub settings, and then connect again. *(Documented)*
- **A connection worked, and later shows Expired.** GitHub's access tokens can expire after eight hours, and its refresh tokens after six months without use. Composio refreshes stored credentials. If the account still shows Expired, that person has to connect again. *(Documented)*
- **The account is Active, but your session can't find it.** Check that the session uses the same user ID and the same auth config as the account, and that is_enabled_for_tool_router is on. You can't change the user ID of an existing account, so connect again under the right one. *(Documented)*

## Steps with Composio's managed app

### Before you start

- A GitHub account with a verified email address. GitHub does not let you authorize an app without one. *(Documented)*
- A Composio project, its API key, and Composio's SDK for Python or TypeScript in your application. The API key is under Settings in the Composio dashboard. *(Documented)*
- If an agent should do the browser steps, a browser that it can control and where you are signed in to Composio. You can also do every step yourself. *(Inferred: An agent completed the same kind of form in Composio's dashboard during our own-app run.)*
- Membership in the organization whose teams your agent should see. (only for "See teams in an organization") *(Documented)*

### Set it up

#### 1. Create an auth config with Composio's app

- **Who:** Your agent, or you
- **Where:** [Composio dashboard, Auth Configs](https://dashboard.composio.dev/~/project/auth-configs)
- **Do this:** Click Create, choose GitHub and keep Composio Managed. The form starts with seven scopes selected. Keep only what you need: repo to read code and open issues, repo and workflow to edit GitHub Actions, read:org to see teams. Then click Create Auth Config.
- **You should see:** The new auth config is listed, with no connected accounts yet.
- **Good to know:** read:org is not preselected. If you add it, check later that GitHub really granted it.
- **If it fails:** If the form does not offer a scope you need, use your own app instead.
- *Documented: [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), [Controlling scopes](https://docs.composio.dev/docs/authentication/controlling-scopes)*

#### 2. Use this auth config in your code

- **Who:** Your agent, or you
- **Where:** [Your application's code. Composio's page has complete examples](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app)
- **Do this:** Copy the auth config ID, which starts with ac_. An auth config that you made in the dashboard also needs one setting: update it in code with is_enabled_for_tool_router set to true (isEnabledForToolRouter in TypeScript). Then create a session with your own ID for the user, and pass the auth config ID under github in auth_configs (Python) or authConfigs (TypeScript).
- **You should see:** You have a session. It is Composio's link between one user, their connected accounts and the tools.
- **Good to know:** If you leave out the auth config ID, the session uses Composio's default setup for GitHub instead of this auth config.
- **If it fails:** If creating the session fails, check that the API key belongs to the project that holds the auth config.
- *Documented: [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Approve and connect

#### 3. Connect your own account

- **Who:** You
- **Where:** [Your code, in the session you created](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Call session.authorize("github") and open the link that it returns. On GitHub, check the permissions. The page names Composio's app. If an organization that you need shows Request, click it. Then click Authorize.
- **You should see:** The connected account changes to Active.
- **Good to know:** If you own the organization, you can approve the app yourself. Active does not prove access to an organization's repositories.
- **If it fails:** If GitHub does not let you authorize the app, check that your primary email address is verified in your GitHub settings. Then open a new link.
- **An agent can prepare:** The code that asks for the link. You review the permissions and give consent.
- **Who approves:** You, as the person who connects
- *Documented: [Authorizing OAuth apps (for users)](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/authorizing-oauth-apps), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating)*

#### 4. Get Composio's app approved in your organization (only for my team)

- **Who:** Your organization owner
- **When:** Only if your organization restricts OAuth apps
- **Where:** [GitHub. Owners review it under OAuth app policy](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)
- **Do this:** Connect your own account first. Then open the app under Authorized OAuth Apps in your settings, and click Request access next to the organization. An owner opens the organization's OAuth app policy, clicks Review and then Grant access.
- **You should see:** The app can see the organization's private repositories.
- **Good to know:** New organizations restrict OAuth apps by default. The approval covers this one app.
- **If it fails:** If the owner refuses, ask which permission caused concern. The app keeps access to public data only.
- **An agent can prepare:** A short message to the owner: what your agent does, and why it needs each scope.
- **Who approves:** Your organization owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Test with a repository in your own account.
- *Documented: [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Requesting organization approval for OAuth apps](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/requesting-organization-approval-for-oauth-apps), [Approving OAuth apps for your organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)*

#### 5. Get approval in each customer's organization (only for my customers)

- **Who:** Each customer's organization owner
- **When:** Only if a customer's organization restricts OAuth apps
- **Where:** [The customer's GitHub organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)
- **Do this:** Ask each customer whether their repositories belong to an organization that restricts OAuth apps. If so, one of their members connects and clicks Request, and an owner clicks Grant access under OAuth app policy.
- **You should see:** The customer's private repositories appear in your product.
- **Good to know:** Each organization decides for itself. Repositories in a personal account need no approval.
- **If it fails:** If the owner refuses, ask which permission caused concern and whether you can do without it.
- **An agent can prepare:** A message for customers: what your product does on GitHub, and why it needs each scope.
- **Who approves:** Each customer's organization owner
- **Have ready:** What the app does, and that it acts as the person who connects; The exact scopes and why you need each one
- **In the meantime:** Connect customers whose organizations need no approval.
- *Documented: [Authorizing OAuth apps (for users)](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/authorizing-oauth-apps), [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Requesting organization approval for OAuth apps](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/requesting-organization-approval-for-oauth-apps), [Approving OAuth apps for your organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization)*

#### 6. Let your users connect their own accounts (only for my team and my customers)

- **Who:** You
- **Where:** [Your application](https://docs.composio.dev/docs/authentication/manually-authenticating)
- **Do this:** Create a session for each user with that user's own ID, and send them the link from session.authorize("github"). They review the permissions and their organizations, and click Authorize.
- **You should see:** Each person has their own Active connected account in Composio.
- **Good to know:** Each connection acts as the person who made it. Never share one connection between people.
- **If it fails:** If a connection stays Initiated, that person did not finish. Send them a new link.
- **An agent can prepare:** The code that creates a session for each user and calls session.authorize("github").
- **Who approves:** Each person who connects
- *Documented: [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account)*

### Check that it works

#### 7. Check which account is connected

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("GITHUB_GET_THE_AUTHENTICATED_USER", ...) without any arguments. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and data shows the account that you meant to connect.
- **Good to know:** This proves who is connected, and nothing about repositories. It works even without any scope.
- **If it fails:** If the session finds no account, check that it uses the same user ID and auth config as the connection.
- *Documented: [REST API: users](https://docs.github.com/en/rest/users/users), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 8. Compare what GitHub really granted

- **Who:** You
- **Where:** [Your GitHub settings, Applications, Authorized OAuth Apps](https://github.com/settings/applications)
- **Do this:** Open the app in the list and compare its permissions with the scopes you chose.
- **You should see:** GitHub lists the permissions you chose, and no others.
- **Good to know:** Don't rely on Active alone. If you added read:org, this page shows whether you got it.
- **If it fails:** If GitHub lists more, revoke the app on the same page. Then check the scopes in the auth config, keep at least one selected, and connect again.
- *Documented: [Scopes for OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps), [Reviewing your authorized OAuth apps](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/reviewing-your-authorized-oauth-apps)*

#### 9. List a few private repositories (only for "Read code and open issues")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER", ...) with the arguments type set to private and per_page set to 5. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize a private repository in data.
- **Good to know:** An empty list proves nothing. Look for a repository that you know exists, also one from the organization you need.
- **If it fails:** If an organization's repositories are missing, its owner has probably not approved the app yet.
- *Documented: [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 10. Open one issue in a test repository (only for "Read code and open issues")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Pick a repository that you use for tests. Call session.execute("GITHUB_CREATE_AN_ISSUE", ...) once, with the arguments owner, repo and title. People who watch the repository will see the issue.
- **You should see:** result_type (resultType in TypeScript) is completed, and the issue appears on GitHub under your name.
- **Good to know:** If you are unsure whether the call worked, look on GitHub before you repeat it. Close the issue when you are done.
- **If it fails:** If GitHub answers 404 for a repository that exists, the connection has no access to it. Check the scopes and the organization's approval.
- *Documented: [Troubleshooting the REST API](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 11. Add a harmless workflow on a test branch (only for "Edit GitHub Actions")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Create a branch in a repository that you use for tests. Call session.execute("GITHUB_CREATE_OR_UPDATE_FILE_CONTENTS", ...) once, with the arguments owner, repo, branch, path, content and message. Use a path in .github/workflows, and a workflow that starts only by hand.
- **You should see:** result_type (resultType in TypeScript) is completed, and the file is on your test branch.
- **Good to know:** Check that the branch exists first. If it doesn't, the tool may write to the default branch instead.
- **If it fails:** If other files work but this one does not, the workflow scope is missing. Add it to the auth config and connect again.
- *Documented: [REST API: repository contents](https://docs.github.com/en/rest/repos/contents), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

#### 12. List a few teams (only for "See teams in an organization")

- **Who:** Your agent, or you
- **Where:** [Your code, in the same session](https://docs.composio.dev/docs/sessions/executing-tools)
- **Do this:** Call session.execute("GITHUB_LIST_TEAMS", ...) with the arguments org and per_page set to 5. It only reads data.
- **You should see:** result_type (resultType in TypeScript) is completed, and you recognize the team names in data.
- **Good to know:** An empty list can mean that the organization has no teams that you can see. Compare it with the Teams page on GitHub.
- **If it fails:** If GitHub refuses the call, check that read:org was granted and that the organization's owner approved the app.
- *Documented: [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), [REST API: teams](https://docs.github.com/en/rest/teams/teams), [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools)*

### If something goes wrong

- **An organization's repositories are missing, or GitHub answers 404 for a repository that exists.** (only for my team and my customers) GitHub answers 404 instead of naming a permission problem. Open the app under Authorized OAuth Apps and look at the organization. If it says Request access, click it and ask an owner to approve the app. *(Documented)*
- **The app can't reach an organization that uses single sign-on.** (only for my team and my customers) Revoke the app under Authorized OAuth Apps. Sign in to the organization through its single sign-on page, and connect again while that session is active. *(Documented)*
- **Your agent can change normal files, but not files in .github/workflows.** (only for "Edit GitHub Actions") The connection has repo but not workflow. Add workflow to the auth config and connect again. *(Documented)*
- **GitHub reports unverified_user_email, or does not let somebody authorize the app.** That person must verify the primary email address in their GitHub settings, and then connect again. *(Documented)*
- **Calls fail with HTTP 429.** Wait for the number of seconds in Retry-After. If the error code is 7800, the limit comes from Composio's shared app and not from GitHub. Your own app avoids that limit. *(Documented)*
- **The account is Active, but your session can't find it.** Check that the session uses the same user ID and the same auth config as the account, and that is_enabled_for_tool_router is on. You can't change the user ID of an existing account, so connect again under the right one. *(Documented)*

## What an agent can do

**An agent can carry out:** Copy the callback URL from Composio; Choose the scopes in Composio; Create an auth config with Composio's app; Use this auth config in your code; Check which account is connected; List a few private repositories; Open one issue in a test repository; Add a harmless workflow on a test branch; List a few teams.

**A person must do:** Register the OAuth app; Register the OAuth app in your organization; Enter the client ID and secret yourself; Connect your own account; Get Composio's app approved in your organization; Get your app approved in your organization; Get approval in each customer's organization; Let your users connect their own accounts; Compare what GitHub really granted.

## What we tested

**2026-12-24.** We connected one personal account through our own GitHub OAuth app and read its profile. The consent page showed our app's name, the account became Active, and GITHUB_GET_THE_AUTHENTICATED_USER returned the expected person. GitHub still listed all seven scopes, although we had cleared them. Our notes don't say who did every single click.

- The agent: Started the auth config in Composio and cleared the seven preselected scopes; Handled the client secret, with permission. This guide leaves that to a person.
- A person: Signed in to GitHub and Composio; Allowed the agent to generate the client secret.

### Corrected after checking the documentation

- We first noted: Clearing every scope in Composio gives minimal access. Correct is: In our run, GitHub still recorded all seven preselected scopes. The cause is unknown, so check what GitHub granted.
- We first noted: Some instructions show a callback URL that ends in /api/v3/toolkits/auth/callback. Correct is: Our form showed one that ends in /api/v1/auth-apps/add, and it worked. Composio's GitHub page shows the same one. Always copy it from your own form.

### Not verified

- Composio's managed GitHub app. This route comes from documentation only.
- Whether Composio's managed app may ask for read:org.
- A shorter list of scopes, and whether GitHub then grants only those.
- Reading private repositories, opening issues, editing workflows and listing teams.
- Registering an app in an organization, and approval by an organization owner.
- Connecting and running tools from application code with a session.
- A connection that lasts longer than eight hours, and how its token is refreshed.
- A GitHub App instead of an OAuth app.

## Sources

- [Creating an OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app), read on 2026-12-25
- [Scopes for OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps), read on 2026-12-25
- [Authorizing OAuth apps (for developers)](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps), read on 2026-12-25
- [Differences between GitHub Apps and OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps), read on 2026-12-25
- [Authorizing OAuth apps (for users)](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/authorizing-oauth-apps), read on 2026-12-25
- [Reviewing your authorized OAuth apps](https://docs.github.com/en/apps/oauth-apps/using-oauth-apps/reviewing-your-authorized-oauth-apps), read on 2026-12-25
- [About OAuth app access restrictions](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/about-oauth-app-access-restrictions), read on 2026-12-25
- [Requesting organization approval for OAuth apps](https://docs.github.com/en/account-and-profile/how-tos/organization-membership/requesting-organization-approval-for-oauth-apps), read on 2026-12-25
- [Approving OAuth apps for your organization](https://docs.github.com/en/organizations/managing-oauth-access-to-your-organizations-data/approving-oauth-apps-for-your-organization), read on 2026-12-25
- [About authentication with single sign-on](https://docs.github.com/en/enterprise-cloud@latest/authentication/authenticating-with-single-sign-on/about-authentication-with-single-sign-on), read on 2026-12-25
- [About GitHub Marketplace for apps](https://docs.github.com/en/apps/github-marketplace/github-marketplace-overview/about-github-marketplace-for-apps), read on 2026-12-25
- [Troubleshooting authorization request errors](https://docs.github.com/en/apps/oauth-apps/maintaining-oauth-apps/troubleshooting-authorization-request-errors), read on 2026-12-25
- [Troubleshooting access token request errors](https://docs.github.com/en/apps/oauth-apps/maintaining-oauth-apps/troubleshooting-oauth-app-access-token-request-errors), read on 2026-12-25
- [REST API: repository contents](https://docs.github.com/en/rest/repos/contents), read on 2026-12-25
- [REST API: teams](https://docs.github.com/en/rest/teams/teams), read on 2026-12-25
- [REST API: users](https://docs.github.com/en/rest/users/users), read on 2026-12-25
- [Troubleshooting the REST API](https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api), read on 2026-12-25
- [Composio GitHub toolkit](https://docs.composio.dev/toolkits/github), read on 2026-12-25
- [Composio managed OAuth apps](https://docs.composio.dev/toolkits/managed-auth), read on 2026-12-24
- [Managed vs custom auth](https://docs.composio.dev/docs/authentication/custom-app-vs-managed-app), read on 2026-12-24
- [Controlling scopes](https://docs.composio.dev/docs/authentication/controlling-scopes), read on 2026-12-24
- [Manual auth management (Connect Links and status)](https://docs.composio.dev/docs/authentication/manually-authenticating), read on 2026-12-24
- [When a session can't find a connected account](https://docs.composio.dev/docs/authentication/session-cant-find-account), read on 2026-12-24
- [Composio quickstart](https://docs.composio.dev/docs/quickstart), read on 2026-12-24
- [Execute session tools](https://docs.composio.dev/docs/sessions/executing-tools), read on 2026-12-24
- [Composio rate limits](https://docs.composio.dev/reference/rate-limits), read on 2026-12-24
