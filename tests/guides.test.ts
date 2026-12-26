import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { assess } from "@/lib/assessment";
import { curatedGuides } from "@/lib/guides";
import { findApp } from "@/lib/match";
import { coverRoute, recommendRoute } from "@/lib/route";
import { AUDIENCES, type Guide, ROUTES } from "@/lib/schema";
import { describeRoute, getAdvice, getApprovals } from "@/lib/summary";
import { describeDifficulty, isDecidedByYou, lowerFirst } from "@/lib/wording";
import {
  guideLink,
  isApplicable,
  parseSelection,
  type Selection,
} from "@/lib/selection";

/** Every selection that a developer can make in this guide. */
function allSelections(guide: Guide): Selection[] {
  const subsets = guide.capabilities.reduce<string[][]>(
    (sets, { id }) => [...sets, ...sets.map((set) => [...set, id])],
    [[]],
  );
  return AUDIENCES.flatMap((audience) =>
    subsets
      .filter((capabilities) => capabilities.length > 0)
      .map((capabilities) => ({ capabilities, audience })),
  );
}

function getGuide(id: string): Guide {
  const guide = curatedGuides.find((item) => item.app.id === id);
  if (!guide) throw new Error(`No guide: ${id}`);
  return guide;
}

test("every guide file is in the library", () => {
  const files = readdirSync("guides").map((name) => name.replace(".json", ""));
  expect(curatedGuides.map((guide) => guide.app.id).sort()).toEqual(
    files.sort(),
  );
});

describe.each(curatedGuides.map((guide) => [guide.app.name, guide] as const))(
  "%s guide",
  (_, guide) => {
    const file = readFileSync(`guides/${guide.app.id}.json`, "utf8");

    test.each(allSelections(guide).map((item) => [guideLink(guide, item), item]))(
      "%s",
      (link, selection) => {
        // A shared link opens the same selection.
        const params = Object.fromEntries(
          new URL(link, "https://example.com").searchParams,
        );
        expect(parseSelection(params, guide)).toEqual({
          status: "ready",
          selection,
        });

        expect(recommendRoute(guide, selection).recommended).not.toBeNull();

        for (const route of ROUTES) {
          const assessment = assess(guide, route, selection);
          if (!assessment) {
            expect(guide.composio.managedOAuth.status).toBe("unavailable");
            continue;
          }
          expect(assessment).toMatchObject({ route, audience: selection.audience });
          const phases = guide.steps
            .filter((step) => isApplicable(step.appliesTo, route, selection))
            .map((step) => step.phase);
          expect(new Set(phases)).toEqual(
            new Set(["setup", "approval", "validation"]),
          );
        }
      },
    );

    test("each capability has its own check", () => {
      const checked = guide.steps
        .filter((step) => step.phase === "validation")
        .flatMap((step) => step.appliesTo.capabilities);
      expect(new Set(checked)).toEqual(
        new Set(guide.capabilities.map((capability) => capability.id)),
      );
    });

    test("no wait for an approval is an estimate", () => {
      const waits = guide.scenarios.flatMap(({ facts }) => [
        facts.internalWaitDays.label,
        facts.externalWaitDays.label,
      ]);
      expect(waits).not.toContain("estimated");
    });

    test("tells a developer who decides whenever a wait is unknown", () => {
      for (const selection of allSelections(guide)) {
        for (const route of ROUTES) {
          const assessment = assess(guide, route, selection);
          if (!assessment || assessment.rating === "not-rated") continue;
          const difficulty = describeDifficulty(guide, assessment);
          expect(difficulty).not.toMatch(/open|unassessed|too much is unknown/i);
          for (const wait of ["internalWaitDays", "externalWaitDays"] as const) {
            if (assessment.facts[wait].max !== null) continue;
            expect(difficulty).toContain("depends on");
            expect(assessment.facts.primaryBlocker?.nextStep).toBeTruthy();
          }
        }
      }
    });

    test("every source is used", () => {
      const refs = [...file.matchAll(/"refs": \[([^\]]*)\]/g)].join();
      const unused = guide.sources.filter(({ id }) => !refs.includes(`"${id}"`));
      expect(unused).toEqual([]);
    });

    test("holds no credentials, addresses or workspace names", () => {
      const privateData =
        /xox[a-z]-|xapp-|sk-ant-|gh[a-z]_\w{10}|shp[a-z]{2}_|AIza|\bac_\w{6}|\bca_\w{6}|[\w.]+@[\w-]+\.\w+|[\w-]+\.(?:slack|myshopify)\.com/g;
      const publicSites = ["api.slack.com"];
      const found = file.match(privateData) ?? [];
      expect(found.filter((text) => !publicSites.includes(text))).toEqual([]);
    });
  },
);

