import { type Assessment, categorize } from "./assessment";
import type { Recommendation, RouteCoverage } from "./route";
import type {
  Blocker,
  Estimate,
  Evidence,
  Guide,
  Route,
  Step,
} from "./schema";
import { isApplicable, personalize, type Selection } from "./selection";
import {
  capitalize,
  countCovered,
  describeDrivers,
  findAdminApproval,
  findReasonEvidence,
  formatWait,
  getProvider,
  joinWords,
  lowerFirst,
} from "./wording";

// The short answers on the dashboard. The full sentences are in wording.ts.
// Nothing here computes a result: it only shortens what the assessment says.

export const ROUTE_LABELS: Record<Route, string> = {
  managed: "Composio Managed OAuth",
  "own-app": "Your own OAuth app",
};

export const ROUTE_ACTIONS: Record<Route, string> = {
  managed: "Start setup",
  "own-app": "Register my app",
};

/** Easy, moderate and high, as 1, 2 and 3. */
type Level = 1 | 2 | 3;
const LEVELS = { easy: 1, moderate: 2, high: 3 } as const;

/** Whether an approval stands between the developer and going live. */
export type Approval = {
  kind: "internal" | "external";
  /** Who decides, such as "Workspace owner". */
  who: string;
  state: "none" | "conditional" | "required" | "unconfirmed";
  /** Completes "If ...". Only for a conditional approval. */
  condition: string | null;
  wait: Estimate & { typical?: string };
};

/** "each customer's workspace owner" becomes "Customer's workspace owner". */
function shortenParty(name: string): string {
  return capitalize(name.replace(/^(?:your|each|an?|the) /i, ""));
}

/** The two approvals, always kept apart. */
export function getApprovals(
  guide: Guide,
  assessment: Assessment,
): { internal: Approval; external: Approval } {
  const { route, audience, coverage, facts } = assessment;
  const admin = findAdminApproval(guide, assessment);
  const review = personalize(guide, route, {
    audience,
    capabilities: coverage.items.map((item) => item.capabilityId),
  })
    .stages.flatMap((stage) => stage.steps)
    .find(({ step }) => step.approval?.kind === "provider-review")?.step;

  const build = (
    kind: Approval["kind"],
    who: string,
    wait: Approval["wait"],
    step: Step | undefined,
  ): Approval => {
    const condition = step?.onlyIf ?? null;
    if (wait.max === 0) {
      return { kind, who, wait, state: "none", condition: null };
    }
    // Without a confirmed approval or a step for it, nobody knows if it exists.
    // An admin's approval says nothing about a review by the provider.
    const isOpen =
      kind === "external" &&
      facts.approval === "simple-admin-approval" &&
      wait.min === 0 &&
      wait.max === null;
    const state = condition
      ? "conditional"
      : !step && (facts.approval === "unknown" || isOpen)
        ? "unconfirmed"
        : "required";
    return { kind, who, wait, state, condition };
  };
  return {
    internal: build(
      "internal",
      shortenParty(admin?.approval?.reviewer ?? "administrator"),
      facts.internalWaitDays,
      admin,
    ),
    external: build(
      "external",
      getProvider(guide),
      facts.externalWaitDays,
      review,
    ),
  };
}

export function shortenWork({ min, max }: Estimate): string {
  if (max === null) {
    if (min === 0) return "Unknown";
    return min % 60 === 0 ? `${min / 60}+ hours` : `${min}+ min`;
  }
  return min % 60 === 0 && max % 60 === 0 && max > 60
    ? `${min / 60}–${max / 60} hours`
    : `${min}–${max} min`;
}

export type Metrics = {
  difficulty: { value: string; note: string; low: Level; high: Level } | null;
  /** Hands-on time only. Waiting is never part of it. */
  effort: { value: string; note: string };
  approval: { value: string; state: Approval["state"] };
  /** From start to first real use. An open wait is never hidden behind it. */
  ready: { value: string; notes: string[]; isOpen: boolean };
};

