# What failed and why

| Priority | Observation | Evidence and diagnosis | Decision |
|---|---|---|---|
| Blocker | The test adds a destructive action | The writing prompt requested cleanup. Generated steps paired creation with deletion or archiving. The application checked for the right tool but allowed unrelated follow-up text. | Ship a validation check at selection time. Keep the original guide available for audit. |
| Blocker | Research cannot finish during provider disruptions | Three runs ended after repeated 503 responses. The candidate still failed after an extra retry at the writing stage. | Keep existing limits. Surface an opened reference where available. A link earns no completion credit. |
| High | One quota refusal | Todoist V2 received 429 after identification. The trace does not say when capacity will return. | Stop. Do not issue another paid or free request automatically. |
| High | Identification can time out | Notion V2 stopped on the first model call after 30 seconds, before the 280-second overall ceiling. | Keep the existing timeout message. Measure a larger sample before extending waits. |
| High | A successful credential configuration can precede an unusable plan | Notion's custom instructions jump from saving credentials to testing without an explicit user connection. | Keep the guide partial. Next add a check that a user authorization step precedes validation. |
| High | A citation may support part of a claim | Notion page retrieval is not proof of access to all page content. A single mapped tool can also under-cover a compound action label. | Require evidence for each intended effect. Keep this open for an independent review. |
| Medium | Weak source selection | The original Dropbox trace included community discussion pages. Moving those pages later changed retrieval but produced no guide. | Keep the ranking change experimental. |

## What to investigate next

For the next sample, record the failed stage, status class and elapsed time. Track the proportion of unfamiliar-app requests producing a guide, the proportion of those guides passing all critical checks, and the first successful action reported by a consenting developer. Keep these denominators separate. Convert each confirmed failure into a sanitized regression example. No new production tracking was added.