describe("Slack", () => {
  const guide = getGuide("slack");

  test("waits for the owner's review before it counts as verified", () => {
    expect(guide.metadata.verification).toBe("unverified");
  });

  test("maps each capability to user scopes only", () => {
    const scopes = guide.capabilities.map((item) => [item.id, item.scopes]);
    expect(Object.fromEntries(scopes)).toEqual({
      "read-channels": [
        { id: "channels:read", identity: "user" },
        { id: "channels:history", identity: "user" },
      ],
      "send-messages": [{ id: "chat:write", identity: "user" }],
      "create-canvases": [{ id: "canvases:write", identity: "user" }],
    });
  });

  test("claims as tested only what the recorded run covered", () => {
    // We listed channels, but did not read or write anything.
    const claims = guide.capabilities.flatMap((item) =>
      item.coverage.map((entry) => entry.reason.evidence.label),
    );
    expect(claims).not.toContain("tested");
    const testedChecks = guide.steps
      .filter((step) => step.phase === "validation")
      .filter((step) => step.evidence.label === "tested")
      .map((step) => step.id);
    expect(testedChecks).toEqual(["test-list-channels", "confirm-access"]);
    // Composio's managed apps were never tried.
    const managedClaims = [
      ...guide.steps.map((step) => [step.appliesTo, step.evidence] as const),
      ...guide.blockers.map((item) => [item.appliesTo, item.evidence] as const),
      ...guide.prerequisites.map(
        (item) => [item.appliesTo, item.requirement.evidence] as const,
      ),
    ].filter(([appliesTo]) => appliesTo.routes.includes("managed"));
    expect(managedClaims.map(([, { label }]) => label)).not.toContain("tested");
    for (const { route, eligibility } of guide.scenarios) {
      if (route !== "managed") continue;
      expect(eligibility.reason.evidence.label).not.toBe("tested");
    }
  });

  test.each(allSelections(guide).map((item) => [guideLink(guide, item), item]))(
    "%s: canvases need an own app, and everything else works with managed OAuth",
    (_, selection) => {
      const ownApp = coverRoute(guide, "own-app", selection);
      expect(ownApp.status).toBe("full");
      const needsCanvases = selection.capabilities.includes("create-canvases");
      const { recommended, needOwnApp } = recommendRoute(guide, selection);
      expect([recommended, needOwnApp]).toEqual(
        needsCanvases ? ["own-app", "yes"] : ["managed", "no"],
      );
    },
  );

  test("the managed steps use Standard, never Legacy", () => {
    const create = guide.steps.find(({ id }) => id === "create-managed-config");
    expect(create?.action).toContain("Set Managed App to Standard");
    expect(create?.action).not.toContain("Legacy");
  });

  test.each(ROUTES)("%s: only a team or customers may need approval", (route) => {
    for (const audience of AUDIENCES) {
      const selection: Selection = { capabilities: ["send-messages"], audience };
      const facts = assess(guide, route, selection)?.facts;
      const approvals = guide.steps.filter(
        (step) =>
          step.performer === "admin" &&
          isApplicable(step.appliesTo, route, selection),
      );
      if (audience === "personal") {
        expect(facts?.internalWaitDays.max).toBe(0);
        expect(facts?.primaryBlocker).toBeNull();
        expect(approvals).toEqual([]);
      } else {
        expect(facts?.internalWaitDays).toMatchObject({ max: null, label: "unknown" });
        expect(approvals).toHaveLength(1);
      }
    }
  });

  test("names the methods and the date wherever it explains the message limit", () => {
    const [messages] = guide.capabilities;
    const ownApp = messages.coverage.find(({ route }) => route === "own-app");
    const rule = messages.prerequisites.map(({ text }) => text).join(" ");
    const blocker = guide.blockers.find(
      ({ id }) => id === "unlisted-history-limit",
    );
    for (const text of [ownApp?.reason.text, rule, blocker?.nextStep]) {
      expect(text).toContain("after 29 May 2025");
    }
    expect(rule).toMatch(/conversations\.history and conversations\.replies/);
    expect(rule).toMatch(/before that date.*in the organization that created.*Marketplace apps keep/);
  });

  test("gives no upper limit for Slack's review", () => {
    for (const { route, audience, facts } of guide.scenarios) {
      const isReviewed = route === "own-app" && audience === "external";
      expect(facts.externalWaitDays.max).toBe(isReviewed ? null : 0);
    }
  });

  test("rates each route and audience separately", () => {
    const ratings = guide.scenarios.map(({ route, audience, result }) => [
      `${route}/${audience}`,
      result.rating,
    ]);
    // Rated with every action. Managed OAuth does not cover canvases, and an
    // unknown wait for a workspace owner leaves the rating open.
    expect(Object.fromEntries(ratings)).toEqual({
      "managed/personal": "not-rated",
      "managed/internal": "not-rated",
      "managed/external": "not-rated",
      "own-app/personal": "easy",
      "own-app/internal": "unassessed",
      "own-app/external": "moderate-to-high",
    });
  });

  test("Slackbot is a different product", () => {
    expect(findApp("https://slack.com/apps", curatedGuides.map((g) => g.app))).toEqual({
      status: "match",
      id: "slack",
    });
    expect(findApp("Slackbot", [guide.app]).status).toBe("miss");
  });
});

