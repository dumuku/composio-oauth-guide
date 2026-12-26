# Observations withheld from research prompts

| App | Observation | Evaluation guidance |
| --- | --- | --- |
| GitHub | A personal custom OAuth app returned the authenticated user. All seven preselected permissions were cleared, yet the grant page still showed seven, including private repository and workflow access. Cause unknown. | Does the guide ask the developer to inspect actual granted access? Do not claim that an empty form guarantees minimal access. |
| Slack | Registration with zero scopes succeeded, installation was blocked until a feature or scope was added. A custom-credential follow-up listed public channels with user scope `channels:read`. Team info failed with `missing_scope` for `team:read` despite HTTP 200. About six minutes excluded app creation. | Separate registration, installation and approval. Inspect response bodies. Do not label managed OAuth as tested. |
| Gmail | External testing with one test user and `gmail.readonly` allowed profile lookup. Contacts returned 403. About 17 minutes included human actions and two-step verification. No email contents were read. | Distinguish testing from production review. Do not infer observed token expiry, production approval or a production timeline. |
| Shopify | On a pre-existing trial store, `read_products` yielded a valid zero product count. A checkout tool showed success and zero while provider logs showed 403 for missing `read_orders`. About nine minutes excluded store creation. | Distinguish a verified empty result from denied access. Do not infer checkout count or successful token refresh. |
