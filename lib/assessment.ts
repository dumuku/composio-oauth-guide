import { coverRoute, type RouteCoverage } from "./route";
import {
  APPROVAL_LEVELS,
  type AssessmentResult,
  BLOCKER_CATEGORIES,
  type Blocker,
  type Estimate,
  type Facts,
  type Guide,
  type GuideDraft,
  guideDraftSchema,
  type Route,
  type ScenarioDraft,
  TECHNICAL_LEVELS,
} from "./schema";
import { isApplicable, type Selection } from "./selection";

type Range = { min: number; max: number | null };
type Score = { low: number; high: number };
type Factor = keyof AssessmentResult["scores"];
type Category = "easy" | "moderate" | "high";

/** Upper limits of scores 1 to 4. Anything above the last limit scores 5. */
const WORK_LIMITS_MINUTES = [15, 60, 240, 480];
const WAIT_LIMITS_DAYS = [0, 1, 5, 10];
const MINUTES_PER_WORKDAY = 480;

export type Assessment = AssessmentResult & {
  route: Route;
  audience: Selection["audience"];
  coverage: RouteCoverage;
  /** The scenario's facts after exceptions for the selected capabilities. */
  facts: Facts;
  totalWaitDays: Range;
  /** Working time plus waiting, in business days of eight hours. */
  completionDays: Range;
  /** The factors with the highest known score. Empty when all are minimal. */
  mainDrivers: Factor[];
  /** Blockers that matter less than `facts.primaryBlocker`, ranked. */
  otherBlockers: Blocker[];
  /** Extra demands that the selected capabilities bring with them. */
  extraDemands: ScenarioDraft["exceptions"];
  assumptions: string[];
};

/**
 * Turns four scores into a category. Uses the unrounded mean, but any 5 means
 * High and any 4 means at least Moderate.
 */
export function categorize(scores: number[]): Category {
  const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length;
  if (scores.includes(5) || mean > 3.5) return "high";
  if (scores.includes(4) || mean > 2) return "moderate";
  return "easy";
}

/** Rates the best and worst case. Unknown facts widen the gap between them. */
export function rate(scores: Score[]): AssessmentResult["rating"] {
  const best = categorize(scores.map((score) => score.low));
  const worst = categorize(scores.map((score) => score.high));
  if (best === worst) return best;
  if (best === "easy" && worst === "moderate") return "easy-to-moderate";
  if (best === "moderate") return "moderate-to-high";
  return "unassessed";
}

function scoreRange({ min, max }: Range, limits: number[]): Score {
  const score = (value: number) => {
    const index = limits.findIndex((limit) => value <= limit);
    return index === -1 ? 5 : index + 1;
  };
  return { low: score(min), high: max === null ? 5 : score(max) };
}

/** Scores the most demanding level. An unknown level could still be a 5. */
function scoreLevels(levels: string[], scale: readonly string[]): Score {
  const known = levels
    .filter((level) => level !== "unknown")
    .map((level) => scale.indexOf(level) + 1);
  return {
    low: Math.max(1, ...known),
    high: levels.includes("unknown") ? 5 : Math.max(...known),
  };
}

function highestKnown<Level extends string>(
  levels: Level[],
  scale: readonly string[],
): Level {
  return levels.reduce((highest, level) =>
    scale.indexOf(level) > scale.indexOf(highest) ? level : highest,
  );
}

/** Combines two estimates for work that must satisfy both. */
function moreDemanding(first: Estimate, second: Estimate): Estimate {
  const min = Math.max(first.min, second.min);
  const max =
    first.max === null || second.max === null
      ? null
      : Math.max(first.max, second.max);
  // The second one belongs to the selection, so on a tie it says more.
  const covering = [second, first].find(
    (item) => item.min === min && item.max === max,
  );
  return (
    covering ?? {
      min,
      max,
      label: "estimated",
      basis: `${first.basis} ${second.basis}`,
      refs: [...new Set([...first.refs, ...second.refs])],
    }
  );
}

function combine(first: Range, second: Range, how: "add" | "overlap"): Range {
  const apply = (a: number, b: number) =>
    how === "add" ? a + b : Math.max(a, b);
  return {
    min: apply(first.min, second.min),
    max:
      first.max === null || second.max === null
        ? null
        : apply(first.max, second.max),
  };
}

/** The known effect on completion, in business days. Unknown counts as 0. */
function getKnownImpact({ timeImpact }: Blocker): number {
  const { min, max, label, unit } = timeImpact;
  if (label === "unknown") return 0;
  const impact = max ?? min;
  return unit === "working-minutes" ? impact / MINUTES_PER_WORKDAY : impact;
}

/**
 * Puts the most important blocker first: by category, then by the greatest
 * known impact. On a tie, a blocker that comes from the selected capabilities
 * says more than a general one. The text decides last, so the order of the
 * guide or of the selection never matters.
 */
