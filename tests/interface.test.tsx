import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Configure } from "@/components/guide/configure";
import { GuideProvider } from "@/components/guide/guide-context";
import { GuideView } from "@/components/guide/guide-view";
import { finalizeGuide } from "@/lib/assessment";
import { curatedGuides } from "@/lib/guides";
import { coverRoute } from "@/lib/route";
import {
  AUDIENCES,
  type Audience,
  type Guide,
  type GuideDraft,
  type Route,
  ROUTES,
} from "@/lib/schema";
import { type SelectionProblem, type Tab, TABS } from "@/lib/selection";
import { exampleDraft, unknownTime } from "./fixtures/example-guide";

// Renders the real interface for a fictional app, so that situations which no
// curated guide has yet are covered too.

const nothing = () => {};

function toText(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:])/g, "$1");
}

/** Everything that a visitor can read, including closed details. */
function readGuide(
  draft: GuideDraft,
  capabilities: string[],
  audience: Audience = "internal",
  requestedView: Route | null = null,
  tab: Tab = "overview",
): string {
  return readFinishedGuide(
    finalizeGuide(draft),
    capabilities,
    audience,
    requestedView,
    tab,
  );
}

function readFinishedGuide(
  guide: Guide,
  capabilities: string[],
  audience: Audience,
  requestedView: Route | null,
  tab: Tab,
): string {
  return toText(
    renderToStaticMarkup(
      <GuideProvider guide={guide}>
        <GuideView
          selection={{ capabilities, audience }}
          requestedView={requestedView}
          tab={tab}
          headingRef={{ current: null }}
          onSelectionChange={nothing}
          onViewChange={nothing}
          onTabChange={nothing}
        />
      </GuideProvider>,
    ),
  );
}

const managedStep: GuideDraft["steps"][number] = {
  ...exampleDraft().steps[0],
  id: "create-auth-config",
  title: "Create a managed auth config",
  performer: "agent",
  appliesTo: {
    routes: ["managed"],
    audiences: [...AUDIENCES],
    capabilities: [],
  },
};

/** The fictional app with instructions for both routes. */
function draftWithBothRoutes(): GuideDraft {
  const draft = exampleDraft();
  draft.steps.push(managedStep);
  return draft;
}

function draftWithoutManagedOAuth(): GuideDraft {
  const draft = exampleDraft();
  draft.composio.managedOAuth.status = "unavailable";
  draft.scenarios = draft.scenarios.filter((item) => item.route !== "managed");
  for (const capability of draft.capabilities) {
    capability.coverage = capability.coverage.filter(
      (entry) => entry.route !== "managed",
    );
  }
  return draft;
}

