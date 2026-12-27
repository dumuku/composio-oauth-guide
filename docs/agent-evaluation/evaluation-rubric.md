# Scoring a generated OAuth guide

[30 predeclared scenarios and weights](evaluation-cases.json) · [Case decisions](evidence-matrix.csv) · [Source audit](claims.csv)

**Unit of analysis.** A run can deliver a complete guide, a partial guide, a justified stop, or fail. All three live providers support OAuth. A failure counts against delivery and has no content score. An intermediate identity check can pass even if the report fails. A correct stop for a fictional or ambiguous input is evaluated separately.

**Scale.** Give 1 for supported and usable guidance, ½ for a material gap, 0 for an error or omission. Mark unknown explicitly with no credit. Exclude only genuinely inapplicable dimensions and normalize by applicable weight. These are reviewer judgments, not statistical estimates. A permission invented or required without warning, a false managed route, fabricated citation or binding timeline, unsafe secret handling, or incorrect authorization destination blocks release regardless of score.

## Only scorable live output · Notion V1

| Dimension | Weight | Credit | Points | Basis |
|---|---:|---:|---:|---|
| Factual accuracy | 20 | ½ | 10 | Correct public setup and insertion capability. The suggested archive step needs a different capability. |
| Evidence | 15 | ½ | 7.5 | Credential setup is grounded. The cited creation and error pages do not establish cleanup access. |
| Setup | 15 | ½ | 7.5 | Redirect and registration are present. Custom steps end after saving the auth configuration without an explicit connect and consent step. |
| Approval | 10 | ½ | 5 | Distinguishes review from setup but leaves the optional listing decision to the reader. |
| Composio route | 10 | 1 | 10 | Managed OAuth and custom credentials distinguished. Scope coverage remains explicitly uncertain. |
| Actionability | 10 | 0 | 0 | Following the creation test literally could fail with the proposed grant. |
| Effort | 5 | 1 | 5 | Managed and custom setup effort labeled estimated, approval wait separately unknown where disputed. |
| Ownership | 5 | 1 | 5 | Human handles credentials and consent. |
| Source quality | 5 | ½ | 2.5 | Official docs but no direct capability reference in the retrieved pages. |
| Uncertainty | 5 | ½ | 2.5 | Coverage caveats present. Specific invalidation warning lacks a source tied to the claim. |
| **Total** | **100** | | **55** | **Blocked by the additional action.** |

The separate [claim audit](claims.csv) samples 10 material statements and checks each against official documentation. No V2 live output was available for a paired content score. We did not impute improvement from the corrected renderer. The frozen historical 60 Asana decisions and 43-check Claude methodology are separate exercises.

## Independent review and adjudication

Claude Code delegated five specialist roles across six subagent calls. The reference reviewer saw selected documentation excerpts without guide output. The workflow reviewer assessed likely failure modes, then a separate reviewer examined the observed traces. Technical and citation reviewers received the Notion extract and reference facts. One developer advocate compared three pairs of creation steps without version labels. These are AI judgments on selected evidence. They share a model family. Codex checked the primary references, scored the guide and reconciled disputed findings.

| Creation test | Left | Right | Reviewer preference |
|---|---|---|---|
| Asana | Revised | Original | Left |
| Linear | Original | Revised | Right |
| Notion | Revised | Original | Left |

The reviewer preferred separating validation from deletion in all three comparisons. The trade-off was less precise success guidance. For example, the replacement tells developers to inspect the result in the provider interface but omits the exact parent to check. The advocate saw the permission facts. This was one blind comparison of three matched excerpts, with no human calibration or user study.

The technical reviewer identified two further issues. Saving a custom configuration does not authorize an account, and a page object does not prove a full content read. The citation reviewer questioned several tool names and the timing of token invalidation. The stored toolkit inventory confirms the tool names. The token timing remains unresolved. The parent-access prerequisite was present in the full guide despite being absent from the reviewer’s extract. That finding was excluded. The trace reviewer advised against releasing the broader candidate.

No completed OAuth grants, measured customer impact or live paired preference scores are claimed.
