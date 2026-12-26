import type { Assessment } from "./assessment";
import { categorize } from "./assessment";
import type {
  CapabilityCoverage,
  RouteCoverage,
} from "./route";
import type {
  Audience,
  Blocker,
  Estimate,
  Evidence,
  Facts,
  Guide,
  Route,
  Step,
} from "./schema";
import { isApplicable, type SelectionProblem } from "./selection";

// Puts results into words. It never changes a result or invents a time.

export const ROUTE_NAMES: Record<Route, string> = {
  managed: "Composio's managed app",
  "own-app": "Your own app",
};

/** A route's name in the middle of a sentence. */
export function nameRoute(route: Route): string {
  return ROUTE_NAMES[route].replace("Your", "your");
}

export const AUDIENCE_NAMES: Record<Audience, string> = {
  personal: "Only me",
  internal: "My team",
  external: "My customers",
};

export const STAGE_NAMES: Record<Step["phase"], string> = {
  setup: "Set it up",
  approval: "Approve and connect",
  validation: "Check that it works",
};

/** Names a stage. Nothing is called an approval if nobody else has to agree. */
export function nameStage(steps: Step[]): string {
  const [{ phase }] = steps;
  const needsOthers = steps.some(
    ({ performer, approval }) =>
      performer === "admin" ||
      performer === "provider" ||
      approval?.kind === "provider-review",
  );
  return phase === "approval" && !needsOthers
    ? "Connect your account"
    : STAGE_NAMES[phase];
}

/** For a label inside a sentence. Names such as "GitHub Actions" stay intact. */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** What a time is based on. Kept apart from the labels for claims. */
export const TIME_LABELS: Record<Estimate["label"], string> = {
  observed: "Measured by us",
  documented: "Documented",
  estimated: "Our estimate",
  unknown: "Not known",
};

type ApprovalKind = NonNullable<Step["approval"]>["kind"];

export const APPROVAL_NAMES: Record<ApprovalKind, string> = {
  registration: "Registration",
  installation: "Permission to install",
  "workspace-consent": "Consent",
  distribution: "Distribution",
  "provider-review": "Review by the provider",
};

export const SCOPE_NAMES: Record<
  Guide["capabilities"][number]["scopes"][number]["identity"],
  string
> = {
  user: "User scope: your agent acts as the person who connects",
  bot: "Bot scope: your agent acts as the app's bot",
  app: "App permission: it belongs to the app itself",
};

const LINK_PROBLEMS: Record<SelectionProblem, string> = {
  "unknown-capability":
    "The link asks for something that this guide does not cover.",
  "unknown-audience": "The link does not say clearly who will connect.",
};

export function describeLinkProblem(problem: SelectionProblem): string {
  return LINK_PROBLEMS[problem];
}

export function capitalize(text: string): string {
  return text[0].toUpperCase() + text.slice(1);
}

/** Writes a date such as 2026-12-24 as "24 December 2026". */
export function formatDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(date));
}

export function joinWords(words: string[]): string {
  const unique = [...new Set(words)];
  return unique.length > 1
    ? `${unique.slice(0, -1).join(", ")} and ${unique.at(-1)}`
    : (unique[0] ?? "");
}

/** The step in which an administrator approves the app, if there is one. */
export function findAdminApproval(
  guide: Guide,
  { route, audience, coverage }: Assessment,
): Step | undefined {
  const capabilities = coverage.items.map((item) => item.capabilityId);
  return guide.steps.find(
    (item) =>
      item.performer === "admin" &&
      item.approval !== null &&
      isApplicable(item.appliesTo, route, { audience, capabilities }),
  );
}

/** Names who decides about an approval, such as "your workspace owner". */
export function getApprover(guide: Guide, assessment: Assessment): string {
  const step = findAdminApproval(guide, assessment);
  return step?.approval?.reviewer ?? "whoever approves the app";
}

/** Who carries out a step. */
export function describePerformer(guide: Guide, step: Step): string {
  switch (step.performer) {
    case "agent":
      return "Your agent, or you";
    case "you":
      return "You";
    case "admin":
      return capitalize(step.approval?.reviewer ?? "an administrator");
    case "provider":
      return getProvider(guide);
  }
}

/** Who can resolve a blocker. */
export function describeResolver(
  guide: Guide,
  assessment: Assessment,
  blocker: Blocker,
): string {
  switch (blocker.resolvedBy) {
    case "you":
      return "You";
    case "admin":
      return capitalize(getApprover(guide, assessment));
    case "provider":
      return getProvider(guide);
  }
}

