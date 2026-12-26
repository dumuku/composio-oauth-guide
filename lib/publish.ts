import { finalizeGuide } from "./assessment";
import { reviewGenerated, unsafeInstruction, type EvidenceIndex } from "./reliability";
import {
  findContradictions,
  findMissingInstructions,
  findUnseenSources,
  listProvenance,
  normalizeUrl,
} from "./research/check";
import type { Page } from "./research/researcher";
import type { ComposioFacts } from "./research/composio";
import { type Guide, type GuideDraft, guideDraftSchema } from "./schema";

// Decides whether a researched draft may be saved. It never adds a fact: it
// lowers what is not supported, marks what is missing, and blocks the rest.

type Input = {
  evidence?: EvidenceIndex;
  draft: GuideDraft;
  app: { id: string; name: string; domain: string };
  pages: Page[];
  facts: ComposioFacts;
};

export type PublishResult =
  | { isUsable: true; guide: Guide }
  | { isUsable: false; problems: string[] };

export function prepareGuide({ draft: original, app, pages, facts, evidence }: Input): PublishResult {
  const draft = structuredClone(original);
  // Identity decides where the guide is found, so the application sets it.
  draft.app.id = app.id;
  draft.app.name = app.name;
  draft.app.domains = [
    app.domain,
    ...draft.app.domains.filter((domain) => domain.endsWith(`.${app.domain}`)),
  ];

  const provenance = listProvenance(pages, facts);
  const unseen = findUnseenSources(draft, new Set(provenance.keys()));
  draft.sources = draft.sources.map((source) => ({
    ...source,
    via: provenance.get(normalizeUrl(source.url)),
  }));
  const open = openUnsupportedDecisions(draft, facts);
  const lowered = lowerUnsupportedClaims(draft, unseen.map(({ id }) => id));
  removeUnknownLinks(draft, unseen.map(({ url }) => url));
  remindToCheckAccess(draft);

  const missing = findMissingInstructions(draft);
  const warnings = [
    ...draft.metadata.warnings,
    ...(lowered > 0
      ? [
          `${lowered} ${lowered === 1 ? "statement" : "statements"} cited a page that the research never opened. We marked ${lowered === 1 ? "it" : "them"} as uncertain.`,
        ]
      : []),
    ...(open > 0
      ? [
          `${open === 1 ? "One permission, eligibility or approval statement has" : `${open} permission, eligibility or approval statements have`} no page behind ${open === 1 ? "it" : "them"} that was opened, so the guide shows ${open === 1 ? "it" : "them"} as not confirmed.`,
        ]
      : []),
    ...(missing.length > 0
      ? [
          "Some steps are missing for one of the routes. Check the provider's documentation before you rely on them.",
        ]
      : []),
  ];
  draft.metadata = {
    ...draft.metadata,
    // Nobody has reviewed it, whatever the draft says.
    origin: "generated",
    verification: "unverified",
    lastVerified: null,
    warnings,
    quality: warnings.length > 0 ? "partial" : "complete",
  };

  reviewGenerated(draft,evidence ?? new Map());
  const checked = guideDraftSchema.safeParse(draft);
  const problems = [
    ...(checked.success
      ? []
      : checked.error.issues.map(
          ({ path, message }) => `${path.join(".")}: ${message}`,
        )),
    ...findContradictions(draft, facts),
    // Without instructions for an own app, the guide misses its purpose.
    ...missing.filter((problem) => problem.includes("setup step for own-app")),
    ...(hasSecret(original) || hasSecret(draft) ? ["The guide contains something like a secret"] : []),
    ...(unsafeInstruction(draft) ? ["Unsafe credential delegation"] : []),
  ];
  return problems.length > 0
    ? { isUsable: false, problems }
    : { isUsable: true, guide: finalizeGuide(draft) };
}

/** Counts the claims that lost their only source, and marks them uncertain. */
function lowerUnsupportedClaims(draft: GuideDraft, unseenIds: string[]): number {
  if (unseenIds.length === 0) return 0;
  const unseen = new Set(unseenIds);
  let count = 0;
  const visit = (value: unknown) => {
    if (value === null || typeof value !== "object") return;
    if ("refs" in value && "label" in value) {
      const claim = value as { refs: string[]; label: string };
      claim.refs = claim.refs.filter((ref) => !unseen.has(ref));
      if (claim.label === "documented" && claim.refs.length === 0) {
        count += 1;
        if ("basis" in claim) {
          Object.assign(claim, {
            min: 0,
            max: null,
            label: "unknown",
            basis: "We could not check the page that was given as the source.",
          });
        } else {
          claim.label = "uncertain";
        }
      }
    }
    Object.values(value).forEach(visit);
  };
  visit(draft);
  draft.sources = draft.sources.filter(({ id }) => !unseen.has(id));
  return count;
}

const UNCONFIRMED_TIME = {
  min: 0,
  max: null,
  label: "unknown" as const,
  basis: "No page that was opened confirms this.",
};

/** A default list says what an app asks for, not what it may use. */
const RESTS_ON_DEFAULT = /\bdefaults?\b/i;

/**
 * Permissions, eligibility and approvals decide which route a developer takes.
 * They need a page that was opened: a search result alone settles nothing, and
 * neither does a claim that lost its source. This changes the status itself, so
 * the assessment, the recommendation and the stored guide all follow it.
 * Everything else in the guide stays. Returns how many decisions it opened.
 */
