import type { GuideDraft, Route } from "./schema";
import type { Selection } from "./selection";

type Status = "covered" | "not-covered" | "uncertain";

export type CapabilityCoverage = {
  capabilityId: string;
  /** "conflict" is explained in the route's `conflicts`. */
  status: Status | "conflict";
  /** The status without the other selected capabilities. */
  onItsOwn: Status;
  /** Explains `onItsOwn`. */
  reason: string;
  nextStep: string | null;
};

export type RouteConflict = {
  capabilityIds: string[];
  reason: string;
  resolutions: string[];
};

export type RouteCoverage = {
  route: Route;
  /**
   * full: everything selected works in one connection.
   * partial: something definitely does not, or not together with the rest.
   * uncertain: nothing is ruled out, but something is unconfirmed.
   * none: nothing selected works.
   */
  status: "full" | "partial" | "uncertain" | "none";
  items: CapabilityCoverage[];
  conflicts: RouteConflict[];
  /**
   * What one connection can request. Leaves out conflicting capabilities, whose
   * scopes cannot be combined. Deduplicated within each identity: a user scope
   * is not a bot scope.
   */
  scopes: { id: string; identity: "user" | "bot" | "app" }[];
};

/**
 * Evaluates every selected capability on one route. Results from different
 * routes are never merged, because they come from different connections.
 */
export function coverRoute(
  guide: GuideDraft,
  route: Route,
  selection: Selection,
): RouteCoverage {
  const eligibility = guide.scenarios.find(
    (item) => item.route === route && item.audience === selection.audience,
  )?.eligibility;
  const selected = guide.capabilities.filter((capability) =>
    selection.capabilities.includes(capability.id),
  );

  const alone = selected.map((capability): Omit<CapabilityCoverage, "status"> => {
    const capabilityId = capability.id;
    const entry = capability.coverage.find((item) => item.route === route);
    if (!eligibility || !entry) {
      return {
        capabilityId,
        onItsOwn: "not-covered",
        reason: "Composio has no managed OAuth app for this toolkit.",
        nextStep: "Set up your own OAuth app.",
      };
    }
    if (eligibility.status === "not-eligible") {
      return {
        capabilityId,
        onItsOwn: "not-covered",
        reason: eligibility.reason.text,
        nextStep: eligibility.nextStep,
      };
    }
    if (entry.status === "covered" && eligibility.status === "uncertain") {
      return {
        capabilityId,
        onItsOwn: "uncertain",
        reason: eligibility.reason.text,
        nextStep: eligibility.nextStep,
      };
    }
    return {
      capabilityId,
      onItsOwn: entry.status,
      reason: entry.reason.text,
      nextStep: entry.nextStep,
    };
  });

  // Everything selected is equally required, so a conflict affects all of its
  // capabilities. It only matters if each of them would otherwise work.
  const possibleIds = alone
    .filter((item) => item.onItsOwn !== "not-covered")
    .map((item) => item.capabilityId);
  const conflicts = guide.conflicts
    .filter(
      (conflict) =>
        conflict.route === route &&
        conflict.capabilities.every((id) => possibleIds.includes(id)),
    )
    .map((conflict) => ({
      capabilityIds: possibleIds.filter((id) =>
        conflict.capabilities.includes(id),
      ),
      reason: conflict.reason.text,
      resolutions: conflict.resolutions,
    }));

  const items = alone.map((item): CapabilityCoverage => {
    const isConflicting = conflicts.some((conflict) =>
      conflict.capabilityIds.includes(item.capabilityId),
    );
    return { ...item, status: isConflicting ? "conflict" : item.onItsOwn };
  });

  const scopes = selected
    .filter((_, index) =>
      ["covered", "uncertain"].includes(items[index].status),
    )
    .flatMap((capability) => capability.scopes)
    .filter(
      (scope, index, all) =>
        all.findIndex(
          (other) =>
            other.id === scope.id && other.identity === scope.identity,
        ) === index,
    );

  const has = (status: CapabilityCoverage["status"]) =>
    items.some((item) => item.status === status);
  return {
    route,
    items,
    conflicts,
    scopes,
    status:
      possibleIds.length === 0
        ? "none"
        : has("not-covered") || has("conflict")
          ? "partial"
          : has("uncertain")
            ? "uncertain"
            : "full",
  };
}

/** Which route to open first: the recommended one, if there is one. */
export function getFirstView({ recommended }: Recommendation): Route {
  return recommended ?? "own-app";
}

export type Recommendation = {
  /** Answers "Do you need your own app?" */
  needOwnApp: "yes" | "no" | "unsure";
  /** Null when neither route is confirmed or possible. */
  recommended: Route | null;
  managed: RouteCoverage;
  ownApp: RouteCoverage;
  /** Which Composio request board applies, if something is missing. */
  requestBoard: keyof typeof REQUEST_BOARDS | null;
};

export const REQUEST_BOARDS = {
  toolkit: "https://request.composio.dev/boards/tool-requests",
  tool: "https://request.composio.dev/boards/tools-triggers",
};

export function recommendRoute(
  guide: GuideDraft,
  selection: Selection,
): Recommendation {
  const managed = coverRoute(guide, "managed", selection);
  const ownApp = coverRoute(guide, "own-app", selection);

  // Prefer more confirmed capabilities, then fewer conflicts, then more possible
  // capabilities. On a tie, managed is less work for the same result.
  const count = (coverage: RouteCoverage, status: Status) =>
    coverage.items.filter((item) => item.onItsOwn === status).length;
  const countConflicts = (coverage: RouteCoverage) =>
    coverage.items.filter((item) => item.status === "conflict").length;
  const difference =
    count(ownApp, "covered") - count(managed, "covered") ||
    countConflicts(managed) - countConflicts(ownApp) ||
    count(ownApp, "uncertain") - count(managed, "uncertain");
  const isNothingPossible =
    managed.status === "none" && ownApp.status === "none";
  const recommended = isNothingPossible
    ? null
    : difference > 0
      ? "own-app"
      : "managed";

  // "No" is a promise that managed OAuth does everything that was selected.
  const needOwnApp =
    managed.status === "full"
      ? "no"
      : recommended === "own-app" && managed.status !== "uncertain"
        ? "yes"
        : "unsure";
  const usesMissingTool = guide.capabilities.some(
    (capability) =>
      selection.capabilities.includes(capability.id) &&
      capability.action.kind === "proxy",
  );

  return {
    needOwnApp,
    recommended,
    managed,
    ownApp,
    requestBoard:
      guide.composio.toolkit.status === "missing"
        ? "toolkit"
        : usesMissingTool
          ? "tool"
          : null,
  };
}
