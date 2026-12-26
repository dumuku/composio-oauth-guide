import { z } from "zod";

// The one guide format, shared by curated and generated guides.
//
// Lists are arrays, never open-ended maps, because Claude's structured output
// returns maps empty. Rules that involve several fields are checked in
// `findProblems` below, so both kinds of guide pass the same checks.

export const AUDIENCES = ["personal", "internal", "external"] as const;
export const ROUTES = ["managed", "own-app"] as const;

export type Audience = (typeof AUDIENCES)[number];
export type Route = (typeof ROUTES)[number];

/** Paths used by the application itself, so no guide may take them. */
const RESERVED_IDS = ["api", "research"];

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const httpsUrl = z.url({ protocol: /^https$/ });
const domain = z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);

/**
 * What a researcher may claim. `refs` holds the IDs of sources or attempts that
 * support the statement. This is part of the frozen output format.
 */
const evidence = z.strictObject({
  label: z.enum(["tested", "documented", "uncertain"]),
  refs: z.array(slug),
});

/**
 * Curated guides may also draw a conclusion that no source states. It must name
 * the facts it rests on and explain the step from them to the conclusion.
 */
const curatedEvidence = z.discriminatedUnion("label", [
  evidence,
  z.strictObject({
    label: z.literal("inferred"),
    refs: z.array(slug).min(1),
    reasoning: text,
  }),
]);

const party = z.enum(["you", "admin", "provider"]);

/** An empty `capabilities` list means "whatever is selected". */
const appliesTo = z.strictObject({
  routes: z.array(z.enum(ROUTES)).min(1),
  audiences: z.array(z.enum(AUDIENCES)).min(1),
  capabilities: z.array(slug),
});

/**
 * A time range. `max: null` means there is no known upper limit. Unknown is
 * `min: 0, max: null` with the label "unknown", so it can never be read as
 * zero, which is `min: 0, max: 0`.
 */
const estimate = z.strictObject({
  min: z.number().nonnegative(),
  max: z.number().nonnegative().nullable(),
  label: z.enum(["observed", "documented", "estimated", "unknown"]),
  basis: text,
  refs: z.array(slug),
});

/** Ordered from score 1 to score 5. */
export const TECHNICAL_LEVELS = [
  "managed-consent",
  "basic-permissions",
  "custom-registration",
  "multiple-dependencies",
  "specialized-infrastructure",
] as const;

/** Ordered from score 1 to score 5. */
export const APPROVAL_LEVELS = [
  "ordinary-consent",
  "simple-admin-approval",
  "standard-provider-review",
  "detailed-evidence-or-demo",
  "formal-assessment",
] as const;

/** Ordered from the most to the least important. */
export const BLOCKER_CATEGORIES = [
  "hard-blocker",
  "external-approval",
  "internal-approval",
  "technical-prerequisite",
] as const;

/** Scores run from 1 to 5. `low` and `high` differ when a fact is uncertain. */
const score = z.strictObject({ low: z.int(), high: z.int() });

const assessmentResult = z.strictObject({
  scores: z.strictObject({
    technical: score,
    activeWork: score,
    approval: score,
    wait: score,
  }),
  rating: z.enum([
    "easy",
    "moderate",
    "high",
    "easy-to-moderate",
    "moderate-to-high",
    // Too much is unknown to narrow the category down.
    "unassessed",
    // The route does not support everything that was selected.
    "not-rated",
  ]),
});

/**
 * Builds the one guide shape, before the application adds the assessments. Only
 * the evidence that a claim may cite differs between the two kinds of guide.
 */