/** The four answers that every developer looks for first. */
export function getMetrics(guide: Guide, assessment: Assessment): Metrics {
  const { coverage, facts, rating, scores } = assessment;
  const { internal, external } = getApprovals(guide, assessment);
  const waits = [internal, external].filter((item) => item.state !== "none");
  const strongest =
    (["required", "conditional", "unconfirmed"] as const).find((state) =>
      waits.some((item) => item.state === state),
    ) ?? "none";
  const isRequired = strongest === "required";

  const values = Object.values(scores);
  const low = categorize(values.map((score) => score.low));
  const high = categorize(values.map((score) => score.high));
  const isUnassessed = rating === "unassessed";
  const work = facts.activeWorkMinutes;
  const effort = shortenWork(work);
  const covered = countCovered(coverage);

  return {
    difficulty:
      rating === "not-rated"
        ? null
        : {
            low: LEVELS[low],
            high: LEVELS[high],
            value: isUnassessed
              ? `${capitalize(low)} setup`
              : capitalize(rating.replaceAll("-", " ")),
            note: coverage.status === "uncertain"
              ? "If this route turns out to work"
              : isUnassessed
              ? waits.length > 0
                ? "An approval can add time"
                : "Some facts are unknown"
              : (describeDrivers(assessment) ?? "No registration, no wait"),
          },
    effort: {
      value: effort,
      note:
        coverage.status === "partial"
          ? `For ${covered} of ${coverage.items.length} actions only`
          : (work.typical ??
            `${work.label === "observed" ? "Measured" : "Estimated"} hands-on work`),
    },
    approval: {
      value: {
        required: "Required",
        conditional: "Conditional",
        unconfirmed: "Not confirmed",
        none: "None",
      }[strongest],
      state: strongest,
    },
    ready: describeReady(assessment, effort, waits, isRequired),
  };
}

function describeReady(
  { coverage }: Assessment,
  effort: string,
  waits: Approval[],
  isRequired: boolean,
): Metrics["ready"] {
  if (coverage.status === "partial" || coverage.status === "none") {
    return {
      isOpen: true,
      value: "Not on this route",
      notes: ["It can't do everything you chose"],
    };
  }
  if (coverage.status === "uncertain") {
    return {
      isOpen: true,
      value: "Not confirmed",
      notes: ["Check the open point first"],
    };
  }
  if (waits.length === 0) {
    return { isOpen: false, value: effort, notes: ["No waiting for others"] };
  }
  const external = waits.find((item) => item.kind === "external");
  const typical = external?.wait.typical;
  return {
    isOpen: true,
    // A review that only some people need does not outrank a sure approval.
    value:
      external && (external.state === "required" || !isRequired)
        ? "Depends on review"
        : "Depends on approval",
    notes: [
      isRequired ? `${effort} of work, plus waiting` : `${effort} without approval`,
      typical
        ? `${external.who}: ${lowerFirst(typical)}. Not guaranteed`
        : describeWaits(waits),
    ],
  };
}

function describeWaits(waits: Approval[]): string {
  if (waits.every(({ wait }) => wait.label === "unknown")) {
    return "Approval timeline unavailable";
  }
  if (waits.some(({ wait }) => wait.max === null)) {
    return "No guaranteed maximum";
  }
  return waits.map(({ wait }) => formatWait(wait)).join(" and ");
}

/** A few words for a blocker, or the whole summary if the guide has none. */
export function nameBlocker(blocker: Blocker): string {
  return blocker.label ?? blocker.summary;
}

export type Limit = { label: string; detail: string; evidence: Evidence };

/**
 * What a developer should know before starting, with the greatest effect first.
 * A generated guide has no list of its own, so its capabilities supply one.
 */
