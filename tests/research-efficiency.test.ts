import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { createSampleGuide } from "@/dev/simulation/guide";
import { type LiveConfig, research } from "@/lib/live";
import { readLiveConfig } from "@/lib/live-config";
import { prepareGuide } from "@/lib/publish";
import type { ComposioFacts } from "@/lib/research/composio";
import { chooseExcerpts, cleanPage, isTranslation, withoutLanguage } from "@/lib/research/excerpts";
import { normalizeUrl } from "@/lib/research/check";
import { describeTypes } from "@/lib/research/format";
import { createFreeResearcher } from "@/lib/research/free";
import { createGemini, toStructure } from "@/lib/research/gemini";
import type { Progress } from "@/lib/research/investigate";
import { readOutput, researchOutputSchema } from "@/lib/research/output";
import { applyPatch, findFailedParts } from "@/lib/research/patch";
import { type Known, repairAnswer } from "@/lib/research/repair";
import type { Activity } from "@/lib/research/researcher";
import type { GuideDraft } from "@/lib/schema";
import { createMemoryStore } from "@/lib/store/memory";
import { createAnswer, createProviders, DISCOVERY, ENV, FINDINGS, PAGE, RESULTS } from "./fixtures/free-providers";

// What makes a run survive a fault, and what keeps its prompts short.

const question = {
  prompt: "Public example",
  format: z.object({ ok: z.boolean() }),
  limits: { maxSearches: 0, maxPageReads: 0, maxOutputTokens: 100 },
};
const done = () =>
  Response.json({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 },
  });
const busy = (status: number, body: unknown = {}, headers = {}) =>
  Response.json(body, { status, headers });

async function askGemini(answers: Response[], delay = 0) {
  const send = vi.fn<typeof fetch>(async () => {
    const next = answers.shift();
    if (!next) throw new Error("The mock has no more answers");
    return next;
  });
  const events: Activity[] = [];
  const client = createGemini("mock", send, delay);
  const signal = AbortSignal.timeout(5_000);
  const reply = await client.ask(question, signal, "consolidate", (e) => events.push(e));
  return { reply, events, usage: client.getUsage(), requests: send.mock.calls.length, client };
}

describe("a request to Gemini", () => {
  test.each([500, 502, 503, 504, 408])("recovers from two answers with HTTP %s", async (code) => {
    const { reply, requests, events } = await askGemini([busy(code), busy(code), done()]);
    expect(reply).toMatchObject({ text: "{}", failure: null });
    expect(requests).toBe(3);
    expect(events.filter(({ operation }) => operation === "backoff")).toHaveLength(2);
  });

  test("stops after three attempts", async () => {
    const { reply, requests } = await askGemini([503, 503, 503, 503].map((code) => busy(code)));
    expect(reply.failure).toBe("service-error");
    expect(requests).toBe(3);
  });

  test("waits longer before the third attempt, and never exactly the same time", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(1);
    const { events } = await askGemini([busy(503), busy(503), done()], 10);
    random.mockRestore();
    const pauses = events.filter(({ operation }) => operation === "backoff");
    expect(pauses.map(({ limitMs }) => limitMs)).toEqual([13, 38]);
  });

  const perMinute = {
    error: { details: [{ quotaId: "GenerateRequestsPerMinutePerProject" }, { retryDelay: "0s" }] },
  };
  const perDay = { error: { details: [{ quotaId: "GenerateRequestsPerDayPerProject" }] } };

  test("repeats after a limit per minute", async () => {
    const { reply, usage } = await askGemini([busy(429, perMinute), done()]);
    expect(reply.text).toBe("{}");
    expect(usage.timings[0]).toMatchObject({ status: 429, quota: "minute" });
  });

  test("does not repeat after a limit per day, even if a pause is given", async () => {
    const answers = [busy(429, perDay, { "retry-after": "1" }), done()];
    const { reply, requests, usage } = await askGemini(answers);
    expect(reply.failure).toBe("quota");
    expect(requests).toBe(1);
    expect(usage.timings[0].quota).toBe("day");
  });

  test("does not wait for a pause that is too long", async () => {
    const answers = [busy(429, perMinute, { "retry-after": "45" }), done()];
    const { reply, requests } = await askGemini(answers);
    expect(reply.failure).toBe("service-error");
    expect(requests).toBe(1);
  });

  test("records the tokens of each request", async () => {
    const { usage } = await askGemini([busy(503), done()]);
    expect(usage.timings.map(({ tokens }) => tokens)).toEqual([
      undefined,
      { input: 10, output: 2, thoughts: 0 },
    ]);
  });
});

