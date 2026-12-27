import { describe, expect, test } from "vitest";
import { assess, finalizeGuide } from "@/lib/assessment";
import { curatedGuides } from "@/lib/guides";
import type { Estimate, GuideDraft } from "@/lib/schema";
import {
  getApprovals,
  getLimits,
  getMetrics,
  getResponsibilities,
  shortenWork,
  splitSentences,
} from "@/lib/summary";
import { days, exampleDraft, unknownTime } from "./fixtures/example-guide";

const work = (min: number, max: number | null): Estimate => ({
  ...days(min, max),
});

test.each([
  [work(5, 15), "5–15 min"],
  [work(240, null), "4+ hours"],
  [work(90, null), "90+ min"],
  [work(60, 180), "1–3 hours"],
  [unknownTime, "Unknown"],
])("shortenWork %o", (estimate, text) => {
  expect(shortenWork(estimate)).toBe(text);
});

test("splitSentences keeps calls and brackets whole", () => {
  expect(
    splitSentences(
      'Call session.execute("X", ...) with limit 5. (It only reads data.) Then stop.',
    ),
  ).toEqual([
    'Call session.execute("X", ...) with limit 5.',
    "(It only reads data.)",
    "Then stop.",
  ]);
});

describe("getMetrics", () => {
  const measure = (change: (draft: GuideDraft) => void) => {
    const draft = exampleDraft();
    change(draft);
    const guide = finalizeGuide(draft);
    const selection = {
      capabilities: ["read-notes"],
      audience: "internal" as const,
    };
    return getMetrics(guide, assess(guide, "managed", selection)!);
  };
  const setWaits = (internal: Estimate, external: Estimate) =>
    measure((draft) => {
      for (const { facts } of draft.scenarios) {
        facts.internalWaitDays = internal;
        facts.externalWaitDays = external;
      }
    });

  test("a known wait keeps its length", () => {
    const { effort, ready, approval } = setWaits(days(0, 0), days(1, 5));
    expect(effort.value).toBe("5–10 min");
    expect(ready).toEqual({
      isOpen: true,
      value: "Depends on review",
      notes: ["5–10 min of work, plus waiting", "1–5 business days"],
    });
    expect(approval.value).toBe("Required");
  });

  test("two waits are both named", () => {
    expect(setWaits(days(1, 2), days(1, 5)).ready.notes).toContain(
      "1–2 business days and 1–5 business days",
    );
  });

  test("an unknown wait is never shown as none", () => {
    const { ready, difficulty } = setWaits(unknownTime, days(0, 0));
    expect(ready.value).toBe("Depends on approval");
    expect(ready.notes).toContain("Approval timeline unavailable");
    expect(difficulty).toMatchObject({ value: "Easy setup", low: 1, high: 3 });
  });

  test("a wait without a limit says so", () => {
    const { notes } = setWaits(days(0, 0), days(0, null)).ready;
    expect(notes).toContain("No guaranteed maximum");
  });
});

describe("getLimits", () => {
  const selection = {
    capabilities: ["export-team"],
    audience: "internal" as const,
  };

  test("a guide without a list falls back to its capabilities", () => {
    const draft = exampleDraft();
    draft.capabilities[1].prerequisites = [
      {
        text: "Only paid teams can export. Free teams see an error.",
        evidence: { label: "documented", refs: ["acme-docs"] },
      },
    ];
    expect(getLimits(finalizeGuide(draft), "own-app", selection)).toEqual([
      {
        label: "Only paid teams can export.",
        detail: "Free teams see an error.",
        evidence: { label: "documented", refs: ["acme-docs"] },
      },
    ]);
  });

  test.each(curatedGuides.map((guide) => [guide.app.name, guide] as const))(
    "%s names a limit for every route, and only those that apply",
    (_, guide) => {
      for (const { route, audience } of guide.scenarios) {
        const capabilities = guide.capabilities.map(({ id }) => id);
        const all = getLimits(guide, route, { capabilities, audience });
        expect(all.length).toBeGreaterThan(0);
        for (const id of capabilities) {
          const some = getLimits(guide, route, { capabilities: [id], audience });
          const labels = all.map(({ label }) => label);
          for (const { label } of some) expect(labels).toContain(label);
        }
      }
    },
  );
});

test("tasks come from the steps, and preparing is not doing", () => {
  const draft = exampleDraft();
  draft.steps[0].performer = "you";
  draft.steps[0].agentPrepares = "A short list: names and links.";
  const { agentDoes, agentPrepares, youDo } = getResponsibilities(
    finalizeGuide(draft),
    "own-app",
    { capabilities: ["read-notes"], audience: "internal" },
  );
  const { id, title } = draft.steps[0];
  expect(youDo).toContainEqual({ stepId: id, text: title });
  expect(agentPrepares).toContainEqual({ stepId: id, text: "A short list" });
  expect(agentDoes.some((task) => task.stepId === id)).toBe(false);
});

test("an admin's approval does not make a review by the provider required", () => {
  const draft = exampleDraft();
  const scenario = draft.scenarios.find(
    ({ route, audience }) => route === "own-app" && audience === "internal",
  )!;
  scenario.facts.approval = "simple-admin-approval";
  scenario.facts.internalWaitDays = scenario.facts.externalWaitDays = unknownTime;
  draft.steps = draft.steps.filter(({ approval }) => approval?.kind !== "provider-review");
  const guide = finalizeGuide(draft);
  const selection = {
    capabilities: guide.capabilities.map(({ id }) => id),
    audience: "internal" as const,
  };
  const { internal, external } = getApprovals(guide, assess(guide, "own-app", selection)!);
  expect(internal.state).toBe("required");
  expect(external.state).toBe("unconfirmed");
});
