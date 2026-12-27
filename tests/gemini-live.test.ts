import { describe, expect, test, vi } from "vitest";
import { createSimulation } from "@/dev/simulation";
import { libraryApps } from "@/lib/guides";
import { lookUp, research } from "@/lib/live";
import { readLiveConfig } from "@/lib/live-config";
import { createFreeResearcher } from "@/lib/research/free";
import type { Progress } from "@/lib/research/investigate";
import { createMemoryStore } from "@/lib/store/memory";
import {
  createAnswer,
  createProviders,
  DISCOVERY,
  ENV,
  FINDINGS,
  geminiAnswer,
  RESULTS,
} from "./fixtures/free-providers";

// The whole path of the free pilot, with zero budgets and no Anthropic key.
// Only the answers of Gemini, Tavily and Composio's pages are made up.

function start(providers = createProviders(), store = createMemoryStore()) {
  const config = readLiveConfig(ENV, providers.send);
  if (config?.provider !== "gemini") throw new Error("The pilot is off");
  const progress: Progress[] = [];
  const reports: Record<string, unknown>[] = [];
  const run = (app: string) =>
    research(
      app,
      "visitor",
      {
        ...config,
        store,
        // Without the pause before a repeated request.
        createResearcher: () =>
          createFreeResearcher({ gemini: "gemini-private", tavily: "tavily-private" }, providers.send, 0),
        report: (summary) => reports.push(summary as Record<string, unknown>),
      },
      (event) => progress.push(event),
    );
  return { ...providers, store, run, progress, reports };
}

const failed = (reason: string) => ({ kind: "failed", reason });
const status = (code: number, body: unknown = {}) => Response.json(body, { status: code });

test("an unfamiliar app becomes a guide, and a second visit reuses it", async () => {
  const { run, sent, count, store, progress } = start();
  expect(await run("Sample Notes")).toEqual({
    kind: "guide",
    id: "sample-notes",
    name: "Sample Notes",
    isPartial: false,
  });
  expect(count("googleapis")).toBe(3);
  expect(count("tavily")).toBeGreaterThan(0);
  const guide = await store.getGuide("sample-notes");
  expect(guide?.metadata.verification).toBe("unverified");
  expect(guide?.sources.every(({ via }) => via === "read" || via === "application")).toBe(true);
  expect(progress).toContainEqual(
    expect.objectContaining({ type: "confirmed", maySkipRegistration: true }),
  );

  const before = sent.length;
  expect(await run("notes.example")).toMatchObject({ kind: "guide", id: "sample-notes" });
  expect(sent).toHaveLength(before);
});

test("a website leads to the same guide and is searched on its own domain", async () => {
  const { run, sent } = start();
  expect(await run("https://www.notes.example/x?token=abc#part")).toMatchObject({
    kind: "guide",
    id: "sample-notes",
  });
  expect(sent[0].body.include_domains).toEqual(["notes.example"]);
  expect(JSON.stringify(sent)).not.toContain("abc");
});

describe("what is sent", () => {
  test("every key goes only to its own service, never into a body or the browser", async () => {
    const { run, sent, progress } = start();
    const result = await run("Sample Notes");
    for (const { host, headers, body } of sent) {
      const isGemini = host.includes("googleapis");
      expect(headers.get("x-goog-api-key")).toBe(isGemini ? "gemini-private" : null);
      expect(headers.get("authorization")).toBe(isGemini ? null : "Bearer tavily-private");
      expect(JSON.stringify(body)).not.toMatch(/private|visitor/);
    }
    expect(JSON.stringify([result, progress])).not.toContain("private");
  });

  test("searches and page reads are Basic and stay within the limits", async () => {
    const { run, sent } = start(
      createProviders({
        // Many different pages, more than may be read.
        search: () =>
          Response.json({
            results: Array.from({ length: 10 }, () => ({
              title: "Docs",
              url: `https://developers.notes.example/oauth/${crypto.randomUUID()}`,
              content: "",
            })).concat(RESULTS),
          }),
      }),
    );
    await run("Sample Notes");
    const searches = sent.filter(({ path }) => path === "/search");
    const reads = sent.filter(({ path }) => path === "/extract");
    expect(searches.length).toBeLessThanOrEqual(12);
    for (const { body } of searches) {
      expect(body).toMatchObject({
        search_depth: "basic",
        auto_parameters: false,
        include_answer: false,
      });
    }
    expect(reads.flatMap(({ body }) => body.urls).length).toBeLessThanOrEqual(15);
    for (const { body } of reads) {
      expect(body.extract_depth).toBe("basic");
      expect((body.urls as string[]).length).toBeLessThanOrEqual(5);
    }
  });

  test("Gemini gets no tools, so it cannot search or run anything", async () => {
    const { run, sent } = start();
    await run("Sample Notes");
    const requests = sent.filter(({ host }) => host.includes("googleapis"));
    for (const { path, body } of requests) {
      expect(path).toBe("/v1beta/models/gemini-3.6-flash:generateContent");
      expect(Object.keys(body).sort()).toEqual(["contents", "generationConfig"]);
    }
  });

  test.each([
    "sk-ant-api03-abcdefgh1234",
    "AIzaSyA1234567890abcdefghijk",
    "tvly-dev-abcdef123456",
    "10.0.0.5",
    "localhost",
    "wiki.internal",
    "http://printer.local/admin",
  ])("%s never leaves the application", async (input) => {
    const { run, sent, store } = start();
    const found = await lookUp(input, store, true);
    if (input === "localhost") return expect(found.status).toBe("miss");
    expect(found).toEqual({ status: "invalid" });
    await run(input);
    expect(sent).toEqual([]);
  });

  test("curated apps need no provider", async () => {
    const { run, sent } = start();
    for (const { id, domains } of libraryApps) {
      expect(await run(domains[0])).toMatchObject({ kind: "guide", id });
    }
    expect(sent).toEqual([]);
  });
});