function createDraftShape<Evidence extends z.ZodType>(evidence: Evidence) {
  const claim = z.strictObject({ text, evidence });

  const blocker = z.strictObject({
    category: z.enum(BLOCKER_CATEGORIES),
    summary: text,
    /**
     * How much of the scenario's working time or waits this blocker causes. It
     * explains those times and is never added to them.
     */
    timeImpact: estimate.extend({
      unit: z.enum(["working-minutes", "business-days"]),
    }),
    resolvedBy: party,
    nextStep: text,
    evidence,
  });

  const facts = z.strictObject({
    technical: z.enum([...TECHNICAL_LEVELS, "unknown"]),
    approval: z.enum([...APPROVAL_LEVELS, "unknown"]),
    activeWorkMinutes: estimate,
    internalWaitDays: estimate,
    externalWaitDays: estimate,
    primaryBlocker: blocker.nullable(),
  });

  /** One authentication route for one audience. */
  const scenarioDraft = z.strictObject({
    route: z.enum(ROUTES),
    audience: z.enum(AUDIENCES),
    eligibility: z.strictObject({
      status: z.enum(["eligible", "not-eligible", "uncertain"]),
      reason: claim,
      nextStep: text.nullable(),
    }),
    facts,
    /** Extra demands that apply only when one of `capabilities` is selected. */
    exceptions: z.array(
      z.strictObject({
        capabilities: z.array(slug).min(1),
        reason: claim,
        facts: facts.partial(),
      }),
    ),
    waitsRunInParallel: z.boolean(),
    assumptions: z.array(text),
  });

  const capability = z.strictObject({
    id: slug,
    label: text,
    scopes: z.array(
      z.strictObject({ id: text, identity: z.enum(["user", "bot", "app"]) }),
    ),
    /** How Composio performs the action. "proxy" is the authenticated proxy. */
    action: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("native"), tool: text, evidence }),
      z.strictObject({
        kind: z.literal("proxy"),
        endpoint: text.nullable(),
        evidence,
      }),
      z.strictObject({ kind: z.literal("unknown") }),
    ]),
    coverage: z.array(
      z.strictObject({
        route: z.enum(ROUTES),
        status: z.enum(["covered", "not-covered", "uncertain"]),
        cause: z
          .enum(["permission", "identity", "provider-rule", "missing-action"])
          .nullable(),
        reason: claim,
        nextStep: text.nullable(),
      }),
    ),
    prerequisites: z.array(claim),
  });

  const step = z.strictObject({
    id: slug,
    phase: z.enum(["setup", "approval", "validation"]),
    title: text,
    /** Who is responsible for the step. */
    owner: party,
    /** Who carries it out. */
    performer: z.enum(["agent", "you", "admin", "provider"]),
    /** What an agent can prepare before a person takes over. */
    agentPrepares: text.nullable(),
    location: z.strictObject({ label: text, url: httpsUrl.nullable() }),
    action: text,
    expectedResult: text,
    check: text.nullable(),
    ifItFails: text,
    /** Filled in for approval steps only. */
    approval: z
      .strictObject({
        kind: z.enum([
          "registration",
          "installation",
          "workspace-consent",
          "distribution",
          "provider-review",
        ]),
        reviewer: text,
        materials: z.array(text),
        meanwhile: text.nullable(),
      })
      .nullable(),
    appliesTo,
    evidence,
  });

  return z.strictObject({
    app: z.strictObject({
      id: slug.refine((id) => !RESERVED_IDS.includes(id), "Reserved path"),
      name: text,
      aliases: z.array(text),
      /** The first entry is the official domain. */
      domains: z.array(domain).min(1),
      developerLinks: z.array(z.strictObject({ label: text, url: httpsUrl })),
      oauth: claim,
      alternatives: z.array(claim),
    }),
    composio: z.strictObject({
      toolkit: z.strictObject({
        status: z.enum(["available", "missing", "uncertain"]),
        slug: text.nullable(),
        evidence,
      }),
      managedOAuth: z.strictObject({
        status: z.enum(["available", "unavailable", "uncertain"]),
        evidence,
      }),
      constraints: z.array(claim),
    }),
    capabilities: z.array(capability).min(1).max(3),
    /**
     * Capabilities that one connection on this route cannot serve together. All
     * of them are equally required, so the order carries no meaning.
     */
    conflicts: z.array(
      z.strictObject({
        route: z.enum(ROUTES),
        capabilities: z
          .array(slug)
          .min(2)
          .refine(
            (ids) => new Set(ids).size === ids.length,
            "A capability is listed twice",
          ),
        reason: claim,
        /** Ways out, such as separate connections or a smaller selection. */
        resolutions: z.array(text).min(1),
      }),
    ),
    scenarios: z.array(scenarioDraft),
    prerequisites: z.array(
      z.strictObject({ neededFrom: party, requirement: claim, appliesTo }),
    ),
    steps: z.array(step).min(1),
    blockers: z.array(blocker.extend({ id: slug, appliesTo })),
    sources: z.array(
      z.strictObject({
        id: slug,
        title: text,
        url: httpsUrl,
        publisher: z.enum(["provider", "composio", "other"]),
        accessed: z.iso.date(),
      }),
    ),
    /** Recorded hands-on attempts. Generated guides have none. */
    attempts: z.array(
      z.strictObject({
        id: slug,
        date: z.iso.date(),
        summary: text,
        agentDid: z.array(text),
        humanDid: z.array(text),
        outcome: text,
        providerReviewAttempted: z.boolean(),
      }),
    ),
    corrections: z.array(
      z.strictObject({ before: text, after: text, refs: z.array(slug).min(1) }),
    ),
    notVerified: z.array(text),
    metadata: z.strictObject({
      origin: z.enum(["curated", "generated"]),
      verification: z.enum(["verified", "unverified"]),
      /** A failed generation is never stored as a guide. */
      quality: z.enum(["complete", "partial"]),
      warnings: z.array(text),
      lastResearched: z.iso.date(),
      lastVerified: z.iso.date().nullable(),
    }),
  });
}

