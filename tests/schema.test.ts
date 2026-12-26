import { describe, expect, test } from "vitest";
import { z } from "zod";
import { researchOutputSchema } from "@/lib/research/output";
import { draftShape, guideDraftSchema, type GuideDraft } from "@/lib/schema";
import { exampleDraft } from "./fixtures/example-guide";

/** Applies one change to a valid guide and returns the problems found. */
function problemsAfter(change: (draft: GuideDraft) => void): string[] {
  const draft = exampleDraft();
  change(draft);
  const result = guideDraftSchema.safeParse(draft);
  return result.success ? [] : result.error.issues.map((item) => item.message);
}

const attempt: GuideDraft["attempts"][number] = {
  id: "first-attempt",
  date: "2026-12-01",
  summary: "Connected a test account.",
  agentDid: ["Prepared the scope list"],
  humanDid: ["Signed in and gave consent"],
  outcome: "Notes were listed.",
  providerReviewAttempted: false,
};

test("the example guide is valid", () => {
  expect(problemsAfter(() => {})).toEqual([]);
});

describe("evidence", () => {
  test("Tested needs a recorded attempt, not just a source", () => {
    const markTested = (draft: GuideDraft) => {
      draft.app.oauth.evidence = { label: "tested", refs: ["acme-docs"] };
    };
    expect(problemsAfter(markTested)).toContain(
      "Only a recorded attempt can support this label",
    );
    expect(
      problemsAfter((draft) => {
        draft.metadata.origin = "curated";
        draft.attempts = [attempt];
        draft.app.oauth.evidence = { label: "tested", refs: [attempt.id] };
      }),
    ).toEqual([]);
  });

  test("a generated guide cannot contain attempts", () => {
    expect(problemsAfter((draft) => void (draft.attempts = [attempt]))).toEqual(
      ["A generated guide is researched, not attempted"],
    );
  });

  test("Documented needs a source and references must exist", () => {
    expect(
      problemsAfter((draft) => void (draft.app.oauth.evidence.refs = [])),
    ).toEqual(["A documented claim needs a source"]);
    expect(
      problemsAfter((draft) => draft.app.oauth.evidence.refs.push("missing")),
    ).toEqual(["Unknown source or attempt"]);
  });

  describe("Inferred", () => {
    const inferred = {
      label: "inferred" as const,
      refs: ["acme-docs"],
      reasoning: "Both pages describe the same consent screen.",
    };
    const infer = (evidence: object, origin: "curated" | "generated") =>
      problemsAfter((draft) => {
        draft.metadata.origin = origin;
        Object.assign(draft.capabilities[0].coverage[0].reason, { evidence });
      });

    test("needs reasoning and a known reference", () => {
      expect(infer(inferred, "curated")).toEqual([]);
      expect(infer({ ...inferred, refs: ["missing"] }, "curated")).toEqual([
        "Unknown source or attempt",
      ]);
      const { reasoning, ...unexplained } = inferred;
      expect(reasoning).not.toBe("");
      expect(infer(unexplained, "curated")).not.toEqual([]);
      expect(infer({ ...inferred, reasoning: "" }, "curated")).not.toEqual([]);
      expect(infer({ ...inferred, refs: [] }, "curated")).not.toEqual([]);
    });

    test("other labels take no reasoning", () => {
      expect(
        infer({ ...inferred, label: "documented" }, "curated"),
      ).not.toEqual([]);
    });

    test("is closed to generated guides", () => {
      expect(infer(inferred, "generated")).toEqual([
        "Only a curated guide may draw its own conclusions",
      ]);
      const draft = exampleDraft();
      expect(draftShape.safeParse(draft).success).toBe(true);
      Object.assign(draft.capabilities[0].coverage[0].reason, {
        evidence: inferred,
      });
      expect(draftShape.safeParse(draft).success).toBe(false);
      const contract = JSON.stringify(z.toJSONSchema(researchOutputSchema));
      expect(contract).toContain('"uncertain"');
      expect(contract).not.toMatch(/inferred|reasoning/);
    });

    test("does not confirm OAuth support", () => {
      expect(
        problemsAfter((draft) => {
          draft.metadata.origin = "curated";
          draft.app.oauth.evidence = inferred;
        }),
      ).toEqual(["OAuth support must be confirmed"]);
    });
  });

  test("a guide cannot be stored while OAuth support is uncertain", () => {
    expect(
      problemsAfter((draft) => {
        draft.app.oauth.evidence = { label: "uncertain", refs: [] };
      }),
    ).toEqual(["OAuth support must be confirmed"]);
  });
});