describe("the overview", () => {
  test("full managed coverage: managed leads and opens first", () => {
    const text = readGuide(draftWithBothRoutes(), ["read-notes"]);
    expect(text).toContain("Composio Managed OAuth Recommended");
    expect(text).toContain("You don't need to register your own Acme Notes app.");
    expect(text).toContain("Covers all selected capabilities");
    expect(text).not.toContain("can't complete your integration");
    expect(text).toContain("Start setup");
  });

  test("the viewed route changes the plan, never the recommendation", () => {
    const text = readGuide(
      draftWithBothRoutes(),
      ["read-notes"],
      "internal",
      "own-app",
    );
    expect(text).toContain("Composio Managed OAuth Recommended");
    expect(text).toContain("More work for the same result.");
    expect(text).toContain("Register my app");
    expect(text).not.toContain("Start setup");
  });

  test("partial managed coverage: the own app leads, and the gap is counted", () => {
    const text = readGuide(draftWithBothRoutes(), ["read-notes", "export-team"]);
    expect(text).toContain("Your own OAuth app Recommended");
    expect(text).toContain("Needed to export team data. Composio Managed OAuth can't.");
    expect(text).toContain("Can't export team data");
    expect(text).toContain("Register my app");
  });

  test("a route with a gap never looks like a finished integration", () => {
    for (const tab of ["overview", "setup"] as const) {
      const text = readGuide(
        draftWithBothRoutes(),
        ["read-notes", "export-team"],
        "internal",
        "managed",
        tab,
      );
      expect(text).toContain("This route can't complete your integration");
      expect(text).toContain(
        "To export team data, you need your own Acme Notes app.",
      );
      expect(text).toContain("Switch to your own app");
      expect(text).toContain("Change what you chose");
      expect(text).not.toContain("Start setup");
    }
    const overview = readGuide(
      draftWithBothRoutes(),
      ["read-notes", "export-team"],
      "internal",
      "managed",
    );
    expect(overview).toContain("For 1 of 2 actions only");
    expect(overview).toContain("Ready to use Not on this route");
    expect(overview).not.toContain("without approval");
  });

  test("a gap on both routes shows what is missing and what to do", () => {
    const draft = exampleDraft();
    const [, ownApp] = draft.capabilities[1].coverage;
    ownApp.status = "not-covered";
    ownApp.cause = "provider-rule";
    ownApp.reason.text = "Acme gives this permission to partners only.";
    ownApp.nextStep = "Apply to the partner program.";
    const text = readGuide(draft, ["read-notes", "export-team"]);
    expect(text).toContain("Can't export team data");
    expect(text).toContain("This route can't complete your integration");
    // Neither route is complete, so no switch is offered as the way out.
    expect(text).not.toContain("Switch to your own app");
    expect(text).toContain("What is not covered yet Export team data Not covered");
    expect(text).toContain("Next step: Use your own app");
    expect(text).toContain("Not rated It can't do everything you chose");
  });

  test("without managed OAuth there is one route and nothing to compare", () => {
    const text = readGuide(draftWithoutManagedOAuth(), ["read-notes"]);
    expect(text).toContain("Composio has no managed app for Acme Notes.");
    expect(text).toContain("Register my app");
    expect(text).not.toContain("Compare routes");
    expect(text).not.toContain("View this route");
  });

  test("conflicting permissions name the conflict and the ways out", () => {
    const draft = exampleDraft();
    draft.conflicts = ROUTES.map((route) => ({
      route,
      capabilities: ["read-notes", "export-team"],
      reason: {
        text: "Acme does not allow both on one token.",
        evidence: { label: "documented", refs: ["acme-docs"] },
      },
      resolutions: ["Create two connections."],
    }));
    draft.capabilities[1].coverage[0] = {
      ...draft.capabilities[0].coverage[0],
    };
    const text = readGuide(draft, ["read-notes", "export-team"]);
    expect(text).toContain("One connection can't do all of this together");
    expect(text).toContain("Acme does not allow both on one token.");
    expect(text).toContain("Create two connections.");
  });

  test("an unconfirmed route asks for a check instead of a start", () => {
    const draft = exampleDraft();
    for (const entry of draft.capabilities[0].coverage) {
      entry.status = "uncertain";
      entry.nextStep = "Ask Acme's support.";
    }
    const text = readGuide(draft, ["read-notes"]);
    expect(text).toContain("Check first");
    expect(text).toContain("0 of 1 confirmed.");
    expect(text).toContain("Not confirmed: read notes Ask Acme's support.");
    expect(text).toContain("What is not confirmed yet");
    expect(text).toContain("Ready to use Not confirmed");
    expect(text).toContain("If this route turns out to work");
    expect(text).toContain("Read notes Not confirmed");
    expect(text).toContain("Next step: Ask Acme's support.");
    expect(text).not.toContain("Start setup");
  });

  test("an audience that no route serves gets reasons instead of a plan", () => {
    const draft = exampleDraft();
    for (const scenario of draft.scenarios) {
      scenario.eligibility = {
        status: "not-eligible",
        reason: {
          text: "Acme allows test accounts only.",
          evidence: { label: "documented", refs: ["acme-docs"] },
        },
        nextStep: "Use a test account.",
      };
    }
    const text = readGuide(draft, ["read-notes"]);
    expect(text).toContain("No route is confirmed yet");
    expect(text).toContain("Acme allows test accounts only.");
    expect(text).toContain("Can't do what you chose");
    expect(text).not.toContain("Who does what");
    expect(
      readGuide(draft, ["read-notes"], "internal", null, "setup"),
    ).toContain("This route can't complete your integration");
  });

  test("says who does what, and never that the site does it", () => {
    const text = readGuide(
      exampleDraft(),
      ["read-notes"],
      "internal",
      "own-app",
    );
    expect(text).toContain("What your agent can do With access that you give it");
    expect(text).toContain("It can also prepare 1 thing for you");
    expect(text).toContain("What you need to do");
    expect(text).toContain("Create the app");
  });
});

