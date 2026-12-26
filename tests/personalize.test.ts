import { describe, expect, test } from "vitest";
import { assess, finalizeGuide, rankBlockers } from "@/lib/assessment";
import { suggestApps } from "@/lib/match";
import { getFirstView, recommendRoute } from "@/lib/route";
import type { Blocker } from "@/lib/schema";
import {
  guideLink,
  parseTab,
  parseView,
  personalize,
  TABS,
} from "@/lib/selection";
import { splitCode } from "@/lib/wording";
import { days, exampleDraft, unknownTime } from "./fixtures/example-guide";

const draft = exampleDraft();
const guide = finalizeGuide(draft);

describe("rankBlockers", () => {
  const blocker = (
    summary: string,
    category: Blocker["category"],
    time = unknownTime,
    unit: Blocker["timeImpact"]["unit"] = "business-days",
  ): Blocker => ({
    summary,
    category,
    timeImpact: { ...time, unit },
    resolvedBy: "you",
    nextStep: "Do something.",
    evidence: { label: "documented", refs: ["acme-docs"] },
  });
  /** Ranks in both orders. The result must not depend on the order. */
  const rank = (...items: [Blocker, boolean][]) => {
    const candidates = items.map(([item, isSpecific]) => ({
      blocker: item,
      isSpecific,
    }));
    const summaries = rankBlockers(candidates).map((item) => item.summary);
    expect(
      rankBlockers(candidates.toReversed()).map((item) => item.summary),
    ).toEqual(summaries);
    return summaries;
  };

  test("the category comes before the time", () => {
    expect(
      rank(
        [blocker("technical", "technical-prerequisite", days(30, 40)), true],
        [blocker("internal", "internal-approval", days(1, 2)), false],
        [blocker("external", "external-approval"), false],
        [blocker("hard", "hard-blocker"), false],
      ),
    ).toEqual(["hard", "external", "internal", "technical"]);
  });

  test("within a category, the greatest known impact comes first", () => {
    expect(
      rank(
        [blocker("unknown", "external-approval"), true],
        [blocker("short", "external-approval", days(1, 2)), true],
        [blocker("long", "external-approval", days(5, 10)), false],
      ),
    ).toEqual(["long", "short", "unknown"]);
  });

  test("working time and waiting time are compared in the same unit", () => {
    expect(
      rank(
        [
          blocker(
            "one hour",
            "technical-prerequisite",
            days(60, 60),
            "working-minutes",
          ),
          false,
        ],
        [blocker("one day", "technical-prerequisite", days(1, 1)), false],
      ),
    ).toEqual(["one day", "one hour"]);
  });

  test("on a tie, the selected capability says more than a general rule", () => {
    expect(
      rank(
        [blocker("a general rule", "internal-approval"), false],
        [blocker("your selection", "internal-approval"), true],
      ),
    ).toEqual(["your selection", "a general rule"]);
  });

  test("the order of the selection does not change the assessment", () => {
    const read = (capabilities: string[]) =>
      assess(draft, "own-app", { capabilities, audience: "external" })?.facts
        .primaryBlocker;
    expect(read(["export-team", "read-notes"])).toEqual(
      read(["read-notes", "export-team"]),
    );
    expect(read(["export-team"])?.summary).toBe("Acme must review the app.");
  });

  test("a hard blocker that applies to the selection leads", () => {
    const blocked = exampleDraft();
    blocked.blockers.push({
      ...blocker("Acme closed its API to new apps.", "hard-blocker"),
      id: "closed",
      appliesTo: {
        routes: ["own-app"],
        audiences: ["external"],
        capabilities: [],
      },
    });
    const assessment = assess(blocked, "own-app", {
      capabilities: ["export-team"],
      audience: "external",
    });
    expect(assessment?.facts.primaryBlocker?.summary).toMatch(/closed/);
    expect(assessment?.otherBlockers.map((item) => item.summary)).toEqual([
      "Acme must review the app.",
    ]);
    const other = assess(blocked, "own-app", {
      capabilities: ["export-team"],
      audience: "personal",
    });
    expect(other?.facts.primaryBlocker).toBeNull();
  });
});