function startRun(providers: ReturnType<typeof createProviders>, change: Partial<LiveConfig> = {}) {
  const config = readLiveConfig(ENV, providers.send);
  if (config?.provider !== "gemini") throw new Error("The pilot is off");
  const store = createMemoryStore();
  const progress: Progress[] = [];
  const all = {
    ...config,
    store,
    createResearcher: () =>
      createFreeResearcher({ gemini: "gemini-private", tavily: "tavily-private" }, providers.send, 0),
    report: () => {},
    ...change,
  } as LiveConfig;
  return {
    store,
    progress,
    run: () => research("Sample Notes", "visitor", all, (event) => progress.push(event)),
  };
}

describe("a run that meets a fault", () => {
  test("keeps its searches and pages when Gemini fails in the last stage", async () => {
    const providers = createProviders({
      gemini: [DISCOVERY, FINDINGS, busy(503), busy(503), createAnswer()],
    });
    const { run } = startRun(providers);
    expect(await run()).toMatchObject({ kind: "guide" });
    const lastSearch = providers.sent.findLastIndex(({ host }) => host.includes("tavily"));
    const firstWriting = providers.sent.filter(({ host }) => host.includes("google"))[2];
    expect(lastSearch).toBeLessThan(providers.sent.indexOf(firstWriting));
  });

  test("tells what it found before it stopped", async () => {
    const gemini = [DISCOVERY, FINDINGS, busy(503), busy(503), busy(503)];
    const { run, progress, store } = startRun(createProviders({ gemini }));
    expect(await run()).toEqual({ kind: "failed", reason: "service" });
    expect(progress).toContainEqual(
      expect.objectContaining({ type: "confirmed", sourceUrls: DISCOVERY.oauth.sourceUrls }),
    );
    expect(progress).toContainEqual({
      type: "notes",
      capabilities: [{ label: "Read notes", scopes: ["notes:read"] }],
      gaps: [],
    });
    // An outage says nothing about the app, so nothing about it is stored.
    expect(await store.listApps()).toEqual([]);
  });

  test("does not give an earlier outage as the answer to the next visitor", async () => {
    const outage = [busy(503), busy(503), busy(503)];
    const providers = createProviders({ gemini: [...outage, DISCOVERY, FINDINGS, createAnswer()] });
    const { run } = startRun(providers);
    expect(await run()).toEqual({ kind: "failed", reason: "service" });
    expect(await run()).toMatchObject({ kind: "guide" });
  });

  test("continues if only some searches meet the limit", async () => {
    let searches = 0;
    const search = () =>
      ++searches % 2 ? Response.json({ results: RESULTS, usage: { credits: 1 } }) : busy(429);
    expect(await startRun(createProviders({ search })).run()).toMatchObject({ kind: "guide" });
  });

  test("still returns the guide if its record cannot be saved", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = createMemoryStore();
    store.finishRun = async () => {
      throw new Error("The database is not available");
    };
    expect(await startRun(createProviders(), { store }).run()).toMatchObject({ kind: "guide" });
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  test("ends when its visitor is gone, and closes its record", async () => {
    const store = createMemoryStore();
    const { run } = startRun(createProviders(), { store, signal: AbortSignal.abort() });
    expect(await run()).toEqual({ kind: "failed", reason: "timeout" });
    expect([...store.runs.values()].every(({ record }) => record !== null)).toBe(true);
  });
});

describe("excerpts", () => {
  test("remove markup but keep names, statements and places to go", () => {
    const text = cleanPage(
      "![logo](https://x.example/a.png) Use `notes\\_all:read`. See [the scopes](https://x.example/docs/scopes) " +
        "or open the [developer console](https://x.example/console?ref=nav).",
    );
    expect(text).toBe(
      "Use `notes_all:read`. See the scopes or open the [developer console](https://x.example/console).",
    );
  });

  test("send a repeated paragraph once and keep the best part of each page", () => {
    const repeated = "Register an app in the developer console and enter the redirect URI there.";
    const pages = [
      { url: "https://x.example/a", text: `${repeated}\n\nA review takes 5 to 7 business days.` },
      { url: "https://x.example/b", text: `${repeated}\n\nAn administrator must approve the app first.` },
    ];
    const chosen = chooseExcerpts(pages, { total: 1_000, perPage: 1_000 });
    const all = [...chosen.values()].join("\n");
    expect(all.split(repeated)).toHaveLength(2);
    expect(chosen.get("https://x.example/a")).toContain("5 to 7 business days");
    expect(chosen.get("https://x.example/b")).toContain("administrator must approve");
  });

  test("one long page cannot push out a short one", () => {
    const long = Array.from({ length: 80 }, (_, n) => `Scope number ${n} needs a review by the provider, part ${n * 7}.`);
    const pages = [
      { url: "https://x.example/long", text: long.join("\n\n") },
      { url: "https://x.example/short", text: "Only an owner can create an app." },
    ];
    const chosen = chooseExcerpts(pages, { total: 1_500, perPage: 1_400 });
    expect(chosen.get("https://x.example/short")).toContain("Only an owner");
    expect([...chosen.values()].join("").length).toBeLessThanOrEqual(1_500);
  });

  test("count translations of a page as one page", () => {
    expect(withoutLanguage("x.example/de/docs/oauth")).toBe("x.example/docs/oauth");
    expect(isTranslation("https://x.example/ja/docs")).toBe(true);
    expect(isTranslation("https://x.example/en-us/docs")).toBe(false);
  });

  test("a claim is checked against the whole page, not only against the excerpt", async () => {
    const providers = createProviders({
      extract: (urls) =>
        Response.json({
          results: urls.map((url) => ({
            url,
            raw_content: `${PAGE}\n\n${"Weather and recipes. ".repeat(3_000)}\n\nEnd of page.`,
          })),
        }),
    });
    const { gather } = createFreeResearcher({ gemini: "g", tavily: "t" }, providers.send, 0);
    const request = { stage: "identify" as const, app: "Sample Notes", isRepeated: false };
    const { evidence, excerpts } = await gather(request, AbortSignal.timeout(5_000), () => {});
    expect(evidence.length).toBeLessThan(20_000);
    expect([...(excerpts ?? new Map()).values()][0]).toContain("End of page.");
  });
});

test("the format of a guide is short and names every field", () => {
  const types = describeTypes(researchOutputSchema);
  expect(types.length).toBeLessThan(5_000);
  const fields = new Set<string>();
  JSON.stringify(z.toJSONSchema(researchOutputSchema), (key, value) => {
    if (key === "properties") for (const name of Object.keys(value)) fields.add(name);
    return value;
  });
  for (const name of fields) expect(types).toMatch(new RegExp(`"${name}"\\??:`));
});

const facts: ComposioFacts = {
  toolkit: "available",
  managedOAuth: "available",
  slug: "SAMPLE_NOTES",
  authTypes: ["OAUTH2"],
  tools: ["SAMPLE_NOTES_LIST_NOTES", "SAMPLE_NOTES_CREATE_NOTE", "SAMPLE_NOTES_LIST_MEMBERS"],
  text: "",
  sourceUrls: ["https://docs.composio.dev/toolkits/sample_notes"],
};
const known: Known = {
  name: "Sample Notes",
  domain: "notes.example",
  facts,
  oauthSourceUrls: ["https://developers.notes.example/oauth"],
  capabilities: createAnswer().guide.capabilities.map(({ label, scopes }) => ({
    label,
    scopes: scopes.map(({ id, identity }) => ({ id, heldBy: identity })),
    composioAction: null,
    managedApp: { coverage: "covered" },
    sourceUrls: ["https://developers.notes.example/scopes", "https://notes.example/unopened"],
  })),
  openedUrls: ["https://developers.notes.example/scopes"],
};
// The shape is loose on purpose: a repair starts where the format is not met.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
function repair(change: (guide: Loose) => void, notes = known) {
  const answer = createAnswer();
  change(answer.guide);
  const text = repairAnswer(JSON.stringify(answer), notes);
  return { text, guide: JSON.parse(text).guide as Loose };
}

function readProblems(text: string): string[] {
  const output = readOutput(text, "2026-12-27");
  return output.outcome === "stopped" ? ["stopped"] : output.problems;
}

describe("repairs without a request", () => {
  test.each<[string, (guide: Loose) => void]>([
    ["a missing place", (guide) => (guide.steps[0].location = null)],
    ["a place without a name", (guide) => (guide.steps[0].location.label = null)],
    ["an unknown field", (guide) => (guide.steps[0].comment = "x")],
    ["a missing nullable field", (guide) => delete guide.steps[0].check],
    ["a wrong toolkit", (guide) => (guide.composio.toolkit.status = "missing")],
  ])("%s", (_, change) => {
    const { text } = repair(change);
    expect(readProblems(text)).toEqual([]);
    expect(JSON.parse(text).guide.composio.toolkit.status).toBe("available");
  });

  test("a waiting time without a lower bound becomes unknown, not zero", () => {
    const { guide } = repair((g) => Object.assign(g.scenarios[0].facts.externalWaitDays, { min: null, label: "documented" }));
    expect(guide.scenarios[0].facts.externalWaitDays).toMatchObject({ label: "unknown", max: null });
  });

  test("the guide never sounds more certain about the managed route than the notes", () => {
    const { guide } = repair(() => {}, {
      ...known,
      capabilities: known.capabilities.map((item) => ({ ...item, managedApp: { coverage: "uncertain" } })),
    });
    const managed = guide.capabilities.flatMap((item: Loose) =>
      item.coverage.filter(({ route }: Loose) => route === "managed"),
    );
    expect(managed.length).toBeGreaterThan(0);
    for (const entry of managed) {
      expect(entry).toMatchObject({ status: expect.stringMatching(/uncertain|not-covered/) });
      expect(entry.nextStep).toBeTruthy();
    }
  });

  test("an unknown word becomes the least certain one, never a claim", () => {
    const { text, guide } = repair((g) => {
      g.scenarios[0].facts.internalWaitDays.label = "uncertain";
      g.scenarios[0].facts.approval = "none";
      g.capabilities[0].action.evidence.label = "confirmed";
    });
    expect(guide.scenarios[0].facts.internalWaitDays).toMatchObject({ label: "unknown", max: null });
    expect(guide.scenarios[0].facts.approval).toBe("unknown");
    expect(readProblems(text)).toEqual([]);
    expect(text).not.toContain("confirmed\"");
  });

  test("an invented tool is not kept", () => {
    const { guide } = repair((g) => (g.capabilities[0].action = { ...g.capabilities[0].action, kind: "native", tool: "SAMPLE_NOTES_INVENTED" }));
    expect(guide.capabilities[0].action).toEqual({ kind: "unknown" });
  });

  test.each(["tested", "observed"])("the label %s is left alone, so it still blocks", (label) => {
    for (const read of [
      (guide: Loose) => guide.app.oauth.evidence,
      (guide: Loose) => guide.composio.toolkit.evidence,
      (guide: Loose) => guide.composio.managedOAuth.evidence,
    ]) {
      const { guide } = repair((g) => (read(g).label = label));
      expect(read(guide).label).toBe(label);
    }
  });

  test("a statement that is missing stays missing", () => {
    const { text } = repair((guide) => delete guide.steps[0].action);
    expect(JSON.parse(text).guide.steps[0].action ?? null).toBeNull();
  });

  test("a field name without its quotes does not cost the guide", () => {
    const broken = JSON.stringify(createAnswer())
      .replace('"notVerified":', 'notVerified":')
      .replace(',"steps":', ',steps:')
      .replace("OAuth is documented.", "OAuth, scopes: documented.");
    expect(() => JSON.parse(broken)).toThrow();
    const text = repairAnswer(broken, known);
    expect(readProblems(text)).toEqual([]);
    expect(JSON.parse(text).explanation).toBe("OAuth, scopes: documented.");
  });

  test("text without JSON comes back unchanged", () => {
    expect(repairAnswer("no JSON { here", known)).toBe("no JSON { here");
  });
});

describe("the targeted correction", () => {
  const answer = JSON.stringify({ outcome: "guide", explanation: "Yes.", guide: { steps: [{ id: "a", check: null }, { id: "b" }], notes: [] } });

  test("sees only the parts that failed", () => {
    expect(findFailedParts(answer, ["guide.steps.1.check: Required"])).toEqual({ "steps.1": { id: "b" } });
  });

  test("is not used if a problem names no part", () => {
    expect(findFailedParts(answer, ["The answer is not JSON"])).toBeNull();
  });

  test("changes a value and can add to a list, nothing else", () => {
    const patch = (path: string, value: unknown) =>
      applyPatch(answer, JSON.stringify({ changes: [{ path, value }] }));
    expect(JSON.parse(patch("steps.0.check", "Look.") ?? "").guide.steps[0].check).toBe("Look.");
    expect(JSON.parse(patch("guide.steps.2", { id: "c" }) ?? "").guide.steps).toHaveLength(3);
    for (const path of ["steps.9", "unknown", "steps.0.unknown", "__proto__.x"]) {
      expect(patch(path, 1)).toBeNull();
    }
  });

  test("also accepts the list of changes on its own", () => {
    const patch = JSON.stringify([{ path: "steps.0.check", value: "Look." }]);
    expect(JSON.parse(applyPatch(answer, patch) ?? "").guide.steps[0].check).toBe("Look.");
  });

  test("costs far fewer characters than a complete new answer", async () => {
    const bad = createAnswer();
    // Nothing in code can know what this step should say.
    Object.assign(bad.guide.steps[0], { action: "" });
    const change = { changes: [{ path: "steps.0.action", value: createAnswer().guide.steps[0].action }] };
    const providers = createProviders({ gemini: [DISCOVERY, FINDINGS, bad, change] });
    expect(await startRun(providers).run()).toMatchObject({ kind: "guide" });
    const sizes = providers.sent
      .filter(({ host }) => host.includes("google"))
      .map(({ body }) => JSON.stringify(body).length);
    expect(sizes).toHaveLength(4);
    expect(sizes[3]).toBeLessThan(sizes[2]);
  });
});

describe("the publisher", () => {
  function publish(change: (draft: GuideDraft) => void) {
    const app = { id: "sample-notes", name: "Sample Notes", domain: "notes.example" };
    const guide = createSampleGuide({ ...app, slug: "SAMPLE_NOTES", hasManagedOAuth: true });
    const output = readOutput(JSON.stringify({ outcome: "guide", explanation: "Yes.", guide }), "2026-12-27");
    if (output.outcome !== "guide") throw new Error("The example is broken");
    change(output.draft);
    const pages = ["oauth", "scopes", "review"].map((path) => ({
      url: `https://developers.notes.example/${path}`,
      title: path,
      via: "read" as const,
    }));
    const result = prepareGuide({ draft: output.draft, app, pages, facts });
    if (!result.isUsable) throw new Error(result.problems.join("\n"));
    return result.guide;
  }

  test("a provider's page does not prove what Composio's own app may do", () => {
    const guide = publish((draft) => {
      const provider = draft.sources.find(({ publisher }) => publisher === "provider")!;
      for (const { coverage } of draft.capabilities) {
        for (const entry of coverage) {
          if (entry.route === "managed") entry.reason.evidence.refs = [provider.id];
        }
      }
    });
    const managed = guide.capabilities.flatMap(({ coverage }) => coverage.filter(({ route }) => route === "managed"));
    expect(managed.some(({ status }) => status === "covered")).toBe(false);
  });

  test("a missing connection step is added, and says that it is not from the provider", () => {
    const guide = publish((draft) => {
      draft.steps = draft.steps.filter(
        ({ title, action, phase }) => phase === "validation" || !/connect|consent|authorize/i.test(`${title} ${action}`),
      );
    });
    const added = guide.steps.filter(({ id }) => id.startsWith("connect-account-"));
    expect(added.length).toBeGreaterThan(0);
    for (const step of added) {
      expect(step).toMatchObject({ performer: "you", evidence: { label: "uncertain" }, location: { url: null } });
    }
    const firstTest = guide.steps.findIndex(({ phase }) => phase === "validation");
    expect(guide.steps.indexOf(added[0])).toBeLessThan(firstTest);
  });
});

describe("what is read", () => {
  test("documentation on a sister domain is searched and opened first", async () => {
    const sister = "https://developers.notes.co.example/docs/authorization";
    const providers = createProviders({
      search: () =>
        Response.json({
          results: [
            { title: "Two-step login", url: "https://notes.example/2-step", content: "x", score: 0.9 },
            { title: "Notes", url: "https://notes.example/", content: "x", score: 0.5 },
            { title: "Authorization", url: sister, content: "x", score: 0.4 },
            { title: "Another company", url: "https://developers.othernotes.example/oauth", content: "x", score: 0.4 },
          ],
          usage: { credits: 1 },
        }),
    });
    const { gather } = createFreeResearcher({ gemini: "g", tavily: "t" }, providers.send, 0);
    const signal = AbortSignal.timeout(5_000);
    await gather({ stage: "identify", app: "Sample Notes", isRepeated: false }, signal, () => {});
    await gather(
      { stage: "investigate", name: "Sample Notes", domain: "notes.example", suggestedUrls: [] },
      signal,
      () => {},
    );
    const domains = providers.sent.flatMap(({ body }) => (body.include_domains as string[]) ?? []);
    expect(new Set(domains)).toEqual(new Set(["notes.example", "developers.notes.co.example"]));
    const opened = providers.sent.flatMap(({ body }) => (body.urls as string[]) ?? []);
    expect(opened.indexOf(sister)).toBeLessThan(opened.indexOf("https://notes.example/2-step"));
  });
});

describe("what a guide takes over from Composio's page", () => {
  const publishWith = (notes: string | null, change: (draft: GuideDraft) => void = () => {}) => {
    const app = { id: "sample-notes", name: "Sample Notes", domain: "notes.example" };
    const guide = createSampleGuide({ ...app, slug: "SAMPLE_NOTES", hasManagedOAuth: true });
    const output = readOutput(JSON.stringify({ outcome: "guide", explanation: "Yes.", guide }), "2026-12-27");
    if (output.outcome !== "guide") throw new Error("The example is broken");
    change(output.draft);
    const pages = output.draft.sources.map(({ url, title }) => ({ url, title, via: "read" as const }));
    const result = prepareGuide({
      draft: output.draft,
      app,
      pages,
      facts: { ...facts, parts: { header: "", notes } },
    });
    if (!result.isUsable) throw new Error(result.problems.join("\n"));
    return result.guide;
  };
  const readManaged = (notes: string | null) =>
    publishWith(notes).capabilities.flatMap(({ coverage }) =>
      coverage.filter(({ route }) => route === "managed").map(({ status }) => status),
    );

  test("its own app covers only permissions that the page names", () => {
    expect(readManaged("It requests notes:read, notes:write and members:read.")).toContain("covered");
    expect(readManaged("It requests notes:read.all and xnotes:write.")).not.toContain("covered");
    expect(readManaged(null)).not.toContain("covered");
  });

  test("a callback address is never copied from the documentation", () => {
    const guide = publishWith(null, (draft) => {
      draft.steps[0].action = "Add `https://backend.composio.dev/api/v1/auth-apps/add` as the redirect URI.";
    });
    expect(JSON.stringify(guide.steps)).not.toContain("backend.composio.dev");
    expect(guide.steps[0].action).toBe(
      "Add the exact redirect URI from your own Composio configuration as the redirect URI.",
    );
  });
});

test("the enforced structure of a guide has every field and stays below the limit", () => {
  const structure = JSON.stringify(toStructure(researchOutputSchema));
  // 9,134 characters were accepted by the service, 9,744 were not.
  expect(structure.length).toBeLessThanOrEqual(9_300);
  expect(structure).not.toMatch(/"(?:minItems|maxItems|minimum|pattern|additionalProperties)"/);
  const names = (schema: unknown) => {
    const found = new Set<string>();
    JSON.stringify(schema, (key, value) => {
      if (key === "properties") for (const name of Object.keys(value)) found.add(name);
      return value;
    });
    return [...found].sort();
  };
  expect(names(toStructure(researchOutputSchema))).toEqual(
    names(z.toJSONSchema(researchOutputSchema)),
  );
});

test("a guide keeps the opened page that its notes named for a permission", () => {
  const { guide } = repair((g) => {
    for (const { coverage } of g.capabilities) {
      for (const entry of coverage) entry.reason.evidence.refs = [];
    }
  });
  const own = guide.capabilities[0].coverage.find(({ route }: Loose) => route === "own-app");
  const urls = own.reason.evidence.refs.map(
    (ref: string) => guide.sources.find(({ id }: Loose) => id === ref).url,
  );
  expect(urls).toEqual(["https://developers.notes.example/scopes"]);
  expect(JSON.stringify(guide)).not.toContain("notes.example/unopened");
});

describe("the last checks before a guide is saved", () => {
  const prepare = (change: (draft: GuideDraft) => void, text: string) => {
    const app = { id: "sample-notes", name: "Sample Notes", domain: "notes.example" };
    const guide = createSampleGuide({ ...app, slug: "SAMPLE_NOTES", hasManagedOAuth: true });
    const output = readOutput(JSON.stringify({ outcome: "guide", explanation: "Yes.", guide }), "2026-12-27");
    if (output.outcome !== "guide") throw new Error("The example is broken");
    change(output.draft);
    const pages = output.draft.sources.map(({ url, title }) => ({ url, title, via: "read" as const }));
    const evidence = new Map(pages.map(({ url }) => [normalizeUrl(url), text]));
    const result = prepareGuide({ draft: output.draft, app, pages, facts, evidence });
    if (!result.isUsable) throw new Error(result.problems.join("\n"));
    return result.guide;
  };
  const claimNoWait = (draft: GuideDraft) => {
    const ref = draft.sources.find(({ publisher }) => publisher === "provider")!.id;
    for (const { facts: part } of draft.scenarios) {
      const none = { min: 0, max: 0, label: "documented" as const, basis: "None.", refs: [ref] };
      part.internalWaitDays = { ...none };
      part.externalWaitDays = { ...none };
    }
  };
  const readWaits = (text: string) =>
    prepare(claimNoWait, text)
      .scenarios.filter(({ audience }) => audience !== "personal")
      .map(({ facts: part }) => part.externalWaitDays?.label);

  test("no approval counts only if a cited page says so", () => {
    expect(new Set(readWaits(PAGE))).toEqual(new Set(["unknown"]));
    expect(readWaits(`${PAGE} Internal apps do not require a review.`)).toContain("documented");
  });

  test("an own app also gets its place in Composio, before anybody connects", () => {
    const { steps } = prepare((draft) => {
      for (const step of draft.steps) {
        if (!/auth config/i.test(`${step.title} ${step.action}`)) continue;
        Object.assign(step, { title: "Register an app", action: "Register an app in the console." });
      }
    }, PAGE);
    const at = steps.findIndex(({ id }) => id === "own-auth-config");
    expect(at).toBeGreaterThan(-1);
    expect(steps[at]).toMatchObject({ performer: "you", appliesTo: { routes: ["own-app"] } });
    const first = steps.findIndex(({ phase }) => phase === "validation");
    expect(at).toBeLessThan(first);
  });
});

// Each of these was found by an independent review of this code.
describe("untrusted text", () => {
  test.each([
    ["links without an end", "[a]("],
    ["brackets", "["],
    ["images", "!["],
    ["tags", "<a "],
    ["empty links", "[ ]("],
  ])("a page full of %s does not block the server", async (_, part) => {
    const text = part.repeat(Math.ceil(500_000 / part.length));
    const start = performance.now();
    const cleaned = cleanPage(text);
    chooseExcerpts([{ url: "https://x.example/a", text: cleaned }], { total: 45_000, perPage: 11_000 });
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  test("a correction cannot reach outside of the guide", () => {
    const answer = JSON.stringify({ outcome: "guide", explanation: "Yes.", guide: { steps: [{ id: "a" }] } });
    for (const path of ["__proto__.toString", "steps.__proto__.x", "constructor.prototype.x", "steps.0.constructor.name", "steps.-1", "steps.1e0"]) {
      expect(applyPatch(answer, JSON.stringify({ changes: [{ path, value: "x" }] }))).toBeNull();
    }
    expect(String({})).toBe("[object Object]");
    expect(findFailedParts(answer, ["toString.x: Required"])).toBeNull();
  });
});

describe("a repair never adds certainty", () => {
  test("doubts about OAuth from the later research stay", () => {
    const { guide } = repair((g) => (g.app.oauth.evidence = { label: "uncertain", refs: [] }));
    expect(guide.app.oauth.evidence.label).toBe("uncertain");
  });

  test("missing permissions come from the notes, or stay a problem", () => {
    const lose = (g: Loose) => delete g.capabilities[0].scopes;
    expect(repair(lose).guide.capabilities[0].scopes).toEqual(createAnswer().guide.capabilities[0].scopes);
    const { text } = repair(lose, { ...known, capabilities: [] });
    expect(readProblems(text).join()).toContain("scopes");
  });

  test("a list that is missing is not the same as an empty one", () => {
    const { text } = repair((g) => delete g.conflicts);
    expect(readProblems(text).join()).toContain("conflicts");
  });

  test("the name of a permission is never changed", () => {
    const { guide } = repair((g) => (g.capabilities[0].scopes = [{ id: "Notes:Read_All", heldBy: "user" }]));
    expect(guide.capabilities[0].scopes).toEqual([{ id: "Notes:Read_All", identity: "user" }]);
  });

  test("a review keeps its details, and one without details is a problem", () => {
    const find = (g: Loose) => g.steps.find(({ id }: Loose) => id === "submit-review");
    const { guide } = repair((g) => (find(g).phase = "setup"));
    expect(find(guide)).toMatchObject({ phase: "approval", approval: { kind: "provider-review" } });
    const { text } = repair((g) => (find(g).approval = null));
    expect(readProblems(text).length).toBeGreaterThan(0);
  });

  test("a page of somebody else is not called the provider's", () => {
    const url = "https://notes-oauth-help.example/start";
    const { guide } = repair(() => {}, { ...known, oauthSourceUrls: [url] });
    expect(guide.sources.find((source: Loose) => source.url === url).publisher).toBe("other");
  });
});

describe("what an excerpt must not lose", () => {
  const url = "https://x.example/plans";
  test.each([
    "OAuth apps are available on Business and Enterprise plans.",
    "This is only offered on paid plans.",
    "You need a Pro subscription to create integrations.",
    "OAuth clients are limited to 100 users before a review.",
  ])("%s", (sentence) => {
    const text = `Welcome to our documentation pages.\n\n${sentence}\n\nThe weather is nice.`;
    const chosen = chooseExcerpts([{ url, text }], { total: 5_000, perPage: 5_000 });
    expect(chosen.get(url)).toContain(sentence);
  });

  test("two pages that disagree on a number are both kept", () => {
    const write = (days: number) => `After you submit your app for review, the review usually takes ${days} business days to finish.`;
    const pages = [5, 20].map((days) => ({ url: `https://x.example/${days}`, text: write(days) }));
    const chosen = [...chooseExcerpts(pages, { total: 5_000, perPage: 5_000 }).values()].join("\n");
    expect(chosen).toContain("5 business days");
    expect(chosen).toContain("20 business days");
  });
});

describe("the correction finds the right place", () => {
  const app = { id: "sample-notes", name: "Sample Notes", domain: "notes.example" };
  const readDraft = () => {
    const guide = createSampleGuide({ ...app, slug: "SAMPLE_NOTES", hasManagedOAuth: true });
    const output = readOutput(JSON.stringify({ outcome: "guide", explanation: "Yes.", guide }), "2026-12-27");
    if (output.outcome !== "guide") throw new Error("The example is broken");
    return output.draft;
  };
  const prepareDraft = (draft: GuideDraft) =>
    prepareGuide({
      draft,
      app,
      pages: draft.sources.map(({ url, title }) => ({ url, title, via: "read" as const })),
      facts,
    });
  const withoutConfig = (draft: GuideDraft) => {
    for (const step of draft.steps) {
      if (!step.appliesTo.routes.includes("managed") || step.phase !== "setup") continue;
      Object.assign(step, { title: "Prepare", action: "Prepare the workspace." });
    }
  };

  test("although the application inserted steps before it", () => {
    const draft = readDraft();
    withoutConfig(draft);
    const at = draft.steps.findIndex(({ appliesTo, phase }) => phase === "setup" && appliesTo.routes.includes("own-app"));
    draft.steps[at].appliesTo.capabilities = ["unknown-capability"];
    const result = prepareDraft(draft);
    expect(result.isUsable ? [] : result.problems.join()).toContain(`steps.${at}.`);
  });

  test("an added step never takes an ID that is already used", () => {
    const draft = readDraft();
    withoutConfig(draft);
    draft.steps.find(({ phase }) => phase === "validation")!.id = "managed-auth-config";
    const result = prepareDraft(draft);
    expect(result.isUsable && result.guide.steps.some(({ id }) => id === "managed-auth-config-added")).toBe(true);
  });

  test("designing a consent screen is not giving consent", () => {
    const draft = readDraft();
    draft.steps = draft.steps.filter(
      ({ title, action, phase }) => phase === "validation" || !/connect|consent|authoriz/i.test(`${title} ${action}`),
    );
    draft.steps[0].action += " Then fill in the OAuth consent screen.";
    const result = prepareDraft(draft);
    expect(result.isUsable && result.guide.steps.some(({ id }) => id.startsWith("connect-account-"))).toBe(true);
  });
});