describe("coverage", () => {
  test("a missing Composio action alone never rules a capability out", () => {
    const [message] = problemsAfter((draft) => {
      draft.capabilities[1].coverage[0].cause = "missing-action";
    });
    expect(message).toContain("proxy route");
  });

  test("Covered needs a tool or a known proxy endpoint", () => {
    const evidence = { label: "uncertain" as const, refs: [] };
    expect(
      problemsAfter((draft) => {
        draft.capabilities[0].action = {
          kind: "proxy",
          endpoint: null,
          evidence,
        };
      }),
    ).toContain("Covered needs a Composio tool or a proxy endpoint");
    expect(
      problemsAfter((draft) => {
        draft.capabilities[0].action = {
          kind: "proxy",
          endpoint: "GET /v1/notes",
          evidence,
        };
      }),
    ).toEqual([]);
  });

  test("anything not covered needs a next step", () => {
    expect(
      problemsAfter((draft) => {
        draft.capabilities[1].coverage[0].nextStep = null;
      }),
    ).toEqual(["A next step is required"]);
  });

  test("without managed OAuth there are no managed scenarios", () => {
    const removeManaged = (draft: GuideDraft) => {
      draft.composio.managedOAuth.status = "unavailable";
    };
    expect(problemsAfter(removeManaged).length).toBeGreaterThan(0);
    expect(
      problemsAfter((draft) => {
        removeManaged(draft);
        draft.scenarios = draft.scenarios.filter(
          (item) => item.route === "own-app",
        );
        for (const capability of draft.capabilities) {
          capability.coverage = capability.coverage.filter(
            (item) => item.route === "own-app",
          );
        }
      }),
    ).toEqual([]);
  });

  test("every audience needs a scenario", () => {
    expect(problemsAfter((draft) => void draft.scenarios.pop())[0]).toContain(
      "Expected exactly",
    );
  });
});

describe("conflicts", () => {
  const conflict: GuideDraft["conflicts"][number] = {
    route: "own-app",
    capabilities: ["read-notes", "export-team"],
    reason: {
      text: "They need different tokens.",
      evidence: { label: "documented", refs: ["acme-docs"] },
    },
    resolutions: ["Create one connection for each."],
  };

  test("a conflict needs at least one way to resolve it", () => {
    const add = (change: Partial<typeof conflict>) =>
      problemsAfter((draft) => draft.conflicts.push({ ...conflict, ...change }));
    expect(add({})).toEqual([]);
    expect(add({ resolutions: [] })).not.toEqual([]);
  });

  test("a capability cannot conflict with itself", () => {
    expect(
      problemsAfter((draft) =>
        draft.conflicts.push({
          ...conflict,
          capabilities: ["read-notes", "read-notes"],
        }),
      ),
    ).toEqual(["A capability is listed twice"]);
  });
});

describe("times", () => {
  test("an unknown time cannot be written as zero", () => {
    expect(
      problemsAfter((draft) => {
        const wait = draft.scenarios[0].facts.externalWaitDays;
        Object.assign(wait, { min: 0, max: 0, label: "unknown", refs: [] });
      }),
    ).toEqual(["An unknown time must be min 0 and max null"]);
  });

  test("an observed time needs a recorded attempt", () => {
    expect(
      problemsAfter((draft) => {
        draft.scenarios[0].facts.activeWorkMinutes.label = "observed";
      }),
    ).toEqual(["Only a recorded attempt can support this label"]);
  });
});

