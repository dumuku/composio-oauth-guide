import { describe, expect, test } from "vitest";
import { mockFetch, mockResearcher, mockText } from "@/eval/mock";
import {
  createMemoryBudget,
  estimateUpperCost,
  type Refusal,
  type Reservation,
} from "@/lib/research/budget";
import { buildRequest, calculateCost } from "@/lib/research/claude";
import { researchOutputSchema } from "@/lib/research/output";
import { createMemoryStore } from "@/lib/store/memory";
import { createSupabaseStore } from "@/lib/store/supabase";

const request = buildRequest("Research Acme Notes.", researchOutputSchema);
const signal = () => AbortSignal.timeout(5_000);
const answer = { content: [mockText("{}")] };

/** The same limit for the day and for the run. */
const allow = (usd: number) => ({ dailyUsd: usd, perRunUsd: usd });

function open(answer: Reservation | Refusal): Reservation {
  if ("refusal" in answer) throw new Error(`Refused: ${answer.refusal}`);
  return answer;
}

describe("the reservation", () => {
  test("covers a request that uses every limit", () => {
    const limits = {
      promptTokens: 10_000,
      outputTokens: 64_000,
      searches: 12,
      pageReads: 15,
      maxTokensPerPage: 20_000,
    };
    // Everything written to the cache once and read again after every tool.
    const context = 10_000 + 12 * 10_000 + 15 * 20_000;
    expect(estimateUpperCost(limits)).toBeGreaterThan(
      calculateCost({
        requests: 1,
        inputTokens: 0,
        cacheWriteTokens: context,
        cacheReadTokens: context * 27,
        outputTokens: 64_000,
        searches: 12,
        pageReads: 15,
      }),
    );
  });

  test("is replaced by the reported usage", async () => {
    const ledger = { spentUsd: 0 };
    const seen: number[] = [];
    const budget = createMemoryBudget(allow(50), ledger, ({ spentUsd }) => seen.push(spentUsd));
    await mockResearcher(mockFetch([answer]), budget).ask(request, signal());
    expect(seen[0]).toBeGreaterThan(1);
    // 1000 input tokens, 500 output tokens and one search.
    expect(ledger.spentUsd).toBeCloseTo(0.024);
  });

  test("does not fit: the request is never sent", async () => {
    const sent: unknown[] = [];
    const reply = await mockResearcher(
      mockFetch([answer], sent),
      createMemoryBudget(allow(0.5)),
    ).ask(request, signal());
    expect(reply).toMatchObject({ text: null, failure: "over-run-limit" });
    expect(sent).toEqual([]);
  });

  test.each([0, -1, NaN])("a budget of %s allows nothing", async (limit) => {
    expect(await createMemoryBudget(allow(limit)).reserve(0.01)).toHaveProperty(
      "refusal",
    );
  });

  test("a resumed request needs its own", async () => {
    const sent: unknown[] = [];
    const first = estimateUpperCost({
      promptTokens: JSON.stringify(request).length / 2 + 1,
      outputTokens: 64_000,
      searches: 12,
      pageReads: 15,
      maxTokensPerPage: 20_000,
    });
    const reply = await mockResearcher(
      mockFetch([{ ...answer, stop_reason: "pause_turn" }, answer], sent),
      createMemoryBudget(allow(first + 0.01)),
    ).ask(request, signal());
    expect(reply.failure).toBe("over-run-limit");
    expect(sent).toHaveLength(1);
    expect(reply.usage.requests).toBe(1);
  });

  test("a repeated request needs its own, and an error costs nothing", async () => {
    const ledger = { spentUsd: 0 };
    const reservations: number[] = [];
    const inner = createMemoryBudget(allow(50), ledger);
    let calls = 0;
    const flaky: typeof fetch = async (url, init) => {
      calls += 1;
      return calls < 3
        ? new Response("{}", { status: 529, headers: { "retry-after-ms": "1" } })
        : mockFetch([answer])(url, init);
    };
    const reply = await mockResearcher(flaky, {
      reserve: (amount) => {
        reservations.push(amount);
        return inner.reserve(amount);
      },
    }).ask(request, signal());
    expect(reply.text).toBe("{}");
    expect(calls).toBe(3);
    expect(reservations).toHaveLength(3);
    expect(ledger.spentUsd).toBeCloseTo(0.024);
  });

  test("stays when the usage was never reported", async () => {
    const ledger = { spentUsd: 0 };
    const never: typeof fetch = (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const reply = await mockResearcher(
      never,
      createMemoryBudget(allow(50), ledger),
    ).ask(request, AbortSignal.timeout(20));
    expect(reply.failure).toBe("timeout");
    expect(ledger.spentUsd).toBeGreaterThan(1);
  });

  test("two requests at once cannot both take the last of it", async () => {
    const budget = createMemoryBudget(allow(10));
    const results = await Promise.all([budget.reserve(6), budget.reserve(6)]);
    expect(results.filter((item) => "refusal" in item)).toEqual([
      { refusal: "run-limit" },
    ]);
  });

  test("can only be closed once", async () => {
    const ledger = { spentUsd: 0 };
    const reservation = open(await createMemoryBudget(allow(10), ledger).reserve(5));
    await reservation.settle(2);
    await reservation.release();
    expect(ledger.spentUsd).toBe(2);
  });
});

describe("the two limits", () => {
  const limits = { dailyUsd: 10, perRunUsd: 4 };

  test("a run stops at its own limit, and another one can still start", async () => {
    const ledger = { spentUsd: 0 };
    const first = createMemoryBudget(limits, ledger);
    open(await first.reserve(3));
    expect(await first.reserve(2)).toEqual({ refusal: "run-limit" });
    open(await createMemoryBudget(limits, ledger).reserve(2));
    expect(ledger.spentUsd).toBe(5);
  });

  test("the website and the evaluation cannot spend the same money", async () => {
    const store = createMemoryStore();
    const website = await store.startRun("acme", "visitor", {
      perVisitor: 1,
      atOnce: 1,
      staleAfterSeconds: 60,
    });
    if (website.status !== "started") throw new Error(website.status);
    const evaluation = await store.startEvaluation("case");
    const day = { dailyUsd: 5, perRunUsd: 4 };
    const answers = await Promise.all([
      store.getBudget(website.runId, day).reserve(3),
      store.getBudget(evaluation, day).reserve(3),
    ]);
    expect(answers.filter((item) => "refusal" in item)).toEqual([
      { refusal: "daily-limit" },
    ]);
    expect(await store.getRemainingUsd(day.dailyUsd)).toBe(2);
  });

  test.each([
    [{ dailyUsd: 0.5, perRunUsd: 50 }, "over-budget"],
    [{ dailyUsd: 50, perRunUsd: 0.5 }, "over-run-limit"],
  ])("%j is reported as %s", async (given, failure) => {
    const budget = createMemoryBudget(given);
    const reply = await mockResearcher(mockFetch([answer]), budget).ask(
      request,
      signal(),
    );
    expect(reply.failure).toBe(failure);
  });
});

describe("unclear costs", () => {
  const cheap = buildRequest("Research Acme.", researchOutputSchema, {
    maxOutputTokens: 100,
    maxSearches: 0,
    maxPageReads: 0,
  });

  test("a request above its reservation stops everything after it", async () => {
    const ledger = { spentUsd: 0, isBlocked: false };
    const sent: unknown[] = [];
    const usage = { input_tokens: 900_000, output_tokens: 100 };
    const researcher = mockResearcher(
      mockFetch([{ ...answer, usage }, answer], sent),
      createMemoryBudget(allow(50), ledger),
    );
    // The answer is paid for, so it is still used.
    expect((await researcher.ask(cheap, signal())).text).toBe("{}");
    expect(ledger.spentUsd).toBeGreaterThan(3);
    expect((await researcher.ask(cheap, signal())).failure).toBe("spending-blocked");
    expect(sent).toHaveLength(1);
    // Also for every other run on the same ledger.
    expect(await createMemoryBudget(allow(50), ledger).reserve(0.01)).toEqual({
      refusal: "blocked",
    });
  });

  test("a cost that cannot be recorded stops the run", async () => {
    const sent: unknown[] = [];
    const researcher = mockResearcher(mockFetch([answer, answer], sent), {
      reserve: async () => ({
        settle: () => Promise.reject(new Error("Database: 500")),
        release: async () => {},
      }),
    });
    expect((await researcher.ask(request, signal())).text).toBe("{}");
    expect((await researcher.ask(request, signal())).failure).toBe("spending-blocked");
    expect(sent).toHaveLength(1);
  });

  test("without a working ledger, nothing is sent", async () => {
    const sent: unknown[] = [];
    const reply = await mockResearcher(mockFetch([answer], sent), {
      reserve: () => Promise.reject(new Error("Database: 500")),
    }).ask(request, signal());
    expect(reply.failure).toBe("spending-blocked");
    expect(sent).toEqual([]);
  });

  test("incomplete usage keeps the whole reservation", async () => {
    const ledger = { spentUsd: 0 };
    const usage = { input_tokens: null, output_tokens: null };
    await mockResearcher(
      mockFetch([{ ...answer, usage }]),
      createMemoryBudget(allow(50), ledger),
    ).ask(request, signal());
    expect(ledger.spentUsd).toBeGreaterThan(1);
  });

  test("an answer that keeps pausing ends", async () => {
    const sent: unknown[] = [];
    const paused = { ...answer, stop_reason: "pause_turn" as const };
    const reply = await mockResearcher(
      mockFetch(Array(20).fill(paused), sent),
      createMemoryBudget(allow(1_000)),
    ).ask(request, signal());
    expect(reply.failure).toBe("service-error");
    expect(sent.length).toBeLessThan(10);
  });

  test("servers in the US only cost more", () => {
    const usage = {
      requests: 1,
      inputTokens: 1_000_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      searches: 1,
      pageReads: 0,
    };
    expect(calculateCost(usage)).toBeCloseTo(4.01);
    expect(calculateCost({ ...usage, isUsOnly: true })).toBeCloseTo(4.41);
  });
});

describe("the database", () => {
  /** Answers like Supabase and records what was asked. */
  function createStore(answers: Record<string, unknown>, status = 200) {
    const calls: { path: string; method?: string; body: unknown }[] = [];
    const store = createSupabaseStore("https://db.example", "secret", async (url, init) => {
      const { pathname } = new URL(String(url));
      const path = pathname.replace("/rest/v1/", "");
      calls.push({
        path,
        method: init?.method,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });
      return Response.json(answers[path] ?? null, { status });
    });
    return { store, calls };
  }

  test("reserves and settles through its own functions", async () => {
    const { store, calls } = createStore({
      "rpc/reserve_research_budget": { status: "reserved", id: "reservation-1" },
    });
    const limits = { dailyUsd: 10, perRunUsd: 5 };
    await open(await store.getBudget("run-1", limits).reserve(4)).settle(0.5);
    expect(calls.map(({ path, body }) => [path, body])).toEqual([
      [
        "rpc/reserve_research_budget",
        { p_run_id: "run-1", p_amount: 4, p_daily_limit: 10, p_run_limit: 5 },
      ],
      ["rpc/settle_research_budget", { p_id: "reservation-1", p_cost: 0.5 }],
    ]);
  });

  test.each(["daily-limit", "run-limit", "blocked"] as const)(
    "passes on the refusal %s",
    async (status) => {
      const { store } = createStore({ "rpc/reserve_research_budget": { status } });
      const budget = store.getBudget("run-1", allow(10));
      expect(await budget.reserve(4)).toEqual({ refusal: status });
    },
  );

  test("an outage or an unknown answer is an error, never a permission", async () => {
    for (const { store } of [createStore({}, 500), createStore({})]) {
      await expect(store.getBudget("run-1", allow(10)).reserve(4)).rejects.toThrow();
    }
  });

  test("registers an evaluation run for the shared budget", async () => {
    const { store, calls } = createStore({ research_runs: { id: "run-9" } });
    expect(await store.startEvaluation("acme")).toBe("run-9");
    expect(calls[0].body).toEqual({ query: "acme", purpose: "evaluation" });
  });

  test("passes the limits when a run starts", async () => {
    const { store, calls } = createStore({
      "rpc/start_research_run": { status: "started", runId: "run-1" },
    });
    const limits = { perVisitor: 5, atOnce: 3, staleAfterSeconds: 150 };
    expect(await store.startRun("acme.com", "hash", limits)).toEqual({
      status: "started",
      runId: "run-1",
    });
    expect(calls[0].body).toEqual({
      p_query: "acme.com",
      p_visitor: "hash",
      p_per_visitor: 5,
      p_at_once: 3,
      p_stale_seconds: 150,
      p_reuse_days: 7,
    });
  });

  test("a stored guide in an old format is not shown", async () => {
    const { store } = createStore({ generated_guides: { guide: { app: {} } } });
    expect(await store.getGuide("acme")).toBeNull();
  });
});