/** What the research agent returns. */
export const draftShape = createDraftShape(evidence);

const guideBase = createDraftShape(curatedEvidence);
const scenarioBase = guideBase.shape.scenarios.element;

/** A few words for the dashboard. The full text stays one click away. */
const shortLabel = { label: text.max(70).optional() };

/**
 * What the provider says is usual, or when a time is much longer. It is never a
 * promise or an upper limit.
 */
const curatedTime = estimate.extend({ typical: text.max(60).optional() });

const curatedFacts = scenarioBase.shape.facts.extend({
  /**
   * The most demanding approval, where it depends on a decision that the guide
   * explains. `approval` is then the least demanding one.
   */
  approvalAtMost: z.enum(APPROVAL_LEVELS).optional(),
  activeWorkMinutes: curatedTime,
  internalWaitDays: curatedTime,
  externalWaitDays: curatedTime,
  primaryBlocker: scenarioBase.shape.facts.shape.primaryBlocker
    .unwrap()
    .extend(shortLabel)
    .nullable(),
});

/** Pictures for capabilities. The label carries the meaning. */
export const CAPABILITY_ICONS = [
  "list",
  "building",
  "message",
  "send",
  "document",
  "mail",
  "contacts",
  "product",
  "edit",
  "order",
] as const;

/**
 * Every guide in the application. A generated guide also fits this shape. The
 * optional fields only help people browse, so the frozen output format of the
 * research agent does not have them.
 */
const curatedDraftShape = guideBase.extend({
  // Application metadata only. This never enters the model's output contract.
  metadata: guideBase.shape.metadata.extend({ reviewRules: z.literal(1).optional() }),
  app: guideBase.shape.app.extend({
    category: text.optional(),
    /** One sentence on what the integration makes possible. */
    description: text.optional(),
    /** Who runs the app and reviews others, if the name differs. */
    provider: text.max(40).optional(),
    logo: z
      .string()
      .regex(/^\/logos\/[a-z0-9-]+\.svg$/)
      .optional(),
  }),
  composio: guideBase.shape.composio.extend({
    /** What only an own app offers. Completes "Use your own app for ...". */
    ownAppReasons: z.array(text.max(60)).max(4).optional(),
    /**
     * What Composio's app asks for unless the auth config says otherwise. It is
     * a request, so it proves neither approval nor access.
     */
    defaultScopes: z
      .strictObject({ ids: z.array(text).min(1), evidence: curatedEvidence })
      .optional(),
    constraints: z.array(
      z.strictObject({
        text,
        evidence: curatedEvidence,
        /** Left out when it matters on every route. */
        routes: z.array(z.enum(ROUTES)).min(1).optional(),
      }),
    ),
  }),
  capabilities: z
    .array(
      guideBase.shape.capabilities.element.extend({
        description: text.optional(),
        icon: z.enum(CAPABILITY_ICONS).optional(),
      }),
    )
    .min(1)
    .max(3),
  /**
   * What to know before starting, with the greatest effect first. The dashboard
   * shows the first two that apply to the selection.
   */
  limits: z
    .array(
      z.strictObject({
        label: text.max(90),
        detail: z.strictObject({ text, evidence: curatedEvidence }),
        appliesTo,
      }),
    )
    .optional(),
  scenarios: z.array(
    scenarioBase.extend({
      facts: curatedFacts,
      exceptions: z.array(
        scenarioBase.shape.exceptions.element.extend({
          facts: curatedFacts.partial(),
        }),
      ),
    }),
  ),
  prerequisites: z.array(
    guideBase.shape.prerequisites.element.extend(shortLabel),
  ),
  steps: z
    .array(
      guideBase.shape.steps.element.extend({
        /** Completes "Only if ...", for a step that some people can skip. */
        onlyIf: text.optional(),
      }),
    )
    .min(1),
  sources: z.array(
    guideBase.shape.sources.element.extend({
      /**
       * How a generated guide got to know the page: the agent opened it, it
       * was only listed in search results, or the application read it itself.
       */
      via: z.enum(["read", "search", "application"]).optional(),
    }),
  ),
});

