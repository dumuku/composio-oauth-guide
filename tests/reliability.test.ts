import { describe, expect, test } from "vitest";
import { createSampleGuide } from "@/dev/simulation/guide";
import { finalizeGuide } from "@/lib/assessment";
import { readOutput } from "@/lib/research/output";
import { guideSchema } from "@/lib/schema";
import {
  reviewGenerated,
  reviewCached,
  reviewProblems,
  unsafeInstruction,
} from "@/lib/reliability";
import { personalize } from "@/lib/selection";

function fixture(name = "Example Journal", domain = "journal.example") {
  const output = readOutput(
    JSON.stringify({
      outcome: "guide",
      explanation: "Fictional example",
      guide: createSampleGuide({
        name,
        domain,
        slug: "JOURNAL",
        hasManagedOAuth: true,
      }),
    }),
    "2026-12-25",
  );
  if (output.outcome !== "guide") throw Error("invalid fixture");
  return output.draft;
}
const evidence = (text: string) =>
  new Map([
    ["developers.journal.example/review", text],
    [
      "developers.journal.example/scopes",
      "notes:read, notes:write and members:read",
    ],
  ]);
const proof = "Approval takes 2 to 4 business days.";
function withWait(basis = proof) {
  const g = fixture();
  const wait = g.scenarios.find(
    (a) => a.audience === "external" && a.route === "own-app",
  )!.facts.externalWaitDays;
  Object.assign(wait, {
    min: 2,
    max: 4,
    label: "documented",
    basis,
    refs: ["review-docs"],
  });
  return { g, wait };
}
describe("Evidence and release dates", () => {
  test("keeps a direct, bounded decision time from the cited page across cache reads", () => {
    const { g, wait } = withWait();
    reviewGenerated(g, evidence(proof));
    expect(wait.max).toBe(4);
    const guide = finalizeGuide(g);
    expect(reviewCached(guide)).toEqual(guide);
  });
  test.each([
    "We aim to reply in 2 to 4 business days.",
    "Initial review feedback takes 2 to 4 business days.",
    "Approval takes 2 to 4 days.",
    "Approval takes 2 to 4 business days if eligible.",
    "Approval takes 2 to 14 business days.",
    "Approval takes 12 to 4 business days.",
  ])("rejects timing from %s", (basis) => {
    const { g, wait } = withWait(basis);
    reviewGenerated(g, evidence(basis));
    expect(wait).toMatchObject({ min: 0, max: null, label: "unknown" });
  });
  test("matching numbers on an unrelated page do not certify a wait", () => {
    const { g, wait } = withWait();
    const pages = evidence("Timing is unknown.");
    pages.set("developers.journal.example/oauth", proof);
    reviewGenerated(g, pages);
    expect(wait.max).toBeNull();
  });
  test("a substring of a broader permission does not prove a grant", () => {
    const g = fixture();
    const pages = evidence(proof);
    pages.set(
      "developers.journal.example/scopes",
      "notes:read:all members:read notes:write",
    );
    reviewGenerated(g, pages);
    expect(
      g.capabilities[0].coverage.every((c) => c.status === "uncertain"),
    ).toBe(true);
    expect(g.capabilities[1].coverage.some((c) => c.status === "covered")).toBe(
      true,
    );
  });
});
describe("Action-specific setup", () => {
  test("preserve navigation while narrowing the example to the selected scopes", () => {
    const g = fixture();
    const setup = g.steps.find((s) => s.id === "register-app")!;
    setup.action =
      "Go to Integrations, choose permissions (e.g., notes:read, notes:write) and click Save.";
    reviewGenerated(g, new Map());
    const guide = finalizeGuide(g);
    const read = personalize(guide, "own-app", {
      audience: "personal",
      capabilities: ["read-notes"],
    });
    expect(read.firstStep?.action).toBe(
      "Go to Integrations, choose permissions (notes:read) and click Save.",
    );
    expect(setup.action).toContain("notes:write");
  });
  test("a tool name prefix never proves a different operation", () => {
    const g = fixture();
    g.steps.find((s) => s.id === "list-notes")!.action =
      "Run JOURNAL_LIST_NOTES_ARCHIVED";
    expect(reviewProblems(g, new Map()).join()).toContain("capabilities.0");
  });
  test("an unknown action cannot direct the user to execute an invented tool", () => {
    const g = fixture();
    g.capabilities[0].action = { kind: "unknown" };
    for (const c of g.capabilities[0].coverage) {
      c.status = "uncertain";
      c.cause = "missing-action";
      c.nextStep = "Check the action.";
    }
    reviewGenerated(g, new Map());
    const plan = personalize(finalizeGuide(g), "own-app", {
      audience: "personal",
      capabilities: ["read-notes"],
    });
    expect(JSON.stringify(plan.stages)).not.toContain("JOURNAL_LIST_NOTES");
    expect(JSON.stringify(plan.stages)).toContain("Stop until");
  });
  test("all operations that affect others get a sandbox warning", () => {
    const g = fixture("Demo Messenger", "messenger.example");
    g.capabilities[0].label = "Send a message";
    g.capabilities[0].action = {
      kind: "native",
      tool: "MESSENGER_SEND",
      evidence: { label: "documented", refs: ["scope-docs"] },
    };
    reviewGenerated(g, new Map());
    const action = g.steps.find((s) => s.action.includes("MESSENGER_SEND"))!;
    expect(action.action).toContain("test recipients");
    expect(action.action).toContain("Skip the test");
  });
  test("a wrong link never replaces the instructions for registering an app", () => {
    const url = "https://developers.journal.example/docs/authorization";
    const read = (title: string, action: string) => {
      const g = fixture();
      Object.assign(g.steps[0], { title, action, location: { label: "Console", url } });
      const { id } = g.steps[0];
      reviewGenerated(g, new Map());
      return g.steps.find((step) => step.id === id)!;
    };
    const action = "Create a new app, enter its name and add the redirect URI.";
    expect(read("Register your app", action)).toMatchObject({
      action,
      location: { url: null },
    });
    // Consent still starts from Composio's own link.
    expect(read("Connect an account", "Open the authorization page.").action).toContain(
      "connection link generated by Composio",
    );
  });
  test("an old cached draft is repaired without mutating the saved object", () => {
    const g = fixture("River Files", "files.example");
    const step = g.steps.find((s) => s.id === "enter-credentials")!;
    step.agentPrepares = "Fetch the private key and client secret for me.";
    step.location = {
      label: "Developer console",
      url: "https://files.example/docs/start",
    };
    step.action =
      "Set scopes notes:read, notes:write, members:read in the project.";
    const testStep = g.steps.find((s) => s.id === "list-notes")!;
    testStep.action = "Call GET /whoami.";
    testStep.location = {
      label: "OAuth",
      url: "https://files.example/oauth/authorize",
    };
    const original = finalizeGuide(g);
    const copy = structuredClone(original);
    const checked = reviewCached(original)!;
    expect(original).toEqual(copy);
    expect(guideSchema.safeParse(checked).success).toBe(true);
    expect(reviewCached(checked)).toEqual(checked);
    const selected = personalize(checked, "own-app", {
      capabilities: ["read-notes"],
      audience: "personal",
    });
    const steps = selected.stages.flatMap((t) => t.steps.map((s) => s.step));
    expect(JSON.stringify(steps)).toContain("JOURNAL_LIST_NOTES");
    expect(JSON.stringify(steps)).not.toMatch(
      /whoami|notes:write|members:read|Fetch the private|oauth\/authorize|docs\/start/,
    );
    expect(steps.find((s) => s.id === step.id)?.performer).toBe("you");
  });
  test.each([
    ["action", "Then call JOURNAL_DELETE_NOTE."],
    ["check", "Verify cleanup succeeds."],
    ["expectedResult", "Archive the item after creation."],
    ["agentPrepares", "Prepare a request to remove the record."],
    ["ifItFails", "Try deleting the test object."],
  ] as const)("a creation check never depends on a second grant in %s", (field, extra) => {
    const g = fixture();
    reviewGenerated(g, new Map());
    const guide = finalizeGuide(g);
    const step = guide.steps.find((s) => s.id === "create-test-note")!;
    step[field] = [step[field], extra].join(" ");
    const original = structuredClone(guide);
    for (const route of ["own-app", "managed"] as const) {
      const plan = personalize(guide, route, {
        capabilities: ["edit-notes"], audience: "personal",
      });
      const check = plan.stages.flatMap((s) => s.steps).find((s) => s.step.id === step.id)!.step;
      expect(JSON.stringify(check)).not.toContain(extra);
      expect(check.action).toContain("JOURNAL_CREATE_NOTE");
      expect(check.action).toContain("approve");
      expect(check.expectedResult).toContain("returned ID");
      expect(check.performer).toBe("you");
      expect(check.evidence.label).toBe("uncertain");
    }
    expect(guide).toEqual(original);
  });
  test("one mapped operation cannot prove a bundle", () => {
    const g = fixture();
    g.capabilities[1].label = "Create or modify records";
    expect(reviewProblems(g, new Map()).join()).toContain("one operation");
    reviewGenerated(g, new Map());
    expect(
      g.capabilities[1].coverage.every((c) => c.status === "uncertain"),
    ).toBe(true);
  });
  test("every selected operation gets a test on the same route, including proxy actions", () => {
    const g = fixture();
    g.capabilities[1].action = {
      kind: "proxy",
      endpoint: "POST /folders",
      evidence: { label: "documented", refs: ["scope-docs"] },
    };
    g.steps = g.steps.filter((s) => s.phase !== "validation");
    reviewGenerated(g, new Map());
    const checked = finalizeGuide(g);
    for (const route of ["managed", "own-app"] as const) {
      const steps = personalize(checked, route, {
        capabilities: ["edit-notes", "read-notes"],
        audience: "external",
      }).stages.find((s) => s.phase === "validation")!.steps;
      expect(steps).toHaveLength(2);
      expect(JSON.stringify(steps)).toContain("POST /folders");
      expect(JSON.stringify(steps)).toContain("isolated sandbox");
      expect(JSON.stringify(steps)).not.toContain("LIST_MEMBERS");
    }
  });
  test("even the deletion of a disposable fixture needs explicit consent and proof", () => {
    const g = fixture();
    g.capabilities[0].label = "Delete document";
    g.capabilities[0].action = {
      kind: "native",
      tool: "FILES_DELETE",
      evidence: { label: "documented", refs: ["scope-docs"] },
    };
    reviewGenerated(g, new Map());
    const check = g.steps.find((s) => s.action.includes("FILES_DELETE"))!;
    expect(check.action).toMatch(/explicit human confirmation/);
    expect(check.expectedResult).toContain("missing item alone");
    expect(check.performer).toBe("you");
  });
  test("restricts policy and marketplace claims without assuming review or exemption", () => {
    const g = fixture();
    const review = g.steps.find((s) => s.id === "submit-review")!;
    review.action = "Submit this app for public listing.";
    reviewGenerated(g, new Map());
    const external = g.scenarios.find(
      (s) => s.audience === "external" && s.route === "own-app",
    )!;
    expect(external.eligibility.status).toBe("uncertain");
    expect(external.facts.internalWaitDays.max).toBeNull();
    expect(external.facts.externalWaitDays.max).toBeNull();
    expect(external.facts.activeWorkMinutes.max).toBeNull();
    expect(review.action).toContain("whether");
  });
  test("checks delegation outside the agent field without blocking protective language", () => {
    expect(
      unsafeInstruction({ nextStep: "Give the password to the agent" }),
    ).toBe(true);
    expect(unsafeInstruction("Never share credentials with an agent.")).toBe(
      false,
    );
  });
});
