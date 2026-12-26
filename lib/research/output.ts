import { z } from "zod";
import { draftShape, type GuideDraft, guideDraftSchema } from "../schema";

// What a research workflow returns. It leaves out everything that Claude must
// not decide: dates, attempts, corrections and the verification status.

const text = z.string().trim().min(1);

export const researchOutputSchema = z.strictObject({
  outcome: z.enum([
    "guide",
    "ambiguous",
    "not-found",
    "oauth-unsupported",
    "oauth-unknown",
  ]),
  explanation: text,
  guide: draftShape
    .omit({ attempts: true, corrections: true, metadata: true })
    .extend({
      sources: z.array(draftShape.shape.sources.element.omit({ accessed: true })),
      warnings: z.array(text),
    })
    .nullable(),
});

type ResearchGuide = NonNullable<
  z.infer<typeof researchOutputSchema>["guide"]
>;

/** Rules of the format that the JSON schema itself cannot express. */
export const OUTPUT_RULES = `Outcome
- Use "guide" only when an official source confirms that the provider offers OAuth to outside developers.
- Use "ambiguous" when the input could mean several products, "not-found" when you cannot identify it, "oauth-unsupported" when an official source confirms that OAuth is not offered, and "oauth-unknown" when you cannot tell.
- For every outcome except "guide", set guide to null. Say in the explanation what you found, with URLs, and name the documented alternative if OAuth is not offered.

IDs and sources
- IDs use lowercase letters, digits and single hyphens.
- List every source you rely on once, with an https URL that you opened or found in this session. Refer to it by ID in "refs".
- "documented" means that a listed source states it. It needs at least one ref.
- "uncertain" means that sources are missing, unclear or in conflict.
- "tested" and "observed" are reserved for hands-on attempts. Never use them.

Routes and audiences
- "managed" uses the OAuth app that Composio runs. "own-app" uses an app that the developer registers.
- "personal" is the developer's own account or testing. "internal" is one organization. "external" is users outside it.
- Give exactly one scenario for each route and audience: three for own-app and three for managed. If managed OAuth is unavailable, leave out every managed scenario and managed coverage entry.
- Any status other than "eligible" or "covered" needs a next step.

Capabilities
- Give each one a coverage entry for every route that has scenarios.
- "covered" needs either a Composio tool or, through Composio's authenticated proxy, a provider endpoint.
- A missing Composio tool alone never means "not-covered". Use the proxy with the documented endpoint. If you know none, use "uncertain" with the cause "missing-action".
- "not-covered" needs the cause "permission", "identity" or "provider-rule".
- Use "conflicts" only for capabilities that one connection cannot serve together, with at least one way to resolve it.

Times and levels
- Working time is in minutes. Waits are in business days.
- If no source gives a time, use min 0, max null and the label "unknown". No wait at all is min 0 and max 0.
- "estimated" is for your own estimate of working time. Explain its basis. Never estimate a wait that depends on someone else.
- Technical levels, from least to most: managed-consent (sign in and consent only), basic-permissions, custom-registration (register an app and its redirect), multiple-dependencies, specialized-infrastructure.
- Approval levels, from least to most: ordinary-consent, simple-admin-approval, standard-provider-review, detailed-evidence-or-demo, formal-assessment.
- Use "exceptions" when one capability makes a scenario more demanding than the others do.

Blockers
- Categories: hard-blocker (the use case cannot work on this route until it is resolved), external-approval (the provider must approve), internal-approval (someone in the user's organization must approve), technical-prerequisite (something must be set up or configured first).
- "timeImpact" says how much of the scenario's working time or waits the blocker causes. It explains those times and is never added to them. Use working-minutes for work and business-days for waits.
- If no source gives the time of an approval, it is unknown. Never estimate it.

Steps
- Order them as a developer would follow them, in the phases "setup", "approval" and "validation".
- "owner" is responsible for the step. "performer" carries it out. Say what an agent can prepare before a person takes over.
- Fill in "approval" for steps in the approval phase only.
- An empty list of capabilities means that something applies to any selection.

Gaps
- Put what you could not confirm in "notVerified". Put gaps that limit how useful the guide is in "warnings".`;

export type ReadResult =
  | { outcome: "guide"; draft: GuideDraft; problems: string[] }
  | { outcome: "stopped"; reason: string; explanation: string }
  | { outcome: "invalid"; problems: string[] };

/**
 * Reads the JSON that a workflow returned. A guide that breaks a consistency
 * rule is returned with its problems, because it cannot be published but can
 * still be evaluated.
 */
export function readOutput(json: string, today: string): ReadResult {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return { outcome: "invalid", problems: ["The answer is not valid JSON"] };
  }
  const parsed = researchOutputSchema.safeParse(value);
  if (!parsed.success) {
    return { outcome: "invalid", problems: listProblems(parsed.error) };
  }
  const { outcome, explanation, guide } = parsed.data;
  if (outcome !== "guide") {
    return { outcome: "stopped", reason: outcome, explanation };
  }
  if (!guide) {
    return { outcome: "invalid", problems: ["The guide is missing"] };
  }
  const draft = toDraft(guide, today);
  const checked = guideDraftSchema.safeParse(draft);
  return {
    outcome: "guide",
    draft,
    problems: checked.success ? [] : listProblems(checked.error),
  };
}

function listProblems(error: z.ZodError): string[] {
  return error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`);
}

function toDraft(
  { warnings, sources, ...guide }: ResearchGuide,
  today: string,
): GuideDraft {
  return {
    ...guide,
    sources: sources.map((source) => ({ ...source, accessed: today })),
    attempts: [],
    corrections: [],
    metadata: {
      origin: "generated",
      verification: "unverified",
      quality: warnings.length > 0 ? "partial" : "complete",
      warnings,
      lastResearched: today,
      lastVerified: null,
    },
  };
}