describe("a missing ready-made tool", () => {
  function readWithProxy(
    endpoint: string | null,
    status: "covered" | "uncertain",
    tab: Tab,
  ) {
    const draft = exampleDraft();
    const [capability] = draft.capabilities;
    capability.action = {
      kind: "proxy",
      endpoint,
      evidence: { label: "documented", refs: ["acme-docs"] },
    };
    for (const entry of capability.coverage) {
      entry.status = status;
      if (status === "uncertain") {
        entry.cause = "missing-action";
        entry.nextStep = "Try the call through the proxy.";
      }
    }
    return readGuide(draft, ["read-notes"], "internal", null, tab);
  }

  test("a known endpoint is offered through the authenticated proxy", () => {
    const text = readWithProxy(
      "https://api.acme.com/notes",
      "covered",
      "requirements",
    );
    expect(text).toContain("Composio has no ready-made tool for this.");
    expect(text).toContain("https://api.acme.com/notes");
    expect(text).toContain("authenticated proxy");
    expect(text).toContain("extra work");
    const overview = readWithProxy(
      "https://api.acme.com/notes",
      "covered",
      "overview",
    );
    expect(overview).toContain("Composio's authenticated proxy: Read notes");
    expect(overview).toContain("Extra work");
    expect(overview).toContain("Check existing requests first.");
  });

  test("an unknown endpoint is uncertain, never impossible", () => {
    const text = readWithProxy(null, "uncertain", "overview");
    expect(text).toContain("authenticated proxy");
    expect(text).toContain("Not confirmed");
    expect(text).not.toMatch(/impossible|not supported/i);
  });
});

describe("the four answers", () => {
  const withUnknownApproval = (onlyIf?: string) => {
    const draft = exampleDraft();
    for (const scenario of draft.scenarios) {
      scenario.facts.internalWaitDays = unknownTime;
    }
    draft.steps.push({
      ...draft.steps[1],
      id: "ask-admin",
      title: "Ask your admin",
      phase: "approval",
      performer: "admin",
      onlyIf,
      approval: {
        kind: "installation",
        reviewer: "your team's admin",
        materials: [],
        meanwhile: null,
      },
      appliesTo: {
        routes: [...ROUTES],
        audiences: [...AUDIENCES],
        capabilities: [],
      },
    });
    return draft;
  };

  test("without approvals, the effort is the whole time", () => {
    const text = readGuide(exampleDraft(), ["read-notes"]);
    expect(text).toContain("Difficulty Easy");
    expect(text).toContain("Your effort 5–10 min");
    expect(text).toContain("Approval None");
    expect(text).toContain("Ready to use 5–10 min No waiting for others");
  });

  test("a required approval of unknown length stays unknown", () => {
    const draft = withUnknownApproval();
    const text = readGuide(draft, ["read-notes"]);
    expect(text).toContain("Approval Required");
    expect(text).toContain("Ready to use Depends on approval");
    expect(text).toContain("5–10 min of work, plus waiting");
    expect(text).toContain("Approval timeline unavailable");
    // The work alone never stands for the time until it is ready.
    expect(text).not.toContain("Ready to use 5–10 min");
    expect(text).not.toMatch(/\bnull\b|\bNaN\b|Infinity/);
    const details = readGuide(
      draft,
      ["read-notes"],
      "internal",
      null,
      "requirements",
    );
    expect(details).toContain("Not known in advance");
    expect(details).toContain("The provider publishes no time.");
  });

  test("a conditional approval is not presented as one for everybody", () => {
    const text = readGuide(withUnknownApproval("your team requires approval"), [
      "read-notes",
    ]);
    expect(text).toContain("Difficulty Easy setup An approval can add time");
    expect(text).toContain("Approval Conditional");
    expect(text).toContain("5–10 min without approval");
    expect(text).toContain("If your team requires approval");
  });

  test("a blocker that comes from the selection says so", () => {
    const text = readGuide(
      exampleDraft(),
      ["read-notes", "export-team"],
      "external",
    );
    expect(text).toContain("Main blocker Acme must review the app.");
    expect(text).toContain(
      "Why it applies to you You selected “Export team data”. Acme reviews apps that export team data.",
    );
    expect(text).toContain("Who can resolve it Acme Notes");
    expect(text).toContain("What to do Submit the review form.");
  });

  test("a route without a blocker says so", () => {
    expect(readGuide(exampleDraft(), ["read-notes"])).toContain(
      "No known blocker",
    );
  });
});

