import { afterEach, describe, expect, test, vi } from "vitest";
import {
  MOCK_RESEARCH,
  mockAnswer,
  mockFetch,
  mockResearcher,
  mockText,
} from "@/eval/mock";
import { createMemoryBudget } from "@/lib/research/budget";
import {
  buildRequest,
  calculateCost,
  createResearcher,
  readPaidConfig,
} from "@/lib/research/claude";
import { readOutput, researchOutputSchema } from "@/lib/research/output";

const request = buildRequest("Research Acme Notes.", researchOutputSchema);
const soon = () => AbortSignal.timeout(5_000);

afterEach(() => void vi.unstubAllEnvs());

describe("paid research", () => {
  test.each([
    [undefined, "10"],
    ["", "10"],
    ["key", undefined],
    ["key", ""],
    ["key", "0"],
    ["key", "-5"],
    ["key", "ten"],
    ["key", "Infinity"],
  ])("is off with key %j and budget %j", (apiKey, budget) => {
    expect(
      readPaidConfig({
        RESEARCH_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: apiKey,
        DAILY_RESEARCH_BUDGET_USD: budget,
        RESEARCH_RUN_LIMIT_USD: "5",
      }),
    ).toBeNull();
    // The limit for one run is just as necessary as the one for the day.
    expect(
      readPaidConfig({
        RESEARCH_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: apiKey,
        DAILY_RESEARCH_BUDGET_USD: "5",
        RESEARCH_RUN_LIMIT_USD: apiKey ? budget : "5",
      }),
    ).toBeNull();
  });

  test("is on with a key and both limits above 0", () => {
    expect(
      readPaidConfig({
        RESEARCH_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "key",
        DAILY_RESEARCH_BUDGET_USD: "7.5",
        RESEARCH_RUN_LIMIT_USD: "2.5",
      }),
    ).toEqual({ apiKey: "key", limits: { dailyUsd: 7.5, perRunUsd: 2.5 } });
  });
});

test.each([undefined, "", "gemini", "claude", "Anthropic"])(
  "the provider %j never leads to paid research",
  (provider) => {
    expect(
      readPaidConfig({
        RESEARCH_PROVIDER: provider,
        ANTHROPIC_API_KEY: "key",
        DAILY_RESEARCH_BUDGET_USD: "20",
        RESEARCH_RUN_LIMIT_USD: "20",
      }),
    ).toBeNull();
  },
);

describe("the request", () => {
  test("uses the agreed model, limits and no fallback model", () => {
    expect(request).toMatchObject({
      model: "claude-opus-5-6",
      tools: [
        { name: "web_search", max_uses: 12, allowed_callers: ["direct"] },
        { name: "web_fetch", max_uses: 15, allowed_callers: ["direct"] },
      ],
    });
    expect(request).not.toHaveProperty("fallbacks");
  });

  test("uses only JSON schema keywords that structured output supports", () => {
    const found = new Set<string>();
    const visit = (value: unknown, namesAreFields = false) => {
      if (Array.isArray(value)) return value.forEach((item) => visit(item));
      if (value === null || typeof value !== "object") return;
      for (const [key, child] of Object.entries(value)) {
        if (!namesAreFields) found.add(key);
        visit(child, !namesAreFields && ["properties", "$defs"].includes(key));
      }
    };
    visit(request.output_config.format.schema);
    const supported = [
      "$defs",
      "$ref",
      "additionalProperties",
      "anyOf",
      "const",
      "description",
      "enum",
      "format",
      "items",
      "minItems",
      "properties",
      "required",
      "type",
    ];
    expect([...found].filter((key) => !supported.includes(key))).toEqual([]);
  });

  test("uses only the given key and the official address", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "other-key");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "other-token");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://example.com");
    const answer = mockFetch([{ content: [mockText("{}")] }]);
    const spy = vi.fn(answer);
    await createResearcher({
      apiKey: "given-key",
      budget: createMemoryBudget({ dailyUsd: 50, perRunUsd: 50 }),
      mockFetch: spy,
    }).ask(request, soon());
    const [url, init] = spy.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(String(url)).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages/);
    expect(headers.get("authorization")).toBe("Bearer given-key");
    expect(headers.get("x-api-key")).toBeNull();
  });
});

