import { describe, expect, test } from "vitest";
import { coverRoute, recommendRoute, type RouteCoverage } from "@/lib/route";
import type { GuideDraft } from "@/lib/schema";
import type { Selection } from "@/lib/selection";
import { exampleDraft } from "./fixtures/example-guide";

const readOnly: Selection = {
  capabilities: ["read-notes"],
  audience: "internal",
};
const both: Selection = {
  capabilities: ["read-notes", "export-team"],
  audience: "internal",
};
const uncertain = { label: "uncertain" as const, refs: [] };

describe("coverRoute", () => {
  test("a second unmet capability gives partial coverage with a next step", () => {
    const coverage = coverRoute(exampleDraft(), "managed", both);
    expect(coverage.status).toBe("partial");
    expect(coverage.items[0].status).toBe("covered");
    expect(coverage.items[1]).toEqual({
      capabilityId: "export-team",
      status: "not-covered",
      onItsOwn: "not-covered",
      reason: "The managed app does not request team:export.",
      nextStep: "Use your own app and request team:export.",
    });
  });

  test("scopes are deduplicated within an identity, never across", () => {
    expect(coverRoute(exampleDraft(), "own-app", both).scopes).toEqual([
      { id: "notes:read", identity: "user" },
      { id: "profile", identity: "user" },
      { id: "team:export", identity: "bot" },
      { id: "profile", identity: "bot" },
    ]);
  });

  test("scopes of a capability that does not work are left out", () => {
    const { scopes } = coverRoute(exampleDraft(), "managed", both);
    expect(scopes.map((scope) => scope.id)).toEqual(["notes:read", "profile"]);
  });

  test("an ineligible audience is not covered, an uncertain one is uncertain", () => {
    const draft = exampleDraft();
    const { eligibility } = draft.scenarios[1];
    eligibility.nextStep = "Ask Acme.";
    eligibility.status = "uncertain";
    expect(coverRoute(draft, "managed", readOnly).status).toBe("uncertain");
    eligibility.status = "not-eligible";
    expect(coverRoute(draft, "managed", readOnly).status).toBe("none");
  });
});

describe("recommendRoute", () => {
  test("managed OAuth that covers everything needs no own app", () => {
    expect(recommendRoute(exampleDraft(), readOnly)).toMatchObject({
      needOwnApp: "no",
      recommended: "managed",
    });
  });

  test("a permission the managed app lacks requires an own app", () => {
    expect(recommendRoute(exampleDraft(), both)).toMatchObject({
      needOwnApp: "yes",
      recommended: "own-app",
    });
  });

  test("unconfirmed managed coverage leaves the question open", () => {
    const draft = exampleDraft();
    draft.capabilities[0].coverage[0].status = "uncertain";
    expect(recommendRoute(draft, readOnly)).toMatchObject({
      needOwnApp: "unsure",
      recommended: "own-app",
    });
  });

  test("routes are not combined to claim full coverage", () => {
    const draft = exampleDraft();
    draft.capabilities[0].coverage[1].status = "not-covered";
    const result = recommendRoute(draft, both);
    // Managed covers only the first capability, the own app only the second.
    expect(result.managed.status).toBe("partial");
    expect(result.ownApp.status).toBe("partial");
    expect(result.needOwnApp).toBe("unsure");
  });

  test("partial managed coverage is never a plain no", () => {
    const draft = exampleDraft();
    for (const capability of draft.capabilities) {
      capability.coverage[1].status = "uncertain";
    }
    expect(recommendRoute(draft, both)).toMatchObject({
      needOwnApp: "unsure",
      recommended: "managed",
    });
  });

  test("nothing is recommended when neither route works", () => {
    const draft = exampleDraft();
    for (const entry of draft.capabilities[0].coverage) {
      entry.status = "not-covered";
    }
    expect(recommendRoute(draft, readOnly)).toMatchObject({
      needOwnApp: "unsure",
      recommended: null,
    });
  });

  test("a missing built-in action stays possible and links the tool board", () => {
    const draft = exampleDraft();
    draft.capabilities[0].action = {
      kind: "proxy",
      endpoint: null,
      evidence: uncertain,
    };
    for (const entry of draft.capabilities[0].coverage) {
      entry.status = "uncertain";
      entry.cause = "missing-action";
      entry.nextStep = "Try the authenticated proxy.";
    }
    const result = recommendRoute(draft, readOnly);
    expect(result.requestBoard).toBe("tool");
    expect(result.recommended).not.toBeNull();
    expect(result.ownApp.status).toBe("uncertain");
  });

  test("a missing toolkit links the toolkit board", () => {
    const draft = exampleDraft();
    draft.composio.toolkit.status = "missing";
    expect(recommendRoute(draft, readOnly).requestBoard).toBe("toolkit");
  });
});