describe("GitHub", () => {
  const guide = getGuide("github");
  const choose = (...capabilities: string[]): Selection => ({
    capabilities,
    audience: "internal",
  });

  test("waits for the owner's review before it counts as verified", () => {
    expect(guide.metadata.verification).toBe("unverified");
  });

  test("maps each capability to its scopes", () => {
    const scopes = guide.capabilities.map((item) => [
      item.id,
      item.scopes.map(({ id }) => id),
    ]);
    expect(Object.fromEntries(scopes)).toEqual({
      "code-and-issues": ["repo"],
      "edit-workflows": ["repo", "workflow"],
      "see-teams": ["read:org"],
    });
  });

  test.each(allSelections(guide).map((item) => [guideLink(guide, item), item]))(
    "%s: only teams leave managed OAuth unconfirmed",
    (_, selection) => {
      const recommendation = recommendRoute(guide, selection);
      const { recommended, needOwnApp, ownApp } = recommendation;
      expect(ownApp.status).toBe("full");
      const needsTeams = selection.capabilities.includes("see-teams");
      expect([recommended, needOwnApp]).toEqual(
        needsTeams ? ["own-app", "unsure"] : ["managed", "no"],
      );
      // Both cases have a confirmed route, so nobody has to stop and check.
      expect(getAdvice(guide, recommendation).isConfirmed).toBe(true);
    },
  );

  test("does not claim that managed OAuth can't read teams", () => {
    const recommendation = recommendRoute(guide, choose("see-teams"));
    const { title, text } = getAdvice(guide, recommendation);
    expect(title).toBe("Register your own GitHub app");
    expect(text).toContain("may work too");
    expect(text).not.toContain("can't");
  });

  test("keeps names intact inside a sentence", () => {
    const text = describeRoute(
      guide,
      recommendRoute(guide, choose("see-teams", "edit-workflows")),
      "managed",
    );
    expect(text).toBe("Not confirmed: see teams in an organization.");
    expect(lowerFirst("Edit GitHub Actions")).toBe("edit GitHub Actions");
  });

  test("claims as tested only what the recorded run covered", () => {
    const tested = guide.steps
      .filter((step) => step.evidence.label === "tested")
      .map((step) => step.id);
    expect(tested).toEqual([
      "start-auth-config",
      "register-app",
      "check-identity",
      "check-granted",
    ]);
    for (const { coverage } of guide.capabilities) {
      for (const { reason } of coverage) {
        expect(reason.evidence.label).not.toBe("tested");
      }
    }
  });

  test("tells people to compare the granted access, without naming a cause", () => {
    for (const route of ROUTES) {
      const checks = guide.steps.filter(
        (step) =>
          step.id.startsWith("check-granted") &&
          isApplicable(step.appliesTo, route, choose("code-and-issues")),
      );
      expect(checks).toHaveLength(1);
      expect(checks[0].location.url).toBe("https://github.com/settings/applications");
    }
    const scopes = guide.steps.find(({ id }) => id === "set-scopes");
    expect(scopes?.action).toContain("Never leave the list empty");
    expect(scopes?.check).toContain("We don't know why");
  });

  test.each(ROUTES)("%s: GitHub has no review, but an organization may", (route) => {
    for (const audience of AUDIENCES) {
      const selection = { ...choose("code-and-issues"), audience };
      const facts = assess(guide, route, selection)?.facts;
      expect(facts?.externalWaitDays.max).toBe(0);
      expect(facts?.internalWaitDays.max).toBe(audience === "personal" ? 0 : null);
      const approvals = guide.steps.filter(
        (step) =>
          step.performer === "admin" &&
          isApplicable(step.appliesTo, route, selection),
      );
      expect(approvals).toHaveLength(audience === "personal" ? 0 : 1);
    }
  });
});