/** Explains why or when a blocker applies. Null when the blocker says it all. */
export function explainBlocker(
  guide: Guide,
  { extraDemands, facts }: Assessment,
  { category }: Blocker,
): { term: string; text: string } | null {
  const demand = extraDemands.find(
    (item) => item.facts.primaryBlocker === facts.primaryBlocker,
  );
  if (demand) {
    const labels = guide.capabilities
      .filter((capability) => demand.capabilities.includes(capability.id))
      .map((capability) => `“${capability.label}”`);
    return {
      term: "Why it applies to you",
      text: `You selected ${joinWords(labels)}. ${demand.reason.text}`,
    };
  }
  const term = "When it applies";
  switch (category) {
    case "internal-approval":
      return { term, text: facts.internalWaitDays.basis };
    case "external-approval":
      return { term, text: facts.externalWaitDays.basis };
    default:
      return null;
  }
}

/** Everyone whose decision takes an open amount of time. */
function getOpenWaits(guide: Guide, assessment: Assessment): string[] {
  const { externalWaitDays, internalWaitDays } = assessment.facts;
  return [
    ...(externalWaitDays.max === null ? [`${getProvider(guide)}'s review`] : []),
    ...(internalWaitDays.max === null ? [getApprover(guide, assessment)] : []),
  ];
}

/**
 * Says how difficult a route is. The detail names what an open answer depends
 * on. It is null when nothing is open.
 */
export function getDifficulty(
  guide: Guide,
  assessment: Assessment,
): { headline: string; detail: string | null } {
  const { facts, rating, scores } = assessment;
  if (rating === "not-rated") {
    return {
      headline: "Not rated",
      detail: "This route does not cover everything you selected.",
    };
  }

  const waits = joinWords(getOpenWaits(guide, assessment));
  if (rating === "unassessed") {
    const best = capitalize(
      categorize(Object.values(scores).map((score) => score.low)),
    );
    if (waits === "") {
      return {
        headline: `${best} at best`,
        detail: "Too much is unknown to say more.",
      };
    }
    return facts.externalWaitDays.max === 0
      ? {
          headline: `${best} if no approval is needed`,
          detail: `Otherwise, the completion time depends on ${waits}.`,
        }
      : {
          headline: `${best} at best`,
          detail: `The completion time depends on ${waits}.`,
        };
  }
  return {
    headline: capitalize(rating.replaceAll("-", " ")),
    detail: waits === "" ? null : `The completion time depends on ${waits}.`,
  };
}

/** The same as one text. */
export function describeDifficulty(
  guide: Guide,
  assessment: Assessment,
): string {
  const { headline, detail } = getDifficulty(guide, assessment);
  return detail ? `${headline}. ${detail}` : `${headline}.`;
}

const TECHNICAL_DRIVERS: Record<Facts["technical"], string> = {
  "managed-consent": "giving consent",
  "basic-permissions": "setting up permissions",
  "custom-registration": "registering your own app",
  "multiple-dependencies": "several technical dependencies",
  "specialized-infrastructure": "special infrastructure or security work",
  unknown: "technical work that we could not confirm",
};

const APPROVAL_DRIVERS: Record<Facts["approval"], string> = {
  "ordinary-consent": "giving consent",
  "simple-admin-approval": "a possible approval by an administrator",
  "standard-provider-review": "a review by the provider",
  "detailed-evidence-or-demo": "a review that asks for detailed evidence",
  "formal-assessment": "a formal assessment or audit",
  unknown: "approvals that we could not confirm",
};

/** What makes a route harder. Null when nothing stands out. */
export function describeDrivers({
  facts,
  mainDrivers,
}: Assessment): string | null {
  const words = mainDrivers.map((factor) => {
    switch (factor) {
      case "technical":
        return TECHNICAL_DRIVERS[facts.technical];
      case "approval":
        return APPROVAL_DRIVERS[facts.approval];
      case "activeWork":
        return "the amount of work";
      case "wait":
        return "the waiting time";
    }
  });
  return words.length > 0 ? capitalize(joinWords(words)) : null;
}