describe("blockers", () => {
  type Blocker = GuideDraft["blockers"][number];

  const review: Blocker = {
    id: "review",
    category: "external-approval",
    summary: "Acme must review the app.",
    timeImpact: {
      min: 3,
      max: 5,
      unit: "business-days",
      label: "documented",
      basis: "Stated in the documentation.",
      refs: ["acme-docs"],
    },
    resolvedBy: "provider",
    nextStep: "Submit the review form.",
    evidence: { label: "documented", refs: ["acme-docs"] },
    appliesTo: {
      routes: ["own-app"],
      audiences: ["external"],
      capabilities: [],
    },
  };
  const problemsWith = (change: Partial<Blocker>) =>
    problemsAfter((draft) => draft.blockers.push({ ...review, ...change }));

  test("keeps the range, unit and evidence of its time impact", () => {
    expect(problemsWith({})).toEqual([]);
    const unsupported = { ...review.timeImpact, refs: [] };
    expect(problemsWith({ timeImpact: unsupported })).toEqual([
      "A documented claim needs a source",
    ]);
  });

  test("may have an unknown time impact, but not one written as zero", () => {
    const unknown = {
      ...review.timeImpact,
      min: 0,
      max: null,
      label: "unknown" as const,
      refs: [],
    };
    expect(problemsWith({ timeImpact: unknown })).toEqual([]);
    expect(problemsWith({ timeImpact: { ...unknown, max: 0 } })).toEqual([
      "An unknown time must be min 0 and max null",
    ]);
  });

  test("never has an estimated approval time", () => {
    const estimated = { ...review.timeImpact, label: "estimated" as const };
    const message =
      "The time of an approval must be documented, observed or unknown";
    expect(problemsWith({ timeImpact: estimated })).toEqual([message]);
    expect(
      problemsWith({ timeImpact: estimated, category: "internal-approval" }),
    ).toEqual([message]);
    expect(
      problemsWith({ timeImpact: estimated, category: "technical-prerequisite" }),
    ).toEqual([]);
  });

  test("needs one of the four categories and a unit", () => {
    const other = { category: "other" } as unknown as Partial<Blocker>;
    expect(problemsWith(other)).not.toEqual([]);
    const { unit, ...withoutUnit } = review.timeImpact;
    expect(unit).toBe("business-days");
    expect(
      problemsWith({ timeImpact: withoutUnit as Blocker["timeImpact"] }),
    ).not.toEqual([]);
  });
});

describe("structure", () => {
  test.each<[string, (draft: GuideDraft) => void]>([
    ["a reserved path", (draft) => void (draft.app.id = "api")],
    ["an ID that is not URL-safe", (draft) => void (draft.app.id = "Acme!")],
    ["an insecure link", (draft) => void (draft.sources[0].url = "http://a.b")],
    ["an unknown field", (draft) => void Object.assign(draft, { extra: 1 })],
    [
      "a step without a performer",
      (draft) => void Object.assign(draft.steps[0], { performer: undefined }),
    ],
    [
      "a failed generation",
      (draft) => void Object.assign(draft.metadata, { quality: "failed" }),
    ],
    [
      "a partial guide without a warning",
      (draft) => void (draft.metadata.quality = "partial"),
    ],
    [
      "a verified guide without a date",
      (draft) => void (draft.metadata.verification = "verified"),
    ],
    [
      "an approval step without approval details",
      (draft) => void (draft.steps[1].approval = null),
    ],
    [
      "a step for an unknown capability",
      (draft) => void draft.steps[0].appliesTo.capabilities.push("missing"),
    ],
    ["a duplicate step", (draft) => void draft.steps.push(draft.steps[0])],
  ])("rejects %s", (_, change) => {
    expect(problemsAfter(change)).not.toEqual([]);
  });
});
