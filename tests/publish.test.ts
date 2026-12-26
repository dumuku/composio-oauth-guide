import { describe, expect, test } from "vitest";
import { createSampleGuide } from "@/dev/simulation/guide";
import {
  ACCESS_REMINDER,
  createAppId,
  prepareGuide,
  type PublishResult,
} from "@/lib/publish";
import type { ComposioFacts } from "@/lib/research/composio";
import { readOutput } from "@/lib/research/output";
import { recommendRoute } from "@/lib/route";
import { type Guide, type GuideDraft, guideSchema } from "@/lib/schema";
import { createMemoryStore } from "@/lib/store/memory";
import { getApprovals, getMetrics } from "@/lib/summary";
import { assess } from "@/lib/assessment";
import type { Page } from "@/lib/research/researcher";

const app = { id: "sample-notes", name: "Sample Notes", domain: "notes.example" };
const facts: ComposioFacts = {
  toolkit: "available",
  managedOAuth: "available",
  slug: "SAMPLE_NOTES",
  authTypes: ["OAUTH2"],
  tools: ["LIST_NOTES", "CREATE_NOTE", "LIST_MEMBERS"].map(
    (tool) => `SAMPLE_NOTES_${tool}`,
  ),
  text: "",
  sourceUrls: ["https://docs.composio.dev/toolkits/sample_notes"],
};
const pages: Page[] = ["oauth", "scopes", "review"].map((path) => ({
  url: `https://developers.notes.example/${path}`,
  title: path,
  via: "read",
}));

function publish(
  change: (draft: GuideDraft) => void = () => {},
  seen = pages,
): PublishResult {
  const guide = createSampleGuide({
    ...app,
    slug: "SAMPLE_NOTES",
    hasManagedOAuth: true,
  });
  const output = readOutput(
    JSON.stringify({ outcome: "guide", explanation: "Yes.", guide }),
    "2026-12-25",
  );
  if (output.outcome !== "guide") throw new Error("The example is broken");
  change(output.draft);
  return prepareGuide({ draft: output.draft, app, pages: seen, facts });
}

function getGuide(result: PublishResult): Guide {
  if (!result.isUsable) throw new Error(result.problems.join("\n"));
  return result.guide;
}

test("a supported draft is published as an unverified guide", () => {
  const { metadata } = getGuide(
    publish((draft) => {
      // A draft cannot promote itself.
      draft.metadata.verification = "verified";
      draft.metadata.lastVerified = "2026-12-25";
      draft.metadata.origin = "curated";
    }),
  );
  expect(metadata).toMatchObject({
    origin: "generated",
    verification: "unverified",
    lastVerified: null,
    quality: "complete",
  });
});

describe("evidence", () => {
  test("a claim whose page was never opened becomes uncertain, with a warning", () => {
    const guide = getGuide(
      publish(() => {}, pages.filter(({ title }) => title !== "review")),
    );
    expect(guide.metadata.quality).toBe("partial");
    expect(guide.metadata.warnings.join()).toContain("never opened");
    expect(guide.sources.map(({ id }) => id)).not.toContain("review-docs");
    const review = guide.steps.find(({ id }) => id === "submit-review");
    expect(review?.evidence).toEqual({ label: "uncertain", refs: [] });
    // Its waiting time is no longer known, and not 3 to 10 days.
    const external = guide.scenarios.find(
      ({ route, audience }) => route === "own-app" && audience === "external",
    );
    expect(external?.facts.externalWaitDays).toMatchObject({
      label: "unknown",
      min: 0,
      max: null,
    });
  });

  test("OAuth support without a page that we saw blocks the guide", () => {
    expect(publish(() => {}, []).isUsable).toBe(false);
  });

  test("the same page counts with a fragment, a slash or www", () => {
    const variants = pages.map((page) => ({
      ...page,
      url: `${page.url.replace("https://", "https://www.")}/#top`,
    }));
    expect(getGuide(publish(() => {}, variants)).metadata.quality).toBe("complete");
  });
});

