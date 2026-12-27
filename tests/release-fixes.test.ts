import { describe, expect, test } from "vitest";
import { createSampleGuide } from "@/dev/simulation/guide";
import { prepareGuide } from "@/lib/publish";
import { normalizeUrl } from "@/lib/research/check";
import type { ComposioFacts } from "@/lib/research/composio";
import { createFreeResearcher } from "@/lib/research/free";
import { investigate } from "@/lib/research/investigate";
import { readOutput } from "@/lib/research/output";
import { type Known, repairAnswer } from "@/lib/research/repair";
import type { GuideDraft } from "@/lib/schema";
import { createAnswer, createProviders, DISCOVERY, RESULTS } from "./fixtures/free-providers";

// Each group covers a defect that independent reviewers found in a real guide.
// The app is fictional, and none of the rules knows a provider.

const app = { id: "sample-notes", name: "Sample Notes", domain: "notes.example" };
const facts: ComposioFacts = {
  toolkit: "available",
  managedOAuth: "available",
  slug: "SAMPLE_NOTES",
  authTypes: ["OAUTH2"],
  tools: ["SAMPLE_NOTES_LIST_NOTES", "SAMPLE_NOTES_CREATE_NOTE", "SAMPLE_NOTES_LIST_MEMBERS"],
  text: "",
  sourceUrls: ["https://docs.composio.dev/toolkits/sample_notes"],
};

function publish(
  change: (draft: GuideDraft) => void,
  { text = "", hasToolkit = true }: { text?: string; hasToolkit?: boolean } = {},
) {
  const example = createSampleGuide({ ...app, slug: "SAMPLE_NOTES", hasManagedOAuth: hasToolkit });
  const output = readOutput(
    JSON.stringify({ outcome: "guide", explanation: "Yes.", guide: example }),
    "2026-12-27",
  );
  if (output.outcome !== "guide") throw new Error("The example is broken");
  const { draft } = output;
  change(draft);
  const pages = draft.sources.map(({ url, title }) => ({ url, title, via: "read" as const }));
  const evidence = new Map(pages.map(({ url }) => [normalizeUrl(url), text]));
  const result = prepareGuide({
    draft,
    app,
    pages,
    evidence: text ? evidence : undefined,
    facts: hasToolkit
      ? facts
      : { ...facts, toolkit: "missing", managedOAuth: "unavailable", slug: null, tools: [] },
  });
  if (!result.isUsable) throw new Error(result.problems.join("\n"));
  return result.guide;
}

const readOwnApp = (guide: ReturnType<typeof publish>) =>
  guide.capabilities.flatMap(({ coverage }) => coverage.filter(({ route }) => route === "own-app"));

describe("a permission that is an ordinary word", () => {
  const claimWord = (draft: GuideDraft) => {
    for (const { scopes } of draft.capabilities) scopes.splice(0, scopes.length, { id: "projects", identity: "user" });
  };

  test("is not confirmed by a page that only uses the word", () => {
    const guide = publish(claimWord, { text: "Teams organize their projects here. Create projects in seconds." });
    expect(readOwnApp(guide).every(({ status }) => status === "uncertain")).toBe(true);
  });

  test("is confirmed next to the word scope", () => {
    const guide = publish(claimWord, { text: "Request the scope `projects` to read them." });
    expect(readOwnApp(guide).some(({ status }) => status === "covered")).toBe(true);
  });
});

describe("the redirect address of an own app", () => {
  const readSetup = (guide: ReturnType<typeof publish>) =>
    guide.steps.filter(({ phase, appliesTo }) => phase === "setup" && appliesTo.routes.includes("own-app"));

  test("a local address from a tutorial becomes the developer's own one", () => {
    const guide = publish((draft) => {
      const step = draft.steps.find(({ phase, appliesTo }) => phase === "setup" && appliesTo.routes.includes("own-app"))!;
      step.action =
        "Register an app. Set the redirect URLs to http://localhost:3000 or http://localhost, and choose a category.";
    });
    const text = JSON.stringify(readSetup(guide));
    expect(text).not.toContain("localhost");
    expect(text).toContain(
      "Set the redirect URLs to the exact redirect URI from your own Composio configuration, and choose a category.",
    );
  });

  test.each([
    "Register an app in the console.",
    "Register an app and enter Name, Redirect URL and Products.",
  ])("a registration that does not say where it comes from gets it once: %s", (action) => {
    const guide = publish((draft) => {
      for (const step of draft.steps) {
        if (step.phase !== "setup" || !step.appliesTo.routes.includes("own-app")) continue;
        step.action = action;
      }
    });
    const mentions = readSetup(guide).filter(({ action }) => action.includes("For the redirect or callback address"));
    expect(mentions).toHaveLength(1);
  });
});