describe("the gate", () => {
  test("an ambiguous name offers a choice after one attempt", async () => {
    const { run, count } = start(
      createProviders({
        gemini: [
          {
            ...DISCOVERY,
            identity: {
              status: "ambiguous",
              name: null,
              domain: null,
              candidates: [
                { name: "Sample Notes", domain: "notes.example" },
                { name: "Other Notes", domain: "other.example" },
                { name: "Invented", domain: "invented.example" },
              ],
            },
          },
        ],
        search: () =>
          Response.json({
            results: [...RESULTS, { title: "Other", url: "https://other.example/", content: "" }],
          }),
      }),
    );
    // A domain that no search found could come from the model's memory.
    expect(await run("Notes")).toEqual({
      kind: "choose",
      candidates: [
        { name: "Sample Notes", domain: "notes.example" },
        { name: "Other Notes", domain: "other.example" },
      ],
    });
    expect(count("googleapis")).toBe(1);
  });

  const unsupported = (sourceUrls: string[]) => ({
    ...DISCOVERY,
    oauth: {
      status: "unsupported",
      explanation: "Every request needs an API key.",
      sourceUrls,
      alternative: "Use an API key.",
    },
  });

  test("missing OAuth needs a page of the provider that was read", async () => {
    // The second page that is read. The first is the official website.
    const { run, count } = start(createProviders({ gemini: [unsupported(["PAGE-2"])] }));
    expect(await run("notes.example")).toMatchObject({
      kind: "unsupported",
      sourceUrls: ["https://developers.notes.example/oauth"],
    });
    expect(count("googleapis")).toBe(1);
  });

  test.each([
    ["an invented page", ["https://developers.notes.example/no-oauth"]],
    ["an unknown ID", ["PAGE-99"]],
    ["nothing", []],
  ])("with %s behind it, it stays unclear", async (_, sourceUrls) => {
    const answer = unsupported(sourceUrls);
    const { run, count } = start(createProviders({ gemini: [answer, answer] }));
    expect(await run("Sample Notes")).toMatchObject({ kind: "unclear", about: "oauth" });
    expect(count("googleapis")).toBe(2);
  });

  test("a page that was only found supports nothing", async () => {
    const answer = { ...DISCOVERY };
    const { run } = start(
      createProviders({
        gemini: [answer, answer],
        extract: (urls) =>
          Response.json({
            results: urls
              .filter((url) => url === "https://notes.example/")
              .map((url) => ({ url, raw_content: "Notes for teams. ".repeat(30) })),
          }),
      }),
    );
    expect(await run("notes.example")).toMatchObject({ kind: "unclear", about: "oauth" });
  });

  test("an address from the model's memory does not identify an app", async () => {
    const answer = {
      ...DISCOVERY,
      identity: { ...DISCOVERY.identity, domain: "remembered.example" },
    };
    const { run } = start(createProviders({ gemini: [answer, answer] }));
    expect(await run("Sample Notes")).toMatchObject({ kind: "unclear", about: "app" });
  });
});