describe("a route follows its evidence", () => {
  const readNotes = { capabilities: ["read-notes"], audience: "personal" as const };
  const invented = {
    id: "invented",
    title: "Never opened",
    url: "https://docs.composio.dev/invented",
    publisher: "composio" as const,
    accessed: "2026-12-25",
  };

  /** What a visitor gets after the guide was saved and opened again. */
  async function reload(guide: Guide): Promise<Guide> {
    const store = createMemoryStore();
    await store.saveGuide(guideSchema.parse(JSON.parse(JSON.stringify(guide))));
    const stored = await store.getGuide(guide.app.id);
    if (!stored) throw new Error("Not stored");
    return stored;
  }

  test("a supported managed route needs no own app", () => {
    expect(recommendRoute(getGuide(publish()), readNotes)).toMatchObject({
      recommended: "managed",
      needOwnApp: "no",
      managed: { status: "full" },
    });
  });

  test.each<[string, (draft: GuideDraft) => void]>([
    ["a permission", (draft) => {
      draft.capabilities[0].coverage[0].reason.evidence.refs = ["invented"];
    }],
    ["eligibility", (draft) => {
      for (const { route, eligibility } of draft.scenarios) {
        if (route === "managed") eligibility.reason.evidence.refs = ["invented"];
      }
    }],
    ["a permission that rests on a default list", (draft) => {
      draft.capabilities[0].coverage[0].reason.text =
        "It is one of the default scopes.";
    }],
  ])("%s without support leaves the managed route open", async (_, change) => {
    const published = getGuide(
      publish((draft) => {
        draft.sources.push(invented);
        change(draft);
      }),
    );
    for (const guide of [published, await reload(published)]) {
      const { recommended, needOwnApp, managed, ownApp } = recommendRoute(
        guide,
        readNotes,
      );
      expect([recommended, needOwnApp]).toEqual(["own-app", "unsure"]);
      expect([managed.status, ownApp.status]).toEqual(["uncertain", "full"]);
      expect(managed.items[0].nextStep).toBeTruthy();
      expect(guide.metadata.quality).toBe("partial");
      expect(guide.metadata.warnings.join()).toContain("not confirmed");
      // The rest of the guide stays as useful as it was.
      expect(guide.steps).toHaveLength(getGuide(publish()).steps.length);
    }
  });

  test("missing support never proves that a route is impossible", () => {
    const guide = getGuide(
      publish((draft) => {
        draft.sources.push(invented);
        draft.capabilities[2].coverage[0].reason.evidence.refs = ["invented"];
      }),
    );
    expect(guide.capabilities[2].coverage[0].status).toBe("uncertain");
  });

  test("a search result alone certifies no permission and no approval", () => {
    const found = (title: string) =>
      pages.map((page) => (page.title === title ? { ...page, via: "search" as const } : page));

    const scopes = getGuide(publish(() => {}, found("scopes")));
    expect(scopes.sources.find(({ id }) => id === "scope-docs")?.via).toBe("search");
    for (const { coverage } of scopes.capabilities) {
      expect(coverage.find(({ route }) => route === "own-app")?.status).toBe("uncertain");
    }
    // The application read Composio's page itself, so that part still counts.
    expect(scopes.sources.find(({ id }) => id === "composio-toolkit")?.via).toBe("application");
    expect(recommendRoute(scopes, readNotes).managed.status).toBe("full");

    const review = getGuide(publish(() => {}, found("review")));
    const customers = { capabilities: ["read-notes"], audience: "external" as const };
    const ownApp = assess(review, "own-app", customers);
    expect(ownApp?.facts.externalWaitDays).toMatchObject({ label: "unknown", max: null });
    expect(ownApp?.facts.primaryBlocker?.timeImpact.label).toBe("unknown");
    // "No approval" came from the same page. It becomes open, not required.
    const managed = assess(review, "managed", customers);
    if (!managed) throw new Error("No managed route");
    expect(getApprovals(review, managed).external.state).toBe("unconfirmed");
    expect(getMetrics(review, managed).approval.value).toBe("Not confirmed");
  });

  test("a page that was found and then opened counts as opened", () => {
    const both = pages.flatMap((page) => [page, { ...page, via: "search" as const }]);
    expect(getGuide(publish(() => {}, both)).metadata.quality).toBe("complete");
  });

  test("a gap in a side remark changes no route", () => {
    const guide = getGuide(
      publish((draft) => {
        draft.sources.push(invented);
        draft.capabilities[0].prerequisites[0].evidence.refs = ["invented"];
      }),
    );
    expect(recommendRoute(guide, readNotes).needOwnApp).toBe("no");
  });
});

describe("what blocks a guide", () => {
  test.each<[string, (draft: GuideDraft) => void]>([
    ["no setup steps for an own app", (draft) => {
      draft.steps = draft.steps.filter(
        ({ phase, appliesTo }) =>
          phase !== "setup" || !appliesTo.routes.includes("own-app"),
      );
    }],
    ["managed OAuth that Composio does not list", (draft) => {
      draft.composio.managedOAuth.status = "uncertain";
    }],
    ["an action that Composio does not have", (draft) => {
      draft.capabilities[0].action = {
        kind: "native",
        tool: "SAMPLE_NOTES_INVENTED",
        evidence: { label: "documented", refs: ["composio-toolkit"] },
      };
    }],
    ["a claim that it was tested", (draft) => {
      draft.steps[0].evidence = { label: "tested", refs: ["oauth-docs"] };
    }],
    ["something like a secret", (draft) => {
      draft.steps[0].action = `Use ${["sk", "live", "a1B2c3D4e5F6g7H8i9J0"].join("-")}.`;
    }],
  ])("%s", (_, change) => {
    const result = publish(change);
    expect(result.isUsable).toBe(false);
  });
});

test("links lead only to the app, to Composio or to a listed source", () => {
  const guide = getGuide(
    publish((draft) => {
      draft.steps[0].location.url = "https://phishing.example/login";
      draft.steps[1].location.url = "https://notes.example.evil.example/";
      draft.app.developerLinks.push({
        label: "Free keys",
        url: "https://keys.evil.example/",
      });
      draft.app.domains.push("evil.example");
    }),
  );
  expect(JSON.stringify(guide)).not.toContain("evil.example");
  expect(guide.steps[0].location.url).toBeNull();
  expect(guide.steps[1].location.url).toBeNull();
  expect(guide.steps[2].location.url).toContain("composio.dev");
});

test("a check without granted access gets the reminder, others do not", () => {
  const lastCheck = (guide: Guide) =>
    guide.steps.find(({ phase }) => phase === "validation")?.check;
  expect(lastCheck(getGuide(publish()))).not.toContain(ACCESS_REMINDER);
  const guide = getGuide(
    publish((draft) => {
      for (const step of draft.steps) {
        if (step.phase === "validation") step.check = null;
      }
    }),
  );
  expect(lastCheck(guide)).toBe(ACCESS_REMINDER);
});

test("the address of a guide comes from its name", () => {
  expect(createAppId("Café Nötes & Co.")).toBe("cafe-notes-co");
});