test("without a toolkit, the proxy is not confirmed, and not ruled out either", () => {
  const guide = publish(
    (draft) => {
      draft.composio.toolkit.status = "missing";
      for (const capability of draft.capabilities) {
        const { evidence } = capability.coverage[0].reason;
        capability.action = { kind: "proxy", endpoint: "https://api.notes.example/v1/notes", evidence };
      }
    },
    { hasToolkit: false },
  );
  for (const entry of readOwnApp(guide)) {
    expect(entry).toMatchObject({ status: "uncertain", cause: "missing-action" });
    expect(entry.nextStep).toContain("Ask Composio");
  }
});

test.each(["No official waiting time published.", "No external wait documented."])(
  "%s is a gap, not a documented zero",
  (basis) => {
    const guide = publish(
      (draft) => {
        const ref = draft.sources.find(({ publisher }) => publisher === "provider")!.id;
        for (const { facts: part } of draft.scenarios) {
          part.externalWaitDays = { min: 0, max: 0, label: "documented", basis, refs: [ref] };
        }
      },
      { text: "Request the scopes notes:read, notes:write and members:read. Tests need no review." },
    );
    const waits = guide.scenarios
      .filter(({ audience }) => audience !== "personal")
      .map(({ facts: part }) => part.externalWaitDays?.label);
    expect(new Set(waits)).toEqual(new Set(["unknown"]));
  },
);

describe("an approval by somebody else", () => {
  const known: Known = {
    name: app.name,
    domain: app.domain,
    facts,
    oauthSourceUrls: [],
    capabilities: [],
    openedUrls: [],
  };
  const repairStep = (change: object) => {
    const answer = createAnswer();
    Object.assign(answer.guide.steps[0], change);
    return JSON.parse(repairAnswer(JSON.stringify(answer), known)).guide.steps[0];
  };
  const approval = { kind: "provider-review", reviewer: "Sample Notes", materials: [], meanwhile: null };

  test("is never dropped from a step", () => {
    expect(repairStep({ title: "Go live", action: "Open the console.", phase: "setup", approval })).toMatchObject({
      phase: "approval",
      approval,
    });
  });

  test("of an administrator does not become a setup step", () => {
    const step = repairStep({ title: "Get admin consent", action: "Ask for it.", phase: "approval", approval: null });
    expect(step.phase).toBe("approval");
  });
});

describe("a partial outage", () => {
  const unsupported = {
    ...DISCOVERY,
    oauth: { status: "unsupported", explanation: "Keys only.", sourceUrls: ["PAGE-1"], alternative: "A key." },
  };
  const run = async (failingPages: boolean) => {
    const providers = createProviders({
      gemini: [unsupported, unsupported],
      ...(failingPages && {
        extract: (urls: string[]) =>
          Response.json({
            results: urls.slice(0, 1).map((url) => ({ url, raw_content: "Every request needs a key. ".repeat(20) })),
          }),
      }),
    });
    const researcher = createFreeResearcher({ gemini: "g", tavily: "t" }, providers.send, 0);
    const signal = AbortSignal.timeout(10_000);
    return investigate("notes.example", {
      ask: (question) => researcher.ask(question, signal, "identify"),
      gather: (request, onPage) => researcher.gather(request, signal, onPage),
      readFacts: async () => facts,
      today: "2026-12-27",
    });
  };

  test("never becomes the verdict that OAuth is missing", async () => {
    expect(JSON.stringify(await run(true))).toContain("oauth-unknown");
    expect(JSON.stringify(await run(false))).toContain("oauth-unsupported");
  });

  test("with most searches refused, research stops instead of saving a thin guide", async () => {
    let calls = 0;
    const providers = createProviders({
      search: () =>
        ++calls > 3 ? Response.json({}, { status: 429 }) : Response.json({ results: RESULTS, usage: { credits: 1 } }),
    });
    const { gather } = createFreeResearcher({ gemini: "g", tavily: "t" }, providers.send, 0);
    const answer = await gather(
      { stage: "investigate", name: app.name, domain: app.domain, suggestedUrls: [] },
      AbortSignal.timeout(5_000),
      () => {},
    );
    expect(answer.failure).toBe("quota");
  });
});