describe("faults", () => {
  test("pages that cannot be opened say nothing about OAuth", async () => {
    const { run, count, store } = start(
      createProviders({
        extract: (urls) =>
          Response.json({
            results: [{ url: urls[0], raw_content: "Please enable JavaScript" }],
            failed_results: urls.slice(1).map((url) => ({ url, error: "blocked" })),
          }),
      }),
    );
    expect(await run("Sample Notes")).toEqual(failed("unreadable"));
    expect(count("googleapis")).toBe(0);
    // It is not remembered, so the next attempt starts again.
    expect([...store.runs.values()]).toHaveLength(1);
    expect(await run("Sample Notes")).toEqual(failed("unreadable"));
    expect([...store.runs.values()]).toHaveLength(2);
  });

  test.each([429, 432, 433])("Tavily's status %s stops the run", async (code) => {
    const { run, count } = start(createProviders({ search: () => status(code) }));
    expect(await run("Sample Notes")).toEqual(failed("quota"));
    expect(count("googleapis")).toBe(0);
    expect(count("tavily")).toBeLessThanOrEqual(3);
  });

  test("an outage of the search is not an answer", async () => {
    const { run } = start(createProviders({ search: () => status(500) }));
    expect(await run("Sample Notes")).toEqual(failed("service"));
  });

  test.each([
    [429, {}, "quota", 1],
    [403, {}, "setup", 1],
    [400, { error: { message: "API key not valid", status: "INVALID_ARGUMENT" } }, "setup", 1],
    [404, {}, "setup", 1],
    [503, {}, "service", 3],
  ])("Gemini's status %s is not repeated without end", async (code, body, reason, attempts) => {
    const gemini = Array.from({ length: 5 }, () => status(code, body));
    const { run, count, reports, store } = start(createProviders({ gemini }));
    expect(await run("Sample Notes")).toEqual(failed(reason));
    expect(count("googleapis")).toBe(attempts);
    expect(reports[0]).toMatchObject({ requests: attempts, costUsd: null });
    expect(await store.listApps()).toEqual([]);
  });

  test("a quota that runs out later keeps earlier guides", async () => {
    const providers = createProviders({
      gemini: [DISCOVERY, FINDINGS, createAnswer(), DISCOVERY, status(429)],
    });
    const { run, store } = start(providers);
    await run("Sample Notes");
    expect(await run("Unknown Tool")).toMatchObject({ kind: "guide", id: "sample-notes" });
    expect(await store.getGuide("sample-notes")).not.toBeNull();
  });

  test("a slow service ends at the time limit", async () => {
    const providers = createProviders();
    const config = readLiveConfig(ENV, (url, init) =>
      String(url).includes("googleapis")
        ? new Promise((_, reject) =>
            init?.signal?.addEventListener("abort", () => reject(new Error("late"))),
          )
        : providers.send(url, init),
    );
    if (!config) throw new Error("The pilot is off");
    const store = createMemoryStore();
    const quiet = { ...config, store, timeoutMs: 80, report: () => {} };
    expect(await research("Sample Notes", "v", quiet, () => {})).toEqual(failed("timeout"));
  });

  test("two equal requests at once lead to one run", async () => {
    const providers = createProviders();
    // A real provider never answers before the second request has arrived.
    const send: typeof fetch = async (...request) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return providers.send(...request);
    };
    const { run, count } = start({ ...providers, send });
    const results = await Promise.all([run("Sample Notes"), run("sample  notes")]);
    expect(results).toContainEqual(failed("running"));
    expect(count("googleapis")).toBe(3);
  });
});

describe("the one correction", () => {
  test("repairs invalid JSON without another search", async () => {
    const { run, count, sent } = start(
      createProviders({ gemini: [DISCOVERY, "{ broken", FINDINGS, createAnswer()] }),
    );
    expect(await run("Sample Notes")).toMatchObject({ kind: "guide" });
    expect(count("googleapis")).toBe(4);
    const lastSearch = sent.findLastIndex(({ host }) => host.includes("tavily"));
    const second = sent.findIndex(({ body }) => JSON.stringify(body).includes("# Correction"));
    expect(second).toBeGreaterThan(lastSearch);
  });

  test("is not available twice", async () => {
    const { run, count } = start(
      createProviders({ gemini: [DISCOVERY, "{ broken", FINDINGS, "{ broken", createAnswer()] }),
    );
    expect(await run("Sample Notes")).toEqual(failed("unusable"));
    expect(count("googleapis")).toBe(4);
  });

  test("sends the format as text if a schema is rejected", async () => {
    const { run, sent } = start(
      createProviders({
        gemini: [status(400, { error: { message: "too many states" } }), DISCOVERY, FINDINGS, createAnswer()],
      }),
    );
    expect(await run("Sample Notes")).toMatchObject({ kind: "guide" });
    const configs = sent.flatMap(({ body }) =>
      body.generationConfig ? [Object.keys(body.generationConfig)] : [],
    );
    expect(configs.map((keys) => keys.includes("responseJsonSchema"))).toEqual([
      true, false, false, false,
    ]);
    expect(JSON.stringify(sent.at(-1)?.body)).toContain("type Answer");
  });

  test("the small formats are enforced, the large one is also explained", async () => {
    const { run, sent } = start();
    await run("Sample Notes");
    const requests = sent.filter(({ host }) => host.includes("googleapis"));
    const isEnforced = requests.map(({ body }) =>
      JSON.stringify(body.generationConfig).includes("responseJsonSchema"),
    );
    expect(isEnforced).toEqual([true, true, true]);
    expect(JSON.stringify(requests[1].body)).not.toContain("type Answer");
    expect(JSON.stringify(requests[2].body)).toContain("type Answer");
  });

  test("an answer that was cut short is not used", async () => {
    const cut = geminiAnswer("{", "MAX_TOKENS");
    const { run } = start(createProviders({ gemini: [cut, DISCOVERY, FINDINGS, createAnswer()] }));
    expect(await run("Sample Notes")).toMatchObject({ kind: "guide" });
  });

  test("a source that was never read makes the guide partial", async () => {
    const bad = createAnswer();
    // Not the page about OAuth itself, because no guide can do without it.
    bad.guide.sources[2].url = "https://developers.notes.example/invented";
    const { run, store } = start(
      createProviders({ gemini: [DISCOVERY, FINDINGS, bad, structuredClone(bad)] }),
    );
    expect(await run("Sample Notes")).toMatchObject({ kind: "guide", isPartial: true });
    const guide = await store.getGuide("sample-notes");
    expect(JSON.stringify(guide)).not.toContain("/invented");
    expect(guide?.metadata.warnings.join(" ")).toMatch(/never opened/);
  });

  test("a claim marked Tested blocks the guide", async () => {
    const bad = createAnswer();
    Object.assign(bad.guide.app.oauth.evidence, { label: "tested" });
    const { run } = start(
      createProviders({ gemini: [DISCOVERY, FINDINGS, bad, structuredClone(bad)] }),
    );
    expect(await run("Sample Notes")).toEqual(failed("unusable"));
  });
});