describe("the route in a link", () => {
  const selection = {
    capabilities: ["read-notes"],
    audience: "internal" as const,
  };
  const open = (link: string) =>
    parseView(
      Object.fromEntries(new URL(link, "https://example.com").searchParams),
      guide,
    );

  test("a link opens the same route again", () => {
    for (const route of ["managed", "own-app"] as const) {
      expect(open(guideLink(guide, selection, route))).toBe(route);
    }
  });

  test("a link without a usable route opens the default", () => {
    expect(open(guideLink(guide, selection))).toBeNull();
    expect(open("/acme?route=other")).toBeNull();
    expect(parseView({ route: ["managed", "own-app"] }, guide)).toBeNull();
  });

  test("a route that the app does not have is ignored", () => {
    const withoutManaged = {
      ...guide,
      scenarios: guide.scenarios.filter((item) => item.route === "own-app"),
    };
    expect(parseView({ route: "managed" }, withoutManaged)).toBeNull();
  });
});

describe("the page in a link", () => {
  test.each(TABS)("%s survives sharing", (tab) => {
    const link = guideLink(
      guide,
      { capabilities: ["read-notes"], audience: "internal" },
      "own-app",
      tab,
    );
    const params = Object.fromEntries(new URL(link, "https://x.dev").searchParams);
    expect(parseTab(params)).toBe(tab);
    expect(parseView(params, guide)).toBe("own-app");
  });

  test("anything unusable opens the overview", () => {
    expect(parseTab({})).toBe("overview");
    expect(parseTab({ tab: "admin" })).toBe("overview");
    expect(parseTab({ tab: ["setup", "sources"] })).toBe("overview");
  });
});

describe("getFirstView", () => {
  test("the recommended route opens first", () => {
    const recommendation = recommendRoute(draft, {
      capabilities: ["read-notes"],
      audience: "internal",
    });
    expect(recommendation.recommended).toBe("managed");
    expect(getFirstView(recommendation)).toBe("managed");
  });

  test("also when only an own app covers everything", () => {
    const recommendation = recommendRoute(draft, {
      capabilities: ["read-notes", "export-team"],
      audience: "internal",
    });
    expect(getFirstView(recommendation)).toBe("own-app");
  });

  test("and the own app when no route is possible", () => {
    const nothingWorks = exampleDraft();
    for (const entry of nothingWorks.capabilities[0].coverage) {
      entry.status = "not-covered";
    }
    const recommendation = recommendRoute(nothingWorks, {
      capabilities: ["read-notes"],
      audience: "internal",
    });
    expect(recommendation.recommended).toBeNull();
    expect(getFirstView(recommendation)).toBe("own-app");
  });
});

describe("personalize", () => {
  test("keeps the steps of the selection and numbers them in order", () => {
    const { stages, firstStep } = personalize(guide, "own-app", {
      capabilities: ["export-team"],
      audience: "external",
    });
    expect(firstStep?.id).toBe("create-app");
    expect(
      stages.map(({ phase, steps }) => [phase, steps.map((s) => s.number)]),
    ).toEqual([
      ["setup", [1]],
      ["approval", [2]],
    ]);
  });

  test("leaves out stages that do not apply", () => {
    const { stages } = personalize(guide, "own-app", {
      capabilities: ["read-notes"],
      audience: "external",
    });
    expect(stages.map((stage) => stage.phase)).toEqual(["setup"]);
  });

  test("a route without instructions has no first step", () => {
    const { firstStep, stages } = personalize(guide, "managed", {
      capabilities: ["read-notes"],
      audience: "personal",
    });
    expect(firstStep).toBeNull();
    expect(stages).toEqual([]);
  });
});

describe("suggestApps", () => {
  const library = [
    {
      id: "acme",
      name: "Acme Notes",
      aliases: ["Jotter"],
      domains: ["acme.com"],
    },
    { id: "macme", name: "Macme", aliases: [], domains: ["macme.io"] },
  ];

  test.each([
    ["", []],
    ["   ", []],
    ["ac", ["acme"]],
    ["acme", ["acme", "macme"]],
    ["jot", ["acme"]],
    ["ACME.com", ["acme"]],
    ["zzz", []],
  ])("“%s” suggests %o", (input, ids) => {
    expect(suggestApps(input, library)).toEqual(ids);
  });
});

test("splitCode marks scopes and tool names, and keeps the text intact", () => {
  const text = "Add notes:read, then call ACME_READ_NOTES. Click Save: done.";
  const parts = splitCode(text);
  expect(parts.map((part) => part.text).join("")).toBe(text);
  expect(parts.filter((part) => part.isCode).map((part) => part.text)).toEqual(
    ["notes:read", "ACME_READ_NOTES"],
  );
});