test("a blog that explains the app does not steer the searches", async () => {
  const blog = "https://guides.other.example/blog/sample-notes-oauth";
  const providers = createProviders({
    search: () =>
      Response.json({
        results: [{ title: "Sample Notes OAuth", url: blog, content: "x", score: 0.9 }, ...RESULTS],
        usage: { credits: 1 },
      }),
  });
  const { gather } = createFreeResearcher({ gemini: "g", tavily: "t" }, providers.send, 0);
  const signal = AbortSignal.timeout(5_000);
  await gather({ stage: "identify", app: app.name, isRepeated: false }, signal, () => {});
  await gather({ stage: "investigate", name: app.name, domain: app.domain, suggestedUrls: [blog] }, signal, () => {});
  const domains = providers.sent.flatMap(({ body }) => (body.include_domains as string[]) ?? []);
  expect(domains).toContain("notes.example");
  expect(domains).not.toContain("guides.other.example");
});

describe("a rule of the provider about AI", () => {
  const scopes = "Request the scopes notes:read, notes:write and members:read.";
  const rule = "Our terms prohibit third parties from using data from our API in artificial intelligence models.";

  test("becomes a quoted blocker that somebody has to decide", () => {
    const guide = publish(() => {}, { text: `${scopes}\n\n- **${rule}** See below.` });
    const blocker = guide.blockers.find(({ id }) => id === "limits-ai");
    expect(blocker).toMatchObject({ resolvedBy: "provider", evidence: { label: "documented" } });
    expect(blocker?.summary).toContain(rule);
    expect(guide.metadata.warnings[0]).toContain("before you build");
  });

  test.each([
    "Our API offers artificial intelligence features.",
    "You may not share your password. AI is great.",
    "Users may not upload pictures made with AI.",
    "Integrations of our API with AI will be approved within a week.",
  ])("%s is no such rule", (text) => {
    const guide = publish(() => {}, { text: `${scopes} ${text}` });
    expect(guide.blockers.some(({ id }) => id.startsWith("limits-ai"))).toBe(false);
  });
});

test("a callback address in brackets is replaced as well", () => {
  const guide = publish((draft) => {
    draft.steps[0].action =
      "Fill in the fields including the Redirect URI (https://backend.composio.dev/api/v1/auth-apps/add), and save.";
  });
  expect(guide.steps.map(({ action }) => action).join()).not.toContain("backend.composio.dev");
});

test("one setup step for both routes becomes a step for each", () => {
  const guide = publish((draft) => {
    const setup = draft.steps.filter(({ phase }) => phase === "setup");
    for (const step of setup.slice(1)) step.phase = "setup";
    draft.steps = draft.steps.filter(({ title, action }) => !/auth(?:entication|orization)? config/i.test(`${title} ${action}`));
    draft.steps.push({
      ...setup[0],
      id: "mixed",
      title: "Configure auth in Composio",
      action: "Create an auth configuration with your own client ID or use managed OAuth.",
      appliesTo: { ...setup[0].appliesTo, routes: ["managed", "own-app"] },
    });
  });
  const ids = guide.steps.map(({ id }) => id);
  expect(ids).not.toContain("mixed");
  expect(ids).toEqual(expect.arrayContaining(["own-auth-config", "managed-auth-config"]));
});

test("documentation at the root of its own host is not mistaken for a home page", async () => {
  const root = "https://api.notes.example/";
  const providers = createProviders({
    search: () =>
      Response.json({
        results: [{ title: "Sample Notes API", url: root, content: "x", score: 0.9 }, ...RESULTS],
        usage: { credits: 1 },
      }),
    extract: (urls) =>
      Response.json({
        results: urls.map((url) => ({
          url,
          raw_content:
            url === root
              ? `Register an OAuth application in the developer settings. A review takes 2-4 weeks. ${"More about requests. ".repeat(20)}`
              : `Welcome to our website for everybody. ${"We make notes. ".repeat(30)}`,
        })),
        usage: { credits: 1 },
      }),
  });
  const { gather } = createFreeResearcher({ gemini: "g", tavily: "t" }, providers.send, 0);
  const signal = AbortSignal.timeout(5_000);
  await gather({ stage: "identify", app: "notes.example", isRepeated: false }, signal, () => {});
  const { evidence } = await gather(
    { stage: "investigate", name: app.name, domain: app.domain, suggestedUrls: [] },
    signal,
    () => {},
  );
  expect(evidence).toContain("A review takes 2-4 weeks.");
  expect(evidence).not.toContain('url="https://notes.example/"');
});

test("a refusal to approve integrations with AI is a rule as well", () => {
  const rule = "Under our API terms, integrations that connect AI assistants will not be approved as OAuth applications.";
  const guide = publish(() => {}, { text: `Request the scopes notes:read, notes:write and members:read. ${rule}` });
  expect(guide.blockers.find(({ id }) => id === "limits-ai")?.summary).toContain(rule);
});
