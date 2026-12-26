import { describe, expect, test } from "vitest";
import { assess, finalizeGuide, rate } from "@/lib/assessment";
import { guideSchema } from "@/lib/schema";
import type { Selection } from "@/lib/selection";
import { days, exampleDraft, unknownTime } from "./fixtures/example-guide";

const known = (...scores: number[]) =>
  scores.map((score) => ({ low: score, high: score }));
const unknown = { low: 1, high: 5 };

const external: Selection = {
  capabilities: ["read-notes"],
  audience: "external",
};

describe("rate", () => {
  test.each([
    [[3, 2, 1, 1], "easy"],
    [[4, 2, 1, 1], "moderate"],
    [[1, 1, 3, 5], "high"],
    [[3, 3, 4, 4], "moderate"],
    [[2, 2, 2, 2], "easy"],
    [[3, 2, 2, 2], "moderate"],
    [[4, 4, 4, 3], "high"],
  ])("%j is %s", (scores, rating) => {
    expect(rate(known(...scores))).toBe(rating);
  });

  test("[2, 2, 2, unknown] is unassessed", () => {
    expect(rate([...known(2, 2, 2), unknown])).toBe("unassessed");
  });

  test("a known 5 is High whatever else is unknown", () => {
    expect(rate([...known(5), unknown, unknown, unknown])).toBe("high");
  });

  test("a narrower gap gives a provisional range", () => {
    expect(rate([...known(2, 2, 2), { low: 2, high: 3 }])).toBe(
      "easy-to-moderate",
    );
    expect(rate([...known(3, 3, 3), unknown])).toBe("moderate-to-high");
  });
});

describe("assess", () => {
  test.each([
    [0, 1],
    [0.5, 2],
    [1, 2],
    [1.5, 3],
    [5, 3],
    [10, 4],
    [10.5, 5],
  ])("a wait of %d business days scores %d", (wait, score) => {
    const draft = exampleDraft();
    draft.scenarios[5].facts.externalWaitDays = days(wait, wait);
    expect(assess(draft, "own-app", external)?.scores.wait).toEqual({
      low: score,
      high: score,
    });
  });

  test.each([
    [15, 1],
    [16, 2],
    [60, 2],
    [240, 3],
    [480, 4],
    [481, 5],
  ])("%d minutes of work scores %d", (minutes, score) => {
    const draft = exampleDraft();
    draft.scenarios[5].facts.activeWorkMinutes = days(minutes, minutes);
    expect(assess(draft, "own-app", external)?.scores.activeWork.high).toBe(
      score,
    );
  });

  test("an unknown wait stays unknown instead of becoming zero", () => {
    const draft = exampleDraft();
    draft.scenarios[5].facts.externalWaitDays = unknownTime;
    const result = assess(draft, "own-app", external);
    expect(result?.totalWaitDays).toEqual({ min: 0, max: null });
    expect(result?.completionDays.max).toBeNull();
    expect(result?.rating).toBe("unassessed");
  });

  test("a capability exception applies only when it is selected", () => {
    const draft = exampleDraft();
    const without = assess(draft, "own-app", external);
    expect(without?.rating).toBe("easy");
    expect(without?.facts.primaryBlocker).toBeNull();

    const withExport = assess(draft, "own-app", {
      ...external,
      capabilities: ["read-notes", "export-team"],
    });
    expect(withExport?.rating).toBe("moderate");
    expect(withExport?.facts.approval).toBe("standard-provider-review");
    expect(withExport?.facts.primaryBlocker?.resolvedBy).toBe("provider");
    expect(withExport?.mainDrivers).toEqual(["technical", "approval", "wait"]);
  });

  test("an exception never makes the base easier", () => {
    const draft = exampleDraft();
    const scenario = draft.scenarios[5];
    scenario.facts.approval = "formal-assessment";
    scenario.facts.externalWaitDays = days(20, 30);
    const result = assess(draft, "own-app", {
      ...external,
      capabilities: ["export-team"],
    });
    expect(result?.facts.approval).toBe("formal-assessment");
    expect(result?.totalWaitDays).toEqual({ min: 20, max: 30 });
  });

  test("waits add up unless they run in parallel", () => {
    const draft = exampleDraft();
    const scenario = draft.scenarios[5];
    scenario.facts.internalWaitDays = days(1, 2);
    scenario.facts.externalWaitDays = days(3, 5);
    expect(assess(draft, "own-app", external)?.totalWaitDays).toEqual({
      min: 4,
      max: 7,
    });
    scenario.waitsRunInParallel = true;
    expect(assess(draft, "own-app", external)?.totalWaitDays).toEqual({
      min: 3,
      max: 5,
    });
  });

  test("completion adds working time to waiting time", () => {
    const draft = exampleDraft();
    const { facts } = draft.scenarios[5];
    facts.activeWorkMinutes = days(240, 480);
    facts.externalWaitDays = days(3, 5);
    expect(assess(draft, "own-app", external)?.completionDays).toEqual({
      min: 3.5,
      max: 6,
    });
  });

  test("each route keeps its own times", () => {
    const draft = exampleDraft();
    draft.scenarios[5].facts.externalWaitDays = days(20, 20);
    expect(assess(draft, "own-app", external)?.totalWaitDays.max).toBe(20);
    expect(assess(draft, "managed", external)?.totalWaitDays.max).toBe(0);
    draft.scenarios = draft.scenarios.filter((item) => item.route !== "managed");
    expect(assess(draft, "managed", external)).toBeNull();
  });

  test("a route that cannot do everything selected is not rated", () => {
    const result = assess(exampleDraft(), "managed", {
      ...external,
      capabilities: ["read-notes", "export-team"],
    });
    expect(result?.rating).toBe("not-rated");
    expect(result?.facts.activeWorkMinutes.max).toBe(10);
  });
});