/** The estimated completion time: the work, plus every wait on top of it. */
export function describeCompletion(
  guide: Guide,
  assessment: Assessment,
): string {
  const { internalWaitDays, externalWaitDays, activeWorkMinutes } =
    assessment.facts;
  const waits = joinWords([
    ...(externalWaitDays.max === 0 ? [] : [`${getProvider(guide)}'s review`]),
    ...(internalWaitDays.max === 0
      ? []
      : [`any wait for ${getApprover(guide, assessment)}`]),
  ]);
  const work = formatWork(activeWorkMinutes);
  if (waits === "") return work;
  return activeWorkMinutes.label === "unknown"
    ? `${work}. It includes ${waits}`
    : `${work} of work, plus ${waits}`;
}

export function formatWork({ min, max }: Estimate): string {
  if (max !== null) return `${min}–${max} minutes`;
  if (min === 0) return "Not known in advance";
  return min % 60 === 0
    ? `At least ${min / 60} hours`
    : `At least ${min} minutes`;
}

export function formatWait({ min, max, label }: Estimate): string {
  if (max === 0) return "None";
  if (label === "unknown") return "Not known in advance";
  if (max === null) {
    return min === 0
      ? "No guaranteed maximum"
      : `At least ${min} business days`;
  }
  return min === 0
    ? `Up to ${max} business days`
    : `${min}–${max} business days`;
}

/** The effect of a blocker, which is already part of the work and the waits. */
export function formatImpact({ timeImpact }: Blocker): string {
  return timeImpact.unit === "working-minutes"
    ? formatWork(timeImpact)
    : formatWait(timeImpact);
}

/** How many of the selected capabilities a route is confirmed to cover. */
export function countCovered({ items }: RouteCoverage): number {
  return items.filter((item) => item.status === "covered").length;
}

/** The evidence behind a capability's status on a route. */
export function findReasonEvidence(
  guide: Guide,
  { reason }: CapabilityCoverage,
): Evidence | undefined {
  return [
    ...guide.capabilities.flatMap((capability) => capability.coverage),
    ...guide.scenarios.map((scenario) => scenario.eligibility),
  ].find((item) => item.reason.text === reason)?.reason.evidence;
}

/** The company that owns the app. It can have a different name. */
export function getProvider({ app }: Pick<Guide, "app">): string {
  return app.provider ?? app.name;
}

/** The parts of a scope that is a web address. Any other scope is one part. */
function splitScope(id: string): string[] {
  if (!id.startsWith("https://") || !URL.canParse(id)) return [id];
  const { hostname, pathname } = new URL(id);
  const path = pathname.split("/").filter(Boolean);
  return path.length > 0 ? [hostname, ...path] : [id];
}

/**
 * A short name for a scope. Some providers use web addresses, and usually only
 * the last part tells them apart. Where two scopes of the guide share that
 * part, the name grows until it is unique. Requests, copies and the
 * Requirements page always use the full ID.
 */
export function nameScope(
  { capabilities }: Pick<Guide, "capabilities">,
  id: string,
): string {
  const parts = splitScope(id);
  const others = capabilities
    .flatMap(({ scopes }) => scopes)
    .filter((scope) => scope.id !== id)
    .map((scope) => splitScope(scope.id));
  for (let count = 1; count <= parts.length; count += 1) {
    const name = parts.slice(-count).join("/");
    if (others.every((other) => other.slice(-count).join("/") !== name)) {
      return name;
    }
  }
  return id;
}

/** Whether the person who sets up the integration takes this decision alone. */
export function isDecidedByYou({ performer, approval }: Step): boolean {
  if (!approval || performer === "admin" || performer === "provider") {
    return false;
  }
  // The guide names who decides, for example "you, as the person who connects"
  // or, where nobody else is involved, "nobody".
  const [decider] = approval.reviewer.toLowerCase().split(/[^a-z]/);
  return (
    decider === "nobody" ||
    (decider === "you" && approval.kind !== "provider-review")
  );
}

/**
 * Code that appears in guide texts: calls, tool names, settings, scopes,
 * method names and paths.
 */
const CODE =
  /(https:\/\/[^\s,)]*[^\s,.)]|\b[a-z]+\.(?!com\b|dev\b|org\b|net\b)[a-z]{4,}\b(?!\.[a-z]|\()|\bsession\.\w+\([^)]*\)|\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b|\b[a-z]+(?:_[a-z]+)+\b|\b[a-z][a-z.]*:[a-z][a-z.:]*[a-z]\b|\bconversations\.[a-z]+\b|\/api\/v\d[\w/-]+|\b[a-z]+[A-Z][a-z]+[A-Za-z]*\b)/;

export function splitCode(text: string): { text: string; isCode: boolean }[] {
  return text
    .split(CODE)
    .map((part, index) => ({ text: part, isCode: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}