describe("the evidence", () => {
  test("the answer says how much of the route we tried", () => {
    expect(readGuide(exampleDraft(), ["read-notes"])).toContain(
      "Not tested yet",
    );

    const draft = exampleDraft();
    draft.metadata.origin = "curated";
    draft.attempts.push({
      id: "acme-run",
      date: "2026-12-24",
      summary: "We connected one account.",
      agentDid: [],
      humanDid: ["Gave consent"],
      outcome: "It worked.",
      providerReviewAttempted: false,
    });
    draft.capabilities[0].coverage[1].reason = {
      text: "We read notes through our own app.",
      evidence: { label: "tested", refs: ["acme-run"] },
    };
    const readOwnApp = (capabilities: string[]) =>
      readGuide(draft, capabilities, "internal", "own-app");
    expect(readOwnApp(["read-notes"])).toMatch(/\bTested(?!,)/);
    expect(readOwnApp(["read-notes", "export-team"])).toContain(
      "1 of 2 actions tested",
    );

    for (const scenario of draft.scenarios) {
      scenario.facts.externalWaitDays = unknownTime;
    }
    expect(readOwnApp(["read-notes"])).toContain(
      "Tested, except the review",
    );
  });

  test("a guide without attempts says that it was only researched", () => {
    expect(
      readGuide(exampleDraft(), ["read-notes"], "internal", null, "sources"),
    ).toContain("This guide is researched, not attempted.");
  });

  test("the gaps of a partial guide are visible", () => {
    const draft = exampleDraft();
    draft.metadata.quality = "partial";
    draft.metadata.warnings = ["We found no page about refresh tokens."];
    const text = readGuide(draft, ["read-notes"]);
    expect(text).toContain("This guide has gaps");
    expect(text).toContain("We found no page about refresh tokens.");
  });
});

describe("a gap in the selection", () => {
  test("comes before the approval of an administrator", () => {
    const gmail = curatedGuides.find(({ app }) => app.id === "gmail");
    if (!gmail) throw new Error("No guide");
    const text = readFinishedGuide(gmail, ["read-emails"], "internal", "managed", "overview");
    expect(text).toMatch(/Main blocker Not confirmed: read and search emails.*After that/);
  });

  test("marks its permission, and keeps defaults apart from needs", () => {
    const gmail = curatedGuides.find(({ app }) => app.id === "gmail");
    if (!gmail) throw new Error("No guide");
    const read = (view: Route) =>
      readFinishedGuide(gmail, ["read-emails"], "personal", view, "requirements");
    expect(read("managed")).toContain("Not confirmed on this route");
    expect(read("managed")).toContain("What Composio's app asks for by default");
    expect(read("managed")).toContain("https://www.googleapis.com/auth/gmail.readonly");
    expect(read("own-app")).not.toContain("Not confirmed on this route");
    expect(read("own-app")).not.toContain("by default This can be more");
  });
});

