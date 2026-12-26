import {
  AUDIENCES,
  type AppliesTo,
  type Audience,
  type Guide,
  type Route,
  ROUTES,
  type Step,
} from "./schema";
import { selectedSteps } from "./reliability";

/** What the developer chose. It lives in the URL and nowhere else. */
export type Selection = { capabilities: string[]; audience: Audience };

export type SelectionProblem = "unknown-capability" | "unknown-audience";

export type ParsedSelection =
  | { status: "ready"; selection: Selection }
  | {
      status: "needs-input";
      /** The recognized part of the link, used to prefill the form. */
      capabilities: string[];
      audience: Audience | null;
      /** Empty when the link simply has no selections yet. */
      problems: SelectionProblem[];
    };

export type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Reads a shared link. Unrecognized values are reported but never repeated
 * back, because they are arbitrary text.
 */
export function parseSelection(
  params: SearchParams,
  guide: Guide,
): ParsedSelection {
  const requested = [params.capabilities ?? []]
    .flat()
    .flatMap((value) => value.split(","))
    .filter((value) => value !== "");
  const known = guide.capabilities.map((capability) => capability.id);
  const capabilities = known.filter((id) => requested.includes(id));
  const audience = AUDIENCES.find((item) => item === params.audience) ?? null;

  const problems: SelectionProblem[] = [];
  if (requested.some((id) => !known.includes(id))) {
    problems.push("unknown-capability");
  }
  if (params.audience !== undefined && audience === null) {
    problems.push("unknown-audience");
  }

  if (problems.length > 0 || capabilities.length === 0 || audience === null) {
    return { status: "needs-input", capabilities, audience, problems };
  }
  return { status: "ready", selection: { capabilities, audience } };
}

/**
 * Reads which route's steps the link should open. This is a view, not one of
 * the three inputs, so anything unusable simply opens the default.
 */
export function parseView(params: SearchParams, guide: Guide): Route | null {
  return (
    ROUTES.find(
      (route) =>
        route === params.route &&
        guide.scenarios.some((scenario) => scenario.route === route),
    ) ?? null
  );
}

/** The pages of a configured guide. The first one is the default. */
export const TABS = [
  "overview",
  "setup",
  "requirements",
  "troubleshooting",
  "sources",
] as const;

export type Tab = (typeof TABS)[number];

/** Reads which page the link opens. Anything unusable opens the overview. */
export function parseTab(params: SearchParams): Tab {
  return TABS.find((tab) => tab === params.tab) ?? "overview";
}

/** Builds the link to share. The same selection always gives the same link. */
export function guideLink(
  guide: Guide,
  selection: Selection,
  view: Route | null = null,
  tab: Tab = "overview",
): string {
  const capabilities = guide.capabilities
    .map((capability) => capability.id)
    .filter((id) => selection.capabilities.includes(id));
  const link = `/${guide.app.id}?capabilities=${capabilities.join(",")}&audience=${selection.audience}`;
  return [
    link,
    ...(view ? [`route=${view}`] : []),
    ...(tab === "overview" ? [] : [`tab=${tab}`]),
  ].join("&");
}

/** Whether a step, prerequisite or blocker belongs in the personalized guide. */
export function isApplicable(
  appliesTo: AppliesTo,
  route: Route,
  selection: Selection,
): boolean {
  return (
    appliesTo.routes.includes(route) &&
    appliesTo.audiences.includes(selection.audience) &&
    (appliesTo.capabilities.length === 0 ||
      appliesTo.capabilities.some((id) => selection.capabilities.includes(id)))
  );
}

const PHASES = ["setup", "approval", "validation"] as const;

export type Stage = {
  phase: Step["phase"];
  steps: { number: number; step: Step }[];
};

/** The parts of the guide that belong to one route and selection. */
export function personalize(guide: Guide, route: Route, selection: Selection) {
  const applies = (item: { appliesTo: AppliesTo }) =>
    isApplicable(item.appliesTo, route, selection);
  const steps = selectedSteps(guide,selection.capabilities,PHASES.flatMap((phase) =>
    guide.steps.filter((step) => step.phase === phase && applies(step)),
  ));
  const stages: Stage[] = PHASES.map((phase) => ({
    phase,
    steps: steps
      .map((step, index) => ({ number: index + 1, step }))
      .filter(({ step }) => step.phase === phase),
  })).filter((stage) => stage.steps.length > 0);
  return {
    prerequisites: guide.prerequisites.filter(applies),
    stages,
    firstStep: steps[0] ?? null,
    troubleshooting: guide.blockers.filter(applies),
  };
}