function openUnsupportedDecisions(
  draft: GuideDraft,
  facts: ComposioFacts,
): number {
  const opened = new Set(
    draft.sources
      .filter(({ via }) => via === "read" || via === "application")
      .map(({ id }) => id),
  );
  const isSupported = ({ label, refs }: { label: string; refs: string[] }) =>
    label !== "uncertain" && label !== "unknown" && refs.some((ref) => opened.has(ref));
  let count = 0;

  for (const { label, scopes, action, coverage } of draft.capabilities) {
    const isActionKnown =
      action.kind !== "unknown" &&
      (isSupported(action.evidence) ||
        (action.kind === "native" && facts.tools.includes(action.tool)));
    for (const entry of coverage) {
      if (entry.status === "uncertain") continue;
      const isManaged = entry.route === "managed";
      const isConfirmed =
        isSupported(entry.reason.evidence) &&
        (entry.status !== "covered" || isActionKnown) &&
        !(isManaged && RESTS_ON_DEFAULT.test(entry.reason.text));
      if (isConfirmed) continue;
      count += 1;
      const names = scopes.map(({ id }) => id).join(", ") || "the permissions";
      Object.assign(entry, {
        status: "uncertain",
        cause: isActionKnown ? "permission" : "missing-action",
        nextStep: !isActionKnown
          ? `Check in Composio's documentation which tool can do this: ${label}.`
          : isManaged
            ? `Connect a test account through Composio's app, and check whether the access that was granted includes ${names}. You can also ask Composio's support.`
            : `Check in the provider's documentation whether an app of your own can ask for ${names}. Then try it with a test account.`,
      });
      entry.reason.evidence = {
        label: "uncertain",
        refs: entry.reason.evidence.refs,
      };
    }
  }

  for (const scenario of draft.scenarios) {
    const { route, audience, eligibility, facts: base, exceptions } = scenario;
    if (
      eligibility.status !== "uncertain" &&
      !isSupported(eligibility.reason.evidence)
    ) {
      count += 1;
      eligibility.status = "uncertain";
      eligibility.nextStep ??=
        route === "managed"
          ? "Ask Composio's support whether its app is open to your audience, or connect a test account first."
          : "Check in the provider's documentation who may register an app for your audience.";
      eligibility.reason.evidence = {
        label: "uncertain",
        refs: eligibility.reason.evidence.refs,
      };
    }
    for (const part of [base, ...exceptions.map((item) => item.facts)]) {
      for (const key of ["internalWaitDays", "externalWaitDays"] as const) {
        const wait = part[key];
        if (!wait || wait.label === "unknown" || isSupported(wait)) continue;
        // An own account has no administrator. That is our assumption.
        const isAssumed =
          key === "internalWaitDays" && audience === "personal" && wait.max === 0;
        if (isAssumed) continue;
        count += 1;
        // "No approval" needs a source just as much as a waiting time.
        if (wait.max === 0) part.approval = "unknown";
        part[key] = { ...UNCONFIRMED_TIME, refs: wait.refs };
      }
      const blocker = part.primaryBlocker;
      if (
        blocker?.category.endsWith("-approval") &&
        blocker.timeImpact.label !== "unknown" &&
        !isSupported(blocker.timeImpact)
      ) {
        Object.assign(blocker.timeImpact, UNCONFIRMED_TIME);
      }
    }
  }
  return count;
}

/**
 * A page that the agent read could try to place a link of its own. Steps may
 * only lead to the app's own site, to Composio or to a source we list.
 */
function removeUnknownLinks(draft: GuideDraft, unseenUrls: string[]) {
  const hosts = [
    ...draft.app.domains,
    "composio.dev",
    ...draft.sources
      .filter(({ publisher }) => publisher === "provider")
      .map(({ url }) => new URL(url).hostname),
  ];
  const isKnown = (url: string) => {
    const { hostname } = new URL(url);
    return (
      !unseenUrls.includes(url) &&
      hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`))
    );
  };
  for (const { location } of draft.steps) {
    if (location.url && !isKnown(location.url)) location.url = null;
  }
  draft.app.developerLinks = draft.app.developerLinks.filter(({ url }) =>
    isKnown(url),
  );
}

const MENTIONS_ACCESS =
  /\b(?:granted|permissions?|scopes?|denied|refused|forbidden)\b/i;

/**
 * Some success signals mislead: we saw a green badge, a success status and a
 * count of zero although the provider had refused access. A guide that does not
 * say where to look gets this reminder. The research prompts leave it out on
 * purpose, because it comes from our own attempts.
 */
export const ACCESS_REMINDER =
  "Also check which permissions were granted, and read the whole response for errors. A connected badge, a success status or an empty result alone is no proof.";

function remindToCheckAccess(draft: GuideDraft) {
  const validation = draft.steps.filter((step) => step.phase === "validation");
  for (const step of validation) {
    const { action, expectedResult, check } = step;
    if (!MENTIONS_ACCESS.test(`${action} ${expectedResult} ${check ?? ""}`)) {
      step.check = [check, ACCESS_REMINDER].filter(Boolean).join(" ");
    }
  }
}

/** Long random strings and well-known prefixes of keys and tokens. */
function hasSecret(draft: GuideDraft): boolean {
  return /\b(?:sk|pk|ghp|gho|xox[abp]|shpat|ya29|AIza)[-_.][A-Za-z0-9_-]{16,}|\bBearer [A-Za-z0-9._-]{24,}/.test(
    JSON.stringify(draft),
  );
}

/** "Example Notes" becomes "example-notes". */
export function createAppId(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