describe("the reply", () => {
  test("collects the last text, the pages and the usage", async () => {
    const content = [mockText("Let me check."), ...MOCK_RESEARCH, mockText("{}")];
    const reply = await mockResearcher(mockFetch([{ content }])).ask(
      request,
      soon(),
    );
    expect(reply).toMatchObject({
      text: "{}",
      failure: null,
      pages: [
        { url: "https://developers.acme.com/oauth", via: "search" },
        { url: "https://developers.acme.com/oauth", via: "read" },
      ],
      usage: { requests: 1, inputTokens: 1000, outputTokens: 500, searches: 1 },
    });
  });

  test("resumes a paused search with the same tools and adds up the usage", async () => {
    const requests: { tools: unknown; messages: unknown[] }[] = [];
    const answers = mockFetch(
      [
        { content: MOCK_RESEARCH, stop_reason: "pause_turn" },
        { content: [mockText("{}")] },
      ],
      requests,
    );
    const reply = await mockResearcher(answers).ask(request, soon());
    expect(reply.text).toBe("{}");
    expect(reply.usage).toMatchObject({ requests: 2, inputTokens: 2000 });
    expect(requests[1].messages).toHaveLength(2);
    expect(requests[1].tools).toEqual(requests[0].tools);
  });

  test.each([
    ["refusal", "refused"],
    ["max_tokens", "cut-short"],
    ["schema_enforcement_failed", "schema-not-met"],
  ] as const)("%s gives no answer to use", async (stop_reason, failure) => {
    const answers = mockFetch([{ content: [mockText("{")], stop_reason }]);
    const reply = await mockResearcher(answers).ask(request, soon());
    expect(reply).toMatchObject({ text: null, failure });
    expect(reply.usage.outputTokens).toBe(500);
  });

  test("records a failed request even if a retry makes up for it", async () => {
    const answer = mockFetch([{ content: [mockText("{}")] }]);
    let isFirst = true;
    const flaky: typeof fetch = async (url, init) => {
      if (!isFirst) return answer(url, init);
      isFirst = false;
      return new Response("{}", { status: 529, headers: { "retry-after-ms": "1" } });
    };
    const reply = await mockResearcher(flaky).ask(request, soon());
    expect(reply).toMatchObject({
      text: "{}",
      failure: null,
      failedRequests: ["HTTP 529"],
    });
  });

  test("reports an outage after its retries as a service error", async () => {
    const down: typeof fetch = async () =>
      new Response("{}", { status: 503, headers: { "retry-after-ms": "1" } });
    const reply = await mockResearcher(down).ask(request, soon());
    expect(reply).toMatchObject({ text: null, failure: "service-error" });
    expect(reply.failedRequests).toEqual(["HTTP 503", "HTTP 503", "HTTP 503"]);
  });

  test("reports a timeout and a rejected request separately", async () => {
    const never: typeof fetch = (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const late = await mockResearcher(never).ask(
      request,
      AbortSignal.timeout(20),
    );
    expect(late).toMatchObject({ failure: "timeout", failedRequests: [] });

    const reject: typeof fetch = async () =>
      Response.json(
        { type: "error", error: { type: "invalid_request_error", message: "No" } },
        { status: 400 },
      );
    const rejected = await mockResearcher(reject).ask(request, soon());
    expect(rejected).toMatchObject({ text: null, failure: "rejected" });
    expect(rejected.errorMessage).toContain("400");
  });

  test("only a researcher without a mock can report measured results", () => {
    expect(mockResearcher(mockFetch([])).kind).toBe("mocked");
    expect(createResearcher({ apiKey: "key", budget: createMemoryBudget({ dailyUsd: 1, perRunUsd: 1 }) }).kind).toBe("measured");
  });
});

test("cost adds tokens and searches at list prices", () => {
  expect(
    calculateCost({
      requests: 1,
      inputTokens: 100_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 100_000,
      outputTokens: 10_000,
      searches: 10,
      pageReads: 5,
    }),
  ).toBeCloseTo(0.4 + 0.2 + 0.5 + 0.2 + 0.1);
});

describe("reading the answer", () => {
  const read = (answer: unknown) =>
    readOutput(JSON.stringify(answer), "2026-12-24");

  test("the application adds the dates and the unverified status", () => {
    const result = read(mockAnswer());
    expect(result).toMatchObject({
      outcome: "guide",
      problems: [],
      draft: {
        attempts: [],
        metadata: {
          origin: "generated",
          verification: "unverified",
          quality: "complete",
          lastResearched: "2026-12-24",
        },
      },
    });
  });

  test("a warning makes the guide partial", () => {
    const answer = mockAnswer();
    answer.guide.warnings = ["Approval could not be confirmed."];
    expect(read(answer)).toMatchObject({
      draft: { metadata: { quality: "partial" } },
    });
  });

  test("a claim marked Tested is a problem, but can still be evaluated", () => {
    const answer = mockAnswer();
    answer.guide.app.oauth.evidence.label = "tested";
    expect(read(answer)).toMatchObject({
      outcome: "guide",
      problems: ["app.oauth.evidence: Only a recorded attempt can support this label"],
    });
  });

  test("a stop is not a guide", () => {
    const answer = { outcome: "ambiguous", explanation: "Two apps.", guide: null };
    expect(read(answer)).toMatchObject({ outcome: "stopped", reason: "ambiguous" });
  });

  test("unreadable answers are invalid", () => {
    expect(readOutput("{", "2026-12-24").outcome).toBe("invalid");
    expect(read({ ...mockAnswer(), guide: null }).outcome).toBe("invalid");
    expect(read({ ...mockAnswer(), verified: true }).outcome).toBe("invalid");
  });
});