/** The steps of the own-app route that a developer sees for a selection. */
function listOwnAppSteps(guide: Guide, selection: Selection): string[] {
  return guide.steps
    .filter((step) => isApplicable(step.appliesTo, "own-app", selection))
    .map((step) => step.id);
}

describe("Gmail", () => {
  const guide = getGuide("gmail");
  const select = (capability: string, audience: Selection["audience"]) => ({
    capabilities: [capability],
    audience,
  });

  test("waits for the owner's review before it counts as verified", () => {
    expect(guide.metadata.verification).toBe("unverified");
  });

  test("maps each capability to the narrowest scope for it", () => {
    expect(
      guide.capabilities.map(({ id, scopes }) => [id, ...scopes.map((s) => s.id)]),
    ).toEqual([
      ["read-emails", "https://www.googleapis.com/auth/gmail.readonly"],
      ["send-emails", "https://www.googleapis.com/auth/gmail.send"],
      ["find-contacts", "https://www.googleapis.com/auth/contacts.readonly"],
    ]);
  });

  test("only customers bring Google's verification into the own-app route", () => {
    for (const { id } of guide.capabilities) {
      for (const audience of AUDIENCES) {
        const steps = listOwnAppSteps(guide, select(id, audience));
        expect(steps.includes("submit-verification")).toBe(
          audience === "external",
        );
      }
    }
  });

  test("only reading for customers needs the security assessment", () => {
    for (const { id } of guide.capabilities) {
      for (const audience of AUDIENCES) {
        const steps = listOwnAppSteps(guide, select(id, audience));
        expect(steps.includes("security-assessment")).toBe(
          audience === "external" && id === "read-emails",
        );
      }
    }
  });

  test("gives no upper limit for Google's verification", () => {
    for (const { id } of guide.capabilities) {
      const facts = assess(guide, "own-app", select(id, "external"))?.facts;
      expect(facts?.externalWaitDays.max).toBeNull();
    }
  });

  test("claims no tested sending, and no tested managed route", () => {
    const tested = guide.steps.filter(
      ({ evidence }) => evidence.label === "tested",
    );
    expect(tested.length).toBeGreaterThan(0);
    for (const step of tested) {
      expect(isApplicable(step.appliesTo, "own-app", select("read-emails", "personal")))
        .toBe(true);
    }
    for (const { coverage } of guide.capabilities) {
      for (const { reason } of coverage) {
        expect(reason.evidence.label).not.toBe("tested");
      }
    }
  });
});

/** What the evidence allows. A change here needs a new source. */
test("the recommendations of all curated guides", () => {
  const count = (id: string) => {
    const answers: Record<string, number> = {};
    for (const selection of allSelections(getGuide(id))) {
      const { recommended, needOwnApp } = recommendRoute(getGuide(id), selection);
      const answer = `${recommended}, own app: ${needOwnApp}`;
      answers[answer] = (answers[answer] ?? 0) + 1;
    }
    return answers;
  };
  expect(count("slack")).toEqual({
    "managed, own app: no": 9,
    "own-app, own app: yes": 12,
  });
  expect(count("github")).toEqual({
    "managed, own app: no": 9,
    "own-app, own app: unsure": 12,
  });
  // Composio's list of default scopes is no list of what Google approved.
  expect(count("gmail")).toEqual({ "own-app, own app: unsure": 21 });
  expect(count("shopify")).toEqual({ "own-app, own app: yes": 21 });
});