describe("conflicting permissions", () => {
  type Conflict = GuideDraft["conflicts"][number];

  function conflict(route: Conflict["route"], ...ids: string[]): Conflict {
    return {
      route,
      capabilities: ids,
      reason: {
        text: `${[...ids].sort().join(" and ")} need different tokens.`,
        evidence: uncertain,
      },
      resolutions: ["Create one connection for each.", "Select only one."],
    };
  }

  /** Three capabilities that all work on both routes when used alone. */
  function threeCapabilities(): GuideDraft {
    const draft = exampleDraft();
    draft.capabilities[1].coverage[0].status = "covered";
    const third = structuredClone(draft.capabilities[0]);
    draft.capabilities.push({
      ...third,
      id: "edit-notes",
      scopes: [{ id: "notes:write", identity: "user" }],
    });
    return draft;
  }
  const all = ["read-notes", "export-team", "edit-notes"];
  const selectAll: Selection = { capabilities: all, audience: "internal" };

  const statuses = (coverage: RouteCoverage) =>
    Object.fromEntries(
      coverage.items.map((item) => [item.capabilityId, item.status]),
    );

  test("marks every affected capability and favors none", () => {
    const draft = threeCapabilities();
    draft.conflicts = [conflict("own-app", "read-notes", "export-team")];
    const coverage = coverRoute(draft, "own-app", selectAll);
    expect(coverage.status).toBe("partial");
    expect(statuses(coverage)).toEqual({
      "read-notes": "conflict",
      "export-team": "conflict",
      "edit-notes": "covered",
    });
  });

  test("explains the conflict and offers ways to resolve it", () => {
    const draft = threeCapabilities();
    draft.conflicts = [conflict("own-app", "read-notes", "export-team")];
    expect(coverRoute(draft, "own-app", selectAll).conflicts).toEqual([
      {
        capabilityIds: ["read-notes", "export-team"],
        reason: "export-team and read-notes need different tokens.",
        resolutions: ["Create one connection for each.", "Select only one."],
      },
    ]);
  });

  test("scopes that cannot share a connection are not listed together", () => {
    const draft = threeCapabilities();
    draft.conflicts = [conflict("own-app", "read-notes", "export-team")];
    expect(coverRoute(draft, "own-app", selectAll).scopes).toEqual([
      { id: "notes:write", identity: "user" },
    ]);
  });

  test("no order of capabilities, selections or conflicts changes the result", () => {
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    const results = new Set<string>();
    for (const guideOrder of orders) {
      for (const selectionOrder of orders) {
        for (const isReversed of [false, true]) {
          const draft = threeCapabilities();
          // Overlapping conflicts: "read-notes" is part of both.
          draft.conflicts = [
            conflict("managed", "read-notes", "export-team"),
            conflict("managed", "edit-notes", "read-notes"),
          ];
          if (isReversed) {
            draft.conflicts.reverse();
            for (const item of draft.conflicts) item.capabilities.reverse();
          }
          draft.capabilities = guideOrder.map((i) => draft.capabilities[i]);
          const result = recommendRoute(draft, {
            capabilities: selectionOrder.map((i) => all[i]),
            audience: "internal",
          });
          results.add(
            JSON.stringify([
              all.map((id) => statuses(result.managed)[id]),
              result.managed.status,
              result.managed.conflicts.map((item) => item.reason).sort(),
              result.recommended,
              result.needOwnApp,
            ]),
          );
        }
      }
    }
    expect([...results].map((result) => JSON.parse(result))).toEqual([
      [
        ["conflict", "conflict", "conflict"],
        "partial",
        [
          "edit-notes and read-notes need different tokens.",
          "export-team and read-notes need different tokens.",
        ],
        "own-app",
        "yes",
      ],
    ]);
  });

  test("applies only when every conflicting capability is selected and works", () => {
    const draft = threeCapabilities();
    draft.conflicts = [conflict("managed", "read-notes", "export-team")];
    expect(coverRoute(draft, "managed", readOnly).status).toBe("full");
    expect(coverRoute(draft, "own-app", both).status).toBe("full");

    draft.capabilities[1].coverage[0].status = "not-covered";
    const coverage = coverRoute(draft, "managed", both);
    expect(coverage.conflicts).toEqual([]);
    expect(statuses(coverage)).toEqual({
      "read-notes": "covered",
      "export-team": "not-covered",
    });
  });

  test("keeps showing that a conflicting capability is also unconfirmed", () => {
    const draft = threeCapabilities();
    draft.conflicts = [conflict("managed", "read-notes", "export-team")];
    draft.capabilities[1].coverage[0].status = "uncertain";
    expect(coverRoute(draft, "managed", both).items[1]).toMatchObject({
      status: "conflict",
      onItsOwn: "uncertain",
    });
  });

  test("a conflict on both routes never gives a plain yes or no", () => {
    const draft = threeCapabilities();
    draft.conflicts = [
      conflict("managed", "read-notes", "export-team"),
      conflict("own-app", "read-notes", "export-team"),
    ];
    expect(recommendRoute(draft, both)).toMatchObject({
      needOwnApp: "unsure",
      recommended: "managed",
      managed: { status: "partial" },
      ownApp: { status: "partial" },
    });
  });

  test("managed OAuth stays the choice when only the own app conflicts", () => {
    const draft = threeCapabilities();
    draft.conflicts = [conflict("own-app", "read-notes", "export-team")];
    expect(recommendRoute(draft, both)).toMatchObject({
      needOwnApp: "no",
      recommended: "managed",
    });
  });
});