export function getLimits(
  guide: Guide,
  route: Route,
  selection: Selection,
): Limit[] {
  if (guide.limits) {
    return guide.limits
      .filter(({ appliesTo }) => isApplicable(appliesTo, route, selection))
      .map(({ label, detail }) => ({
        label,
        detail: detail.text,
        evidence: detail.evidence,
      }));
  }
  return guide.capabilities
    .filter(({ id }) => selection.capabilities.includes(id))
    .flatMap(({ prerequisites }) => prerequisites)
    .map(({ text, evidence }) => {
      const [label, ...rest] = splitSentences(text);
      return { label, detail: rest.join(" "), evidence };
    });
}

export type Requirement = {
  state: "need" | "maybe" | "clear";
  label: string;
  note?: string;
  scopes?: string[];
};

/**
 * What has to be in place on one route, in a few words each. The dashboard
 * names the primary blocker on its own, so an approval is not repeated here.
 */
export function getRequirements(
  guide: Guide,
  assessment: Assessment,
): Requirement[] {
  const { route, audience, coverage, facts } = assessment;
  const provider = getProvider(guide);
  const capabilities = coverage.items.map((item) => item.capabilityId);
  const { prerequisites } = personalize(guide, route, {
    audience,
    capabilities,
  });
  const { internal, external } = getApprovals(guide, assessment);
  // The Approval tile already says so when nobody has to agree.
  const isFree = internal.state === "none" && external.state === "none";
  const scopes = [...new Set(coverage.scopes.map((scope) => scope.id))];

  const approval = (item: Approval, label: string, none: string) =>
    item.state === "none"
      ? { state: "clear" as const, label: none }
      : {
          state: "maybe" as const,
          label,
          note: item.condition
            ? `If ${item.condition}`
            : item.state === "required"
              ? "Required"
              : "Not confirmed",
        };

  const blocked = facts.primaryBlocker?.category;
  return [
    ...(isFree || blocked === "internal-approval"
      ? []
      : [approval(internal, `${internal.who} approval`, "No admin approval")]),
    ...(isFree || blocked === "external-approval"
      ? []
      : [
          approval(
            external,
            `${external.who} review`,
            `No ${external.who} review`,
          ),
        ]),
    ...guide.capabilities
      .filter(
        ({ id, action }) =>
          capabilities.includes(id) && action.kind !== "native",
      )
      .map(({ label }) => ({
        state: "maybe" as const,
        label: `Composio's authenticated proxy: ${label}`,
        note:
          guide.composio.toolkit.status === "missing"
            ? "Not confirmed, no toolkit listed"
            : "Extra work, no ready-made tool",
      })),
    ...(route === "own-app"
      ? [{ state: "need" as const, label: `Your own ${provider} app` }]
      : [{ state: "clear" as const, label: `No ${provider} app to register` }]),
    ...prerequisites
      .filter((item) => item.neededFrom === "you")
      .map((item) => ({
        state: "need" as const,
        label: item.label ?? item.requirement.text,
      })),
    ...(scopes.length > 0
      ? [
          {
            state: "need" as const,
            label: scopes.length === 1 ? "1 permission" : `${scopes.length} permissions`,
            scopes,
          },
        ]
      : []),
  ];
}

export type Task = { stepId: string; text: string };

/** Who does what on one route, taken from the steps themselves. */
export function getResponsibilities(
  guide: Guide,
  route: Route,
  selection: Selection,
): { agentDoes: Task[]; agentPrepares: Task[]; youDo: Task[] } {
  const steps = personalize(guide, route, selection).stages.flatMap((stage) =>
    stage.steps.map(({ step }) => step),
  );
  const tasks = (performer: Step["performer"]) =>
    steps
      .filter((step) => step.performer === performer)
      .map((step) => ({ stepId: step.id, text: step.title }));
  return {
    agentDoes: tasks("agent"),
    youDo: tasks("you"),
    agentPrepares: steps.flatMap((step) =>
      step.performer !== "agent" && step.agentPrepares
        ? [{ stepId: step.id, text: getFirstClause(step.agentPrepares) }]
        : [],
    ),
  };
}