test("no curated route rests on a conclusion or an open question", () => {
  for (const { app, capabilities, scenarios } of curatedGuides) {
    const decisive = [
      ...capabilities.flatMap(({ coverage }) =>
        coverage.filter(({ status }) => status !== "uncertain"),
      ),
      ...scenarios
        .map(({ eligibility }) => eligibility)
        .filter(({ status }) => status !== "uncertain"),
    ];
    for (const { reason } of decisive) {
      expect(["documented", "tested"], `${app.name}: ${reason.text}`).toContain(
        reason.evidence.label,
      );
    }
  }
});

test("each curated guide names only its own app in commands and defaults", () => {
  for (const guide of curatedGuides) {
    const others = curatedGuides.filter((item) => item !== guide);
    const text = JSON.stringify(guide.steps);
    for (const { app } of others) {
      expect(text).not.toContain(`authorize(\\"${app.id}\\")`);
      expect(text).not.toContain(`default ${app.name} app`);
    }
  }
});

test("the interface knows who takes each decision in the curated guides", () => {
  const decidedByYou = curatedGuides.flatMap((guide) =>
    guide.steps.filter(isDecidedByYou).map(({ id }) => `${guide.app.id}/${id}`),
  );
  expect(decidedByYou.sort()).toEqual(
    [
      "github/connect-account",
      "github/connect-managed-account",
      "gmail/connect-account",
      "gmail/connect-managed-account",
      "gmail/publish-app",
      "gmail/publish-for-yourself",
      "shopify/connect-store",
      "slack/activate-distribution",
      "slack/check-marketplace-fit",
      "slack/connect-account",
    ].sort(),
  );
});

describe("Shopify", () => {
  const guide = getGuide("shopify");

  test("waits for the owner's review before it counts as verified", () => {
    expect(guide.metadata.verification).toBe("unverified");
  });

  test("maps each capability to its scope", () => {
    expect(
      guide.capabilities.map(({ id, scopes }) => [id, ...scopes.map((s) => s.id)]),
    ).toEqual([
      ["read-products", "read_products"],
      ["edit-products", "write_products"],
      ["read-orders", "read_orders"],
    ]);
  });

  test.each(allSelections(guide).map((item) => [guideLink(guide, item), item]))(
    "%s: always needs an own app, and rates no managed route",
    (_, selection) => {
      const { recommended, needOwnApp, managed } = recommendRoute(guide, selection);
      expect([recommended, needOwnApp, managed.status]).toEqual([
        "own-app",
        "yes",
        "none",
      ]);
      expect(assess(guide, "managed", selection)).toBeNull();
      // Only an app for other people's stores goes through Shopify's review.
      const wait = assess(guide, "own-app", selection)?.facts.externalWaitDays;
      expect(wait?.max).toBe(selection.audience === "external" ? null : 0);
    },
  );

  test("reading orders adds work that products don't need", () => {
    const count = (capability: string) =>
      listOwnAppSteps(guide, { capabilities: [capability], audience: "internal" })
        .length;
    expect(count("read-orders")).toBeGreaterThan(count("read-products"));
  });

  test.each([["read-orders"], ["read-products", "read-orders"], ["read-products"]])(
    "customers: covers one merchant as well as many (%s, %s)",
    (...capabilities) => {
      const selection = {
        capabilities: capabilities.filter(Boolean),
        audience: "external" as const,
      };
      const assessment = assess(guide, "own-app", selection);
      if (!assessment) throw new Error("No assessment");
      // One merchant needs neither the review nor half a day of work.
      expect(assessment.facts.activeWorkMinutes.min).toBeLessThan(60);
      expect(assessment.facts.primaryBlocker?.label).toMatch(
        /^If you serve many merchants/,
      );
      const { internal, external } = getApprovals(guide, assessment);
      expect([internal.state, external.state]).toEqual(["required", "conditional"]);
      expect(assessment.scores.approval).toEqual({ low: 2, high: 4 });
      expect(assessment.rating).toBe("moderate-to-high");
    },
  );

  test("gives no upper limit for Shopify's review", () => {
    const facts = assess(guide, "own-app", {
      capabilities: ["read-products"],
      audience: "external",
    })?.facts;
    expect(facts?.externalWaitDays.max).toBeNull();
  });
});