export function rankBlockers(
  candidates: { blocker: Blocker; isSpecific: boolean }[],
): Blocker[] {
  const rank = ({ category }: Blocker) => BLOCKER_CATEGORIES.indexOf(category);
  return candidates
    .toSorted(
      (a, b) =>
        rank(a.blocker) - rank(b.blocker) ||
        getKnownImpact(b.blocker) - getKnownImpact(a.blocker) ||
        Number(b.isSpecific) - Number(a.isSpecific) ||
        (a.blocker.summary < b.blocker.summary ? -1 : 1),
    )
    .map((candidate) => candidate.blocker);
}

/**
 * Assesses one route for one audience. Returns null when the guide has no such
 * scenario, so a time is never borrowed from another route.
 */
export function assess(
  guide: GuideDraft,
  route: Route,
  selection: Selection,
): Assessment | null {
  const scenario = guide.scenarios.find(
    (item) => item.route === route && item.audience === selection.audience,
  );
  return scenario
    ? assessScenario(guide, scenario, selection.capabilities)
    : null;
}

function assessScenario(
  guide: GuideDraft,
  scenario: ScenarioDraft,
  capabilities: string[],
): Assessment {
  const { route, audience } = scenario;
  const extraDemands = scenario.exceptions.filter((exception) =>
    exception.capabilities.some((id) => capabilities.includes(id)),
  );
  const exceptions = extraDemands.map((exception) => exception.facts);
  const base = scenario.facts;

  // The guide's own list describes problems that may come up on the way. Only a
  // hard blocker in it is certain enough to compete for the first place.
  const blockers = rankBlockers([
    ...[base].flatMap(({ primaryBlocker }) =>
      primaryBlocker ? { blocker: primaryBlocker, isSpecific: false } : [],
    ),
    ...exceptions.flatMap(({ primaryBlocker }) =>
      primaryBlocker ? { blocker: primaryBlocker, isSpecific: true } : [],
    ),
    ...guide.blockers
      .filter(
        ({ category, appliesTo }) =>
          category === "hard-blocker" &&
          isApplicable(appliesTo, route, { capabilities, audience }),
      )
      .map((blocker) => ({
        blocker,
        isSpecific: blocker.appliesTo.capabilities.length > 0,
      })),
  ]);

  const technical = [base, ...exceptions].flatMap(
    (facts) => facts.technical ?? [],
  );
  const approval = [base, ...exceptions].flatMap(
    (facts) => facts.approval ?? [],
  );
  const approvalAtMost = [base, ...exceptions].flatMap(
    (facts) => facts.approvalAtMost ?? [],
  );
  const strictest = (
    key: "activeWorkMinutes" | "internalWaitDays" | "externalWaitDays",
  ) =>
    exceptions
      .flatMap((facts) => facts[key] ?? [])
      .reduce(moreDemanding, base[key]);

  const facts: Facts = {
    technical: highestKnown(technical, TECHNICAL_LEVELS),
    approval: highestKnown(approval, APPROVAL_LEVELS),
    activeWorkMinutes: strictest("activeWorkMinutes"),
    internalWaitDays: strictest("internalWaitDays"),
    externalWaitDays: strictest("externalWaitDays"),
    primaryBlocker: blockers[0] ?? null,
  };

  const totalWaitDays = combine(
    facts.internalWaitDays,
    facts.externalWaitDays,
    scenario.waitsRunInParallel ? "overlap" : "add",
  );
  const { min, max } = facts.activeWorkMinutes;
  const workDays = {
    min: min / MINUTES_PER_WORKDAY,
    max: max === null ? null : max / MINUTES_PER_WORKDAY,
  };

  const scores = {
    technical: scoreLevels(technical, TECHNICAL_LEVELS),
    activeWork: scoreRange(facts.activeWorkMinutes, WORK_LIMITS_MINUTES),
    approval: {
      ...scoreLevels(approval, APPROVAL_LEVELS),
      high: scoreLevels([...approval, ...approvalAtMost], APPROVAL_LEVELS).high,
    },
    wait: scoreRange(totalWaitDays, WAIT_LIMITS_DAYS),
  };
  const highest = Math.max(...Object.values(scores).map((score) => score.low));
  const coverage = coverRoute(guide, route, { capabilities, audience });
  const isSupported =
    coverage.status === "full" || coverage.status === "uncertain";

  return {
    route,
    audience,
    coverage,
    facts,
    totalWaitDays,
    completionDays: combine(workDays, totalWaitDays, "add"),
    scores,
    rating: isSupported ? rate(Object.values(scores)) : "not-rated",
    mainDrivers:
      highest === 1
        ? []
        : (Object.keys(scores) as Factor[]).filter(
            (factor) => scores[factor].low === highest,
          ),
    otherBlockers: blockers.slice(1),
    extraDemands,
    assumptions: scenario.assumptions,
  };
}

/**
 * Validates a researcher's draft, then adds the stored assessments. A draft
 * that brings its own scores is rejected, so scores always come from here.
 */
export function finalizeGuide(input: unknown): Guide {
  const draft = guideDraftSchema.parse(input);
  const capabilities = draft.capabilities.map((capability) => capability.id);
  return {
    ...draft,
    scenarios: draft.scenarios.map((scenario) => {
      const { scores, rating } = assessScenario(draft, scenario, capabilities);
      return { ...scenario, result: { scores, rating } };
    }),
  };
}