/** The part before the first colon or full stop. */
function getFirstClause(text: string): string {
  return text.split(/[:.](?:\s|$)/)[0];
}

export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?]\)?)\s+(?=[A-Z“(])/);
}

/**
 * How much of a route we tried ourselves. A test of some capabilities, or one
 * that stopped before the provider's review, is not a test of the whole route.
 */
export function describeTesting(
  guide: Guide,
  { route, items }: RouteCoverage,
  selection: Selection,
): { isComplete: boolean; text: string } {
  const tested = items.filter(
    (item) => findReasonEvidence(guide, item)?.label === "tested",
  ).length;
  if (tested === 0) {
    // A tested check at the end means that a real account was connected.
    const phases = personalize(guide, route, selection)
      .stages.filter(({ steps }) =>
        steps.some(({ step }) => step.evidence.label === "tested"),
      )
      .map(({ phase }) => phase);
    return {
      isComplete: false,
      text: phases.includes("validation")
        ? "Connection tested, your actions not yet"
        : phases.length > 0
          ? "Setup tested in part"
          : "Not tested yet",
    };
  }
  if (tested < items.length) {
    return {
      isComplete: false,
      text: `${tested} of ${items.length} actions tested`,
    };
  }
  const needsReview = guide.scenarios.some(
    (item) =>
      item.route === route &&
      item.audience === selection.audience &&
      item.facts.externalWaitDays.max !== 0,
  );
  const triedReview = guide.attempts.some(
    (attempt) => attempt.providerReviewAttempted,
  );
  return needsReview && !triedReview
    ? { isComplete: false, text: "Tested, except the review" }
    : { isComplete: true, text: "Tested by us" };
}

/** The selected actions that a route does not cover, by name. */
export function listGaps(
  guide: Guide,
  { items }: RouteCoverage,
  status?: RouteCoverage["items"][number]["status"],
): string {
  const gaps = guide.capabilities
    .filter(({ id }) =>
      items.some(
        (item) =>
          item.capabilityId === id &&
          (status ? item.status === status : item.status !== "covered"),
      ),
    )
    .map((capability) => lowerFirst(capability.label));
  return joinWords(gaps);
}

export function listReasons(reasons: string[]): string {
  return [reasons.slice(0, -1).join(", "), reasons.at(-1)]
    .filter(Boolean)
    .join(" or ");
}

/**
 * What to tell somebody whose route does not do everything they chose. Null
 * when it does. The way out is the other route only if that one does more.
 */
export type RouteWarning = {
  kind: "incomplete" | "conflict" | "unconfirmed";
  title: string;
  text: string;
  /** The route that is confirmed for everything, if there is one. */
  switchTo: Route | null;
};

export function getRouteWarning(
  guide: Guide,
  { managed, ownApp }: Pick<Recommendation, "managed" | "ownApp">,
  route: Route,
): RouteWarning | null {
  const [coverage, other] =
    route === "managed" ? [managed, ownApp] : [ownApp, managed];
  if (coverage.status === "full") return null;
  const switchTo = other.status === "full" ? other.route : null;

  const missing = coverage.items.filter(
    (item) => item.status === "not-covered",
  );
  if (missing.length > 0) {
    return {
      kind: "incomplete",
      title: "This route can't complete your integration",
      text:
        switchTo === "own-app"
          ? `To ${listGaps(guide, coverage, "not-covered")}, you need your own ${getProvider(guide)} app.`
          : missing[0].reason,
      switchTo,
    };
  }
  if (coverage.conflicts.length > 0) {
    return {
      kind: "conflict",
      title: "One connection can't do all of this together",
      text: coverage.conflicts[0].reason,
      switchTo,
    };
  }
  const open = coverage.items.find((item) => item.status === "uncertain");
  return {
    kind: "unconfirmed",
    title: `Not confirmed: ${listGaps(guide, coverage)}`,
    text: open?.nextStep ?? open?.reason ?? "",
    switchTo,
  };
}