test("a blocker's time impact is never added to the waits", () => {
  const selection = { ...external, capabilities: ["export-team"] };
  const draft = exampleDraft();
  const before = assess(draft, "own-app", selection);
  expect(before?.totalWaitDays).toEqual({ min: 3, max: 5 });

  const { primaryBlocker } = draft.scenarios[5].exceptions[0].facts;
  Object.assign(primaryBlocker!.timeImpact, { min: 50, max: 90 });
  const after = assess(draft, "own-app", selection);
  expect(after?.totalWaitDays).toEqual(before?.totalWaitDays);
  expect(after?.completionDays).toEqual(before?.completionDays);
  expect(after?.rating).toBe(before?.rating);
});

test("a route with conflicting capabilities is not rated", () => {
  const draft = exampleDraft();
  draft.conflicts = [
    {
      route: "own-app",
      capabilities: ["read-notes", "export-team"],
      reason: {
        text: "They need different tokens.",
        evidence: { label: "uncertain", refs: [] },
      },
      resolutions: ["Create one connection for each."],
    },
  ];
  const rating = (capabilities: string[]) =>
    assess(draft, "own-app", { ...external, capabilities })?.rating;
  expect(rating(["read-notes", "export-team"])).toBe("not-rated");
  expect(rating(["export-team"])).toBe("moderate");
});

describe("finalizeGuide", () => {
  test("adds stored assessments and returns a valid guide", () => {
    const guide = finalizeGuide(exampleDraft());
    expect(guideSchema.safeParse(guide).success).toBe(true);
    expect(guide.scenarios.map((item) => item.result.rating)).toEqual([
      "not-rated",
      "not-rated",
      "not-rated",
      "easy",
      "easy",
      "moderate",
    ]);
  });

  test("rejects a draft that brings its own scores", () => {
    expect(() => finalizeGuide(finalizeGuide(exampleDraft()))).toThrow();
  });

  test("rejects malformed input before scoring it", () => {
    expect(() => finalizeGuide({ scenarios: "none" })).toThrow();
  });
});