describe("Configure", () => {
  function readForm(problems: SelectionProblem[]) {
    const guide = finalizeGuide(exampleDraft());
    return toText(
      renderToStaticMarkup(
        <GuideProvider guide={guide}>
          <Configure
            initial={{ capabilities: ["read-notes"], audience: null }}
            problems={problems}
            onReady={nothing}
          />
        </GuideProvider>,
      ),
    );
  }

  test("asks for capabilities and audience, and for nothing else", () => {
    const text = readForm([]);
    expect(text).toContain("What should your agent do?");
    expect(text).toContain("notes:read, profile");
    expect(text).toContain("Who will use it? Only me");
    expect(text).toContain("View integration plan");
    expect(text).not.toContain("This link needs a small correction");
  });

  test("a broken link explains what to correct", () => {
    const text = readForm(["unknown-capability", "unknown-audience"]);
    expect(text).toContain("This link needs a small correction");
    expect(text).toContain("something that this guide does not cover");
  });
});

describe.each(curatedGuides.map((guide) => [guide.app.name, guide] as const))(
  "every selection of the %s guide",
  (_, guide) => {
    const ids = guide.capabilities.map((capability) => capability.id);
    const subsets = Array.from({ length: 2 ** ids.length - 1 }, (_, index) =>
      ids.filter((_, position) => (index + 1) & (1 << position)),
    );
    const cases = subsets.flatMap((capabilities) =>
      AUDIENCES.flatMap((audience) =>
        ROUTES.filter((route) =>
          guide.scenarios.some((scenario) => scenario.route === route),
        ).map((view) => ({ capabilities, audience, view })),
      ),
    );

    const headings: Record<Tab, string[]> = {
      overview: [
        "Difficulty",
        "Your effort",
        "Approval",
        "Ready to use",
        "Requirements and blockers",
        "What your agent can do",
        "What you need to do",
      ],
      setup: ["Set it up", "Check that it works", "Done, next step"],
      requirements: [
        "What it covers",
        "Permissions",
        "Before you start",
        "Approvals and time",
      ],
      troubleshooting: ["Who can resolve it"],
      sources: ["What we tested", "What we have not checked"],
    };

    test.each(cases)("$capabilities for $audience, $view", (item) => {
      for (const tab of TABS) {
        const text = readFinishedGuide(
          guide,
          item.capabilities,
          item.audience,
          item.view,
          tab,
        );
        const isPossible =
          coverRoute(guide, item.view, item).status !== "none";
        // A route that covers nothing shows why, and no plan.
        const expected = isPossible
          ? headings[tab]
          : {
              ...headings,
              overview: [
                "This route can't complete your integration",
                "What is not covered yet",
                "Next step",
              ],
              setup: ["This route can't complete your integration", "Next step"],
              requirements: ["What it covers", "Not covered"],
            }[tab];
        for (const heading of expected) expect(text).toContain(heading);
        if (tab === "overview" && isPossible) {
          expect(text).toMatch(/Main blocker|No known blocker/);
        }
        // Neither broken values nor internal terms reach the reader.
        expect(text).not.toMatch(
          /undefined|\bnull\b|\bNaN\b|\[object|unassessed|not-rated|\bscore|hard-blocker|: Open\b/,
        );
      }
    });

    test("has short labels for the dashboard", () => {
      const blockers = guide.scenarios.flatMap(({ facts, exceptions }) =>
        [facts, ...exceptions.map((item) => item.facts)].flatMap(
          ({ primaryBlocker }) => primaryBlocker ?? [],
        ),
      );
      for (const { label } of [...blockers, ...guide.prerequisites]) {
        expect(label).toBeTruthy();
      }
    });
  },
);