const guideShape = curatedDraftShape.extend({
  scenarios: z.array(
    curatedDraftShape.shape.scenarios.element.extend({
      /** Computed by the application with every capability selected. */
      result: assessmentResult,
    }),
  ),
});

export type Guide = z.infer<typeof guideShape>;
export type GuideDraft = z.infer<typeof curatedDraftShape>;
export type Evidence = z.infer<typeof curatedEvidence>;
export type Capability = Guide["capabilities"][number];
export type ScenarioDraft = GuideDraft["scenarios"][number];
export type Facts = ScenarioDraft["facts"];
export type Estimate = Facts["activeWorkMinutes"];
export type Blocker = NonNullable<Facts["primaryBlocker"]>;
export type Step = Guide["steps"][number];
export type AssessmentResult = z.infer<typeof assessmentResult>;
export type AppliesTo = Guide["steps"][number]["appliesTo"];

type Problem = { path: (string | number)[]; message: string };

/** Checks the rules that a field-by-field schema cannot express. */
function findProblems(guide: GuideDraft): Problem[] {
  const problems: Problem[] = [];
  const report = (path: (string | number)[], message: string) =>
    problems.push({ path, message });

  const sourceIds = new Set(guide.sources.map((source) => source.id));
  const attemptIds = new Set(guide.attempts.map((attempt) => attempt.id));
  const capabilityIds = new Set(guide.capabilities.map((item) => item.id));

  const uniqueIds: [string, string[]][] = [
    ["capabilities", guide.capabilities.map((item) => item.id)],
    ["steps", guide.steps.map((item) => item.id)],
    ["blockers", guide.blockers.map((item) => item.id)],
    // Claims cite both, so an ID must not appear in either list twice.
    ["sources", [...guide.sources, ...guide.attempts].map((item) => item.id)],
  ];
  for (const [path, ids] of uniqueIds) {
    if (new Set(ids).size !== ids.length) report([path], "Duplicate ID");
  }

  // Visit every nested object once to check references wherever they appear.
  const visit = (value: unknown, path: (string | number)[]) => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, [...path, index]));
      return;
    }
    if (value === null || typeof value !== "object") return;
    const node = value as Record<string, unknown>;

    if (Array.isArray(node.refs)) {
      const refs = node.refs as string[];
      if (refs.some((ref) => !sourceIds.has(ref) && !attemptIds.has(ref))) {
        report([...path, "refs"], "Unknown source or attempt");
      }
      const citesAttempt = refs.some((ref) => attemptIds.has(ref));
      const citesSource = refs.some((ref) => sourceIds.has(ref));
      if (
        (node.label === "tested" || node.label === "observed") &&
        !citesAttempt
      ) {
        report(path, "Only a recorded attempt can support this label");
      }
      if (node.label === "documented" && !citesSource) {
        report(path, "A documented claim needs a source");
      }
      if (node.label === "inferred" && guide.metadata.origin === "generated") {
        report(path, "Only a curated guide may draw its own conclusions");
      }
    }

    // On a guide's own capability list the entries are objects, not IDs.
    if (path.length > 0 && Array.isArray(node.capabilities)) {
      const ids = node.capabilities as string[];
      if (ids.some((id) => !capabilityIds.has(id))) {
        report([...path, "capabilities"], "Unknown capability");
      }
    }

    if ("timeImpact" in node) {
      const { category, timeImpact } = node as {
        category: (typeof BLOCKER_CATEGORIES)[number];
        timeImpact: Estimate;
      };
      const isApproval =
        category === "external-approval" || category === "internal-approval";
      if (isApproval && timeImpact.label === "estimated") {
        report(
          [...path, "timeImpact"],
          "The time of an approval must be documented, observed or unknown",
        );
      }
    }

    // Only estimates carry both a basis and a range.
    if ("basis" in node && "min" in node) {
      const { min, max, label } = node as unknown as Estimate;
      if (max !== null && max < min) report(path, "The range is reversed");
      if (label === "unknown" && (min !== 0 || max !== null)) {
        report(path, "An unknown time must be min 0 and max null");
      }
    }

    for (const [key, child] of Object.entries(node)) visit(child, [...path, key]);
  };
  visit(guide, []);

  if (["inferred", "uncertain"].includes(guide.app.oauth.evidence.label)) {
    report(["app", "oauth"], "OAuth support must be confirmed");
  }

  // Managed scenarios exist only when managed OAuth might be available.
  const managed = guide.composio.managedOAuth.status;
  const expectedRoutes = ROUTES.filter(
    (route) => route === "own-app" || managed !== "unavailable",
  );
  const expected = expectedRoutes.flatMap((route) =>
    AUDIENCES.map((audience) => `${route}/${audience}`),
  );
  const actual = guide.scenarios.map((item) => `${item.route}/${item.audience}`);
  if ([...expected].sort().join() !== [...actual].sort().join()) {
    report(["scenarios"], `Expected exactly: ${expected.join(", ")}`);
  }
  guide.scenarios.forEach((item, index) => {
    const isEligible = item.eligibility.status === "eligible";
    if (item.route === "managed" && managed === "uncertain" && isEligible) {
      report(["scenarios", index], "Managed OAuth is uncertain for this app");
    }
    if (!isEligible && item.eligibility.nextStep === null) {
      report(["scenarios", index, "eligibility"], "A next step is required");
    }
  });

  guide.capabilities.forEach((item, index) => {
    const path = ["capabilities", index, "coverage"];
    const routes = item.coverage.map((entry) => entry.route);
    if ([...routes].sort().join() !== [...expectedRoutes].sort().join()) {
      report(path, `Expected one entry each for: ${expectedRoutes.join(", ")}`);
    }
    const { action } = item;
    const isActionKnown =
      action.kind === "native" ||
      (action.kind === "proxy" && action.endpoint !== null);
    item.coverage.forEach((entry, entryIndex) => {
      const entryPath = [...path, entryIndex];
      if (entry.status === "covered" && !isActionKnown) {
        report(entryPath, "Covered needs a Composio tool or a proxy endpoint");
      }
      if (entry.status !== "covered" && entry.nextStep === null) {
        report(entryPath, "A next step is required");
      }
      if (entry.status === "not-covered" && entry.cause === null) {
        report(entryPath, "A cause is required");
      }
      if (entry.status === "not-covered" && entry.cause === "missing-action") {
        report(
          entryPath,
          "A missing Composio action alone never rules a capability out. Use uncertain and describe the proxy route",
        );
      }
    });
  });

  guide.steps.forEach((item, index) => {
    if ((item.phase === "approval") !== (item.approval !== null)) {
      report(["steps", index], "Approval details belong to approval steps only");
    }
  });

  const { origin, verification, quality, warnings, lastVerified } =
    guide.metadata;
  if (origin === "generated" && guide.attempts.length > 0) {
    report(["attempts"], "A generated guide is researched, not attempted");
  }
  if ((verification === "verified") !== (lastVerified !== null)) {
    report(["metadata"], "Only a verified guide has a verification date");
  }
  if (quality === "partial" && warnings.length === 0) {
    report(["metadata", "warnings"], "A partial guide needs a visible warning");
  }

  return problems;
}

function addProblems(guide: GuideDraft, context: z.RefinementCtx) {
  for (const { path, message } of findProblems(guide)) {
    context.addIssue({ code: "custom", path, message });
  }
}

export const guideDraftSchema = curatedDraftShape.superRefine(addProblems);
export const guideSchema = guideShape.superRefine(addProblems);