test("the report has numbers and codes, and says what nobody measured", async () => {
  const { run, reports, store } = start();
  await run("Sample Notes");
  expect(reports).toHaveLength(1);
  expect(reports[0]).toMatchObject({
    outcome: "guide",
    isPartial: false,
    requests: 3,
    costUsd: null,
    problems: [],
    diagnostics: {
      provider: "gemini",
      model: "gemini-3.6-flash",
      inputTokens: 3000,
      outputTokens: 1200,
      thoughtTokens: 300,
      billing: "not measured",
    },
  });
  expect(JSON.stringify(reports)).not.toMatch(/private|Sample|https/);
  expect([...store.runs.values()][0].record).toMatchObject({ costUsd: null });
});

describe("switching the pilot on", () => {
  test.each(Object.keys(ENV).filter((name) => name !== "RESEARCH_TIMEOUT_MS"))(
    "stays off without %s, and never moves to Anthropic",
    (name) => {
      const env = { ...ENV, ANTHROPIC_API_KEY: "key", [name]: "" };
      expect(readLiveConfig(env)).toBeNull();
    },
  );

  test.each([
    { GEMINI_MODEL: "unknown" },
    { GEMINI_MODEL: "" },
    { RESEARCH_PROVIDER: "Gemini Pro" },
    { GEMINI_RESEARCH_ENABLED: "1" },
    { DAILY_RESEARCH_BUDGET_USD: "5" },
    { RESEARCH_RUN_LIMIT_USD: "-1" },
    { SUPABASE_URL: "http://database.example" },
    { SUPABASE_SECRET_KEY: "sb_publishable_x" },
    { NODE_ENV: "production" },
  ])("stays off with %j", (change) => {
    expect(readLiveConfig({ ...ENV, ...change })).toBeNull();
  });

  test.each(["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"])("pins every stage to %s", async model => {
    const providers = createProviders();
    const config = readLiveConfig({ ...ENV, GEMINI_MODEL: model }, providers.send);
    if (config?.provider !== "gemini") throw new Error("Missing provider");
    const store = createMemoryStore();
    await research("Sample Notes", "visitor", { ...config, store, report: () => {} }, () => {});
    const calls = providers.sent.filter(r => r.host.includes("googleapis"));
    expect(calls.map(r => r.path)).toEqual(Array(3).fill(`/v1beta/models/${model}:generateContent`));
  });

  test("ignores other Google settings on this machine", async () => {
    vi.stubEnv("GOOGLE_API_KEY", "ambient");
    vi.stubEnv("GOOGLE_GENAI_USE_VERTEXAI", "true");
    vi.stubEnv("GOOGLE_APPLICATION_CREDENTIALS", "ambient.json");
    const { run, sent } = start();
    await run("Sample Notes");
    vi.unstubAllEnvs();
    expect(new Set(sent.map(({ host }) => host))).toEqual(
      new Set(["api.tavily.com", "generativelanguage.googleapis.com"]),
    );
    expect(sent.some(({ headers }) => [...headers.values()].includes("ambient"))).toBe(false);
  });

  test("the simulation stays separate", () => {
    expect(createSimulation().provider).toBe("anthropic");
  });
});
