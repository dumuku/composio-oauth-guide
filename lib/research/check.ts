import type { GuideDraft } from "../schema";
import type { Page } from "./researcher";
import type { ComposioFacts } from "./composio";

// Compares a draft with what the research really saw. The format itself is
// checked by the schema.

/** Leaves out what does not change which page is meant. */
export function normalizeUrl(url: string): string {
  return url
    .replace(/[#?].*$/, "")
    .replace(/^https?:\/\/(www\.)?/, "")
    .replace(/(\.md)?\/?$/, "")
    .toLowerCase();
}

export function listSeenUrls(pages: Page[], facts: ComposioFacts): Set<string> {
  return new Set(listProvenance(pages, facts).keys());
}

/**
 * How each page became known. A search result proves that a page exists, but
 * only an opened page shows what it says.
 */
export function listProvenance(
  pages: Page[],
  facts: ComposioFacts,
): Map<string, Page["via"] | "application"> {
  const known = new Map<string, Page["via"] | "application">();
  for (const via of ["search", "read"] as const) {
    for (const page of pages) {
      if (page.via === via) known.set(normalizeUrl(page.url), via);
    }
  }
  for (const url of facts.sourceUrls) known.set(normalizeUrl(url), "application");
  return known;
}

/** A source that no tool returned may be invented, however real it looks. */
export function findUnseenSources(
  draft: GuideDraft,
  seen: Set<string>,
): GuideDraft["sources"] {
  return draft.sources.filter(({ url }) => !seen.has(normalizeUrl(url)));
}

/** What the draft gets wrong although the application knows better. */
export function findContradictions(
  draft: GuideDraft,
  facts: Pick<ComposioFacts, "toolkit" | "managedOAuth" | "tools">,
): string[] {
  const { toolkit, managedOAuth } = draft.composio;
  const unknownTools = draft.capabilities.flatMap(({ action }) =>
    action.kind === "native" &&
    facts.tools.length > 0 &&
    !facts.tools.includes(action.tool)
      ? [action.tool]
      : [],
  );
  return [
    ...(toolkit.status === facts.toolkit
      ? []
      : [`composio.toolkit: the Composio facts say "${facts.toolkit}"`]),
    ...(managedOAuth.status === facts.managedOAuth
      ? []
      : [
          `composio.managedOAuth: the Composio facts say "${facts.managedOAuth}"`,
        ]),
    ...unknownTools.map(
      (tool) => `capabilities: the Composio facts list no action ${tool}`,
    ),
  ];
}

/** The parts without which nobody could follow the guide. */
export function findMissingInstructions(draft: GuideDraft): string[] {
  return draft.scenarios.flatMap(({ route, audience, eligibility }) => {
    const canWork =
      eligibility.status !== "not-eligible" &&
      draft.capabilities.some(({ coverage }) =>
        coverage.some(
          (entry) => entry.route === route && entry.status !== "not-covered",
        ),
      );
    if (!canWork) return [];
    return (["setup", "validation"] as const)
      .filter(
        (phase) =>
          !draft.steps.some(
            (step) =>
              step.phase === phase &&
              step.appliesTo.routes.includes(route) &&
              step.appliesTo.audiences.includes(audience),
          ),
      )
      .map((phase) => `steps: no ${phase} step for ${route}, ${audience}`);
  });
}