/**
 * What stands in the way first: a selected action that the route does not
 * cover for certain. An approval matters only after that is settled.
 */
export function getCapabilityGap(
  guide: Guide,
  coverage: RouteCoverage,
): { label: string; reason: string; nextStep: string | null } | null {
  if (coverage.status === "full") return null;
  const status = (["not-covered", "conflict", "uncertain"] as const).find(
    (wanted) => coverage.items.some((item) => item.status === wanted),
  );
  const item = coverage.items.find((entry) => entry.status === status);
  if (!status || !item) return null;
  const gaps = listGaps(guide, coverage, status);
  return {
    label: {
      "not-covered": `This route can't ${gaps}`,
      conflict: "One connection can't do all of this together",
      uncertain: `Not confirmed: ${gaps}`,
    }[status],
    reason:
      status === "conflict" ? coverage.conflicts[0].reason : item.reason,
    nextStep:
      status === "conflict"
        ? coverage.conflicts[0].resolutions[0]
        : item.nextStep,
  };
}

/** In a few words, how much of the selection a route can do. */
export function describeReach(guide: Guide, coverage: RouteCoverage): string {
  switch (coverage.status) {
    case "full":
      return "Covers all selected capabilities";
    case "none":
      return "Can't do what you chose";
    case "uncertain":
      return `Not confirmed: ${listGaps(guide, coverage)}`;
    case "partial":
      return coverage.items.some((item) => item.status === "not-covered")
        ? `Can't ${listGaps(guide, coverage, "not-covered")}`
        : "Can't do everything at once";
  }
}

/** Why a route is, or is not, the one to take for this selection. */
export function describeRoute(
  guide: Guide,
  recommendation: Recommendation,
  route: Route,
): string {
  const { recommended, managed, ownApp } = recommendation;
  if (route === recommended) return getAdvice(guide, recommendation).text;
  const coverage = route === "managed" ? managed : ownApp;
  if (coverage.status !== "full") return `${describeReach(guide, coverage)}.`;
  const reasons = guide.composio.ownAppReasons;
  return route === "own-app" && reasons
    ? `Worth it for ${listReasons(reasons)}.`
    : "More work for the same result.";
}

/** The headline of the dashboard, and the action that goes with it. */
export function getAdvice(
  guide: Guide,
  { needOwnApp, recommended, managed, ownApp }: Recommendation,
): { title: string; text: string; isConfirmed: boolean } {
  const provider = getProvider(guide);
  const total = managed.items.length;
  if (needOwnApp === "no") {
    return {
      isConfirmed: true,
      title: `Use ${ROUTE_LABELS.managed}`,
      text: `You don't need to register your own ${provider} app.`,
    };
  }
  if (needOwnApp === "yes") {
    return {
      isConfirmed: true,
      title: `Register your own ${provider} app`,
      text:
        guide.composio.managedOAuth.status === "unavailable"
          ? `Composio has no managed app for ${guide.app.name}.`
          : `Needed to ${listGaps(guide, managed)}. ${ROUTE_LABELS.managed} can't.`,
    };
  }
  // Managed OAuth might work too, but only the own app is confirmed.
  if (recommended === "own-app" && ownApp.status === "full") {
    return {
      isConfirmed: true,
      title: `Register your own ${provider} app`,
      text: `Confirmed for all selected capabilities. ${ROUTE_LABELS.managed} may work too, but that is not confirmed.`,
    };
  }
  if (recommended === null) {
    return {
      isConfirmed: false,
      title: "No route is confirmed yet",
      text: "Check the open points below first.",
    };
  }
  const best = recommended === "managed" ? managed : ownApp;
  return {
    isConfirmed: false,
    title: `${ROUTE_LABELS[recommended]} looks best, but check first`,
    text: `${countCovered(best)} of ${total} confirmed.`,
  };
}
