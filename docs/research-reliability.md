# Reliability of generated OAuth guides

A developer should be able to justify the access requested, identify the conditions that could prevent a launch and verify each selected operation. A research run can produce a partial guide without resolving all three questions.

## Evidence and correction

The search plan asks for endpoint requirements, initial visibility, tenant policy, distribution conditions, authorization errors and decision timelines. It shares the previous search, page and model limits. The investigator separates registration, consent, distribution and marketplace listing. The writer is asked for one operation per capability, a specific validation on each applicable route and a source for each decision.

For website runs, reviewProblems in lib/reliability.ts returns targeted correction messages for a compound operation, missing tool-based validation, suspect credential handling, misleading action links and unsupported positive waits. It shares the existing correction allowance. A valid draft stays available if correction fails. A correction with more reported problems does not displace the earlier usable draft. Nobody gets an extra work or spending allowance.

## What the app enforces

- The publication pass uses the page provenance from the retriever. Search snippets do not establish access. When provider text is available, absence of a required scope in the cited provider material lowers coverage to uncertain. The presence of a string alone cannot establish the scope's semantics.
- Numeric approval ranges need a matching short provider sentence, business-day units and matching bounds. The rule rejects first replies, estimates, and common conditional wording. Without a match it treats completion time as unknown. Only the basis and source references remain on the guide. Retrieval text stays in memory during research.
- The app treats a listing requirement that has been generalized to outside users as unresolved. Where administrator restrictions are indicated, it carries a policy check across audiences. Where initial distribution matters it prompts for a visibility check before consent.
- Agent preparation text suggesting secret handling is removed. A human enters credentials. Residual detected handoff requests block the guide. Console buttons that point to documentation lose the misleading link. Raw OAuth destinations are removed from action buttons. Citations remain available separately.
- A plain word counts as a permission only when the cited page uses it near the word “scope”. This stops ordinary words such as “projects” from passing as permissions.
- An own-app step that registers a local redirect address is replaced by the redirect URI from Composio. If no step mentions the redirect URI, the registration step gets that instruction.
- If an opened provider page forbids use of its API with AI, the guide shows that quote as a blocker and in the notice at the top.
- Without a Composio toolkit, coverage through the authenticated proxy stays uncertain.
- “No waiting time published” means an unknown wait, never zero.
- If a search or an access page failed, a finding of “no OAuth” becomes uncertain. If fewer than half of the searches answer, the run stops as a service problem.
- Google enforces the structure of the draft. Code repairs small format errors, and a correction asks only for the broken parts. Approval details are kept.
- The view narrows shared examples to the selected permissions. It prefers keeping the navigation and replacing the example in place. It cannot infer every possible extra permission from prose.
- Each usable operation gets a validation for the matching route and audience. Known tests stay specific to their operation. Missing ones receive an explicitly uncertain check using the mapped action. Unresolved bundles and unknown tools tell the user to stop and confirm support. Unknown effects use sandbox precautions. A destructive test requires a disposable recoverable record and explicit confirmation.
- Generated guides remain unverified. Older generated rows without the current rules marker are evaluated on a copy before calculating ratings. This leaves existing rows intact. Curated guides take their original path. Increment the rules version when changing the stored interpretation and support the preceding version in the read schema.

## Boundaries

The checks use English terms, URL patterns and literal identifiers. They do not establish semantic entailment, provider policy, account-specific grants or endpoint behavior. Alternate documentation hosts can cause conservative downgrades. Older cached records do not provide original page excerpts. The app cannot derive a confirmed interface link, a missing operation or a safe real resource from a label. A person still needs to check disputed policy, source freshness and real task outcomes in an authorized environment.

Run the offline suite with `npm.cmd test -- --maxWorkers=2`. The fictional cases in tests/reliability.test.ts cover independent permission sets, unknown and proxy actions, listing decisions, unsupported timing, side effects, links, credential handling and cache consistency. The pre-existing benchmark remains separate. No result here measures a change in model accuracy. The [reliability round](agent-evaluation/reliability-optimization.md) reports live runs and lists the errors that these checks still miss, such as a test that needs a permission the guide does not list.
