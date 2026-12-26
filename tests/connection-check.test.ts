import { describe, expect, test } from "vitest";
import { checkConnection, findReasonsOff } from "@/lib/connection-check";

const ENV = {
  RESEARCH_PROVIDER: "anthropic",
  SUPABASE_URL: "https://private-ref.supabase.co",
  SUPABASE_SECRET_KEY: "sb_secret_private",
  ANTHROPIC_API_KEY: "sk-ant-private",
};
const PRIVATE = /private|PRIVATE/;

type Answer = { status?: number; body: unknown };

const GOOD: Record<string, Answer> = {
  "/rest/v1/generated_guides": { body: [] },
  "/rest/v1/rpc/get_research_spending": { body: 1.25 },
  "/v1/models/claude-opus-5-6": { body: { id: "claude-opus-5-6", type: "model" } },
};

function mock(answers: Record<string, Answer> = {}) {
  const requests: { method: string; url: URL; body: unknown }[] = [];
  const send: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    requests.push({ method: init?.method ?? "GET", url, body: init?.body });
    const { status = 200, body } = { ...GOOD, ...answers }[url.pathname] ?? {
      status: 404,
      body: {},
    };
    return Response.json(body, { status, headers: { "x-private": "private" } });
  };
  return { requests, send };
}

describe("the connection check", () => {
  test("passes with three GET requests that read no records", async () => {
    const { requests, send } = mock();
    const checks = await checkConnection(ENV, send);
    expect(checks.map(({ isOk }) => isOk)).toEqual([true, true, true]);
    expect(requests.map(({ url }) => url.pathname).sort()).toEqual(
      Object.keys(GOOD).sort(),
    );
    for (const { method, body } of requests) {
      expect(method).toBe("GET");
      expect(body ?? null).toBeNull();
    }
    const guides = requests.find(({ url }) => /guides/.test(url.pathname));
    expect(guides?.url.searchParams.get("limit")).toBe("0");
    expect(JSON.stringify(checks)).not.toContain("1.25");
  });

  test.each([
    [401, undefined, /Copy SUPABASE_SECRET_KEY again/],
    [401, "42501", /is the secret key/],
    [404, "PGRST205", /Apply the migration/],
    [404, "PGRST202", /Apply the migration/],
    [406, "PGRST106", /exposed schemas/],
    [500, undefined, /project is running/],
  ])("explains a database answer %s %s", async (status, code, expected) => {
    const body = { code, message: "private message", details: "private" };
    const { send } = mock({
      "/rest/v1/generated_guides": { status, body },
      "/rest/v1/rpc/get_research_spending": { status, body },
    });
    const [guides, budget, model] = await checkConnection(ENV, send);
    for (const check of [guides, budget]) {
      expect(check).toMatchObject({ isOk: false, status: `HTTP ${status}` });
      expect(check.nextAction).toMatch(expected);
      expect(JSON.stringify(check)).not.toMatch(PRIVATE);
    }
    expect(model.isOk).toBe(true);
  });

  test.each([
    [401, /Copy ANTHROPIC_API_KEY again/],
    [404, /may use claude-opus-5-6/],
    [529, /try again/],
  ])("explains a Claude answer %s without a repeat", async (status, expected) => {
    const { requests, send } = mock({
      "/v1/models/claude-opus-5-6": {
        status,
        body: { error: { type: "x", message: "private message" } },
      },
    });
    const model = (await checkConnection(ENV, send))[2];
    expect(model).toMatchObject({ isOk: false, status: `HTTP ${status}` });
    expect(model.nextAction).toMatch(expected);
    expect(JSON.stringify(model)).not.toMatch(PRIVATE);
    expect(requests.filter(({ url }) => /models/.test(url.pathname))).toHaveLength(1);
  });

  test("shows no error text when nothing answers", async () => {
    let count = 0;
    const checks = await checkConnection(ENV, async () => {
      count += 1;
      throw new Error("private address");
    });
    expect(count).toBe(3);
    for (const check of checks) {
      expect(check).toMatchObject({ isOk: false, status: "No answer" });
      expect(JSON.stringify(check)).not.toMatch(PRIVATE);
    }
  });

  test.each([
    ["nothing is set", {}],
    ["the address has a path", { ...ENV, SUPABASE_URL: `${ENV.SUPABASE_URL}/rest/v1/` }],
    ["the address is not encrypted", { ...ENV, SUPABASE_URL: "http://private.example" }],
    ["the key is the public one", { ...ENV, SUPABASE_SECRET_KEY: "sb_publishable_private" }],
  ])("sends nothing to the database if %s", async (_, env) => {
    const { requests, send } = mock();
    const checks = await checkConnection(env, send);
    expect(checks.slice(0, 2).every(({ isOk }) => !isOk)).toBe(true);
    expect(JSON.stringify(checks)).not.toMatch(PRIVATE);
    expect(requests.some(({ url }) => /rest/.test(url.pathname))).toBe(false);
  });
});

describe("the check for the free pilot", () => {
  const FREE = {
    ...ENV,
    RESEARCH_PROVIDER: "gemini",
    GEMINI_MODEL: "gemini-3.8-flash",
    GEMINI_API_KEY: "gemini-private",
    TAVILY_API_KEY: "tavily-private",
    GEMINI_RESEARCH_ENABLED: "false",
    DAILY_RESEARCH_BUDGET_USD: "0",
    RESEARCH_RUN_LIMIT_USD: "0",
  };
  const MODEL = "/v1beta/models/gemini-3.8-flash";
  const GOOD_FREE: Record<string, Answer> = {
    [MODEL]: {
      body: {
        name: "models/gemini-3.8-flash",
        supportedGenerationMethods: ["generateContent"],
      },
    },
    "/usage": {
      body: { account: { plan_usage: 777, plan_limit: 1000, paygo_limit: 0 } },
    },
  };

  test("the default checks 3.6 and an invalid override never reaches Google", async () => {
    const endpoint = "/v1beta/models/gemini-3.6-flash";
    const { send, requests } = mock({
      ...GOOD_FREE,
      [endpoint]: {
        body: { name: "models/gemini-3.6-flash", supportedGenerationMethods: ["generateContent"] },
      },
    });
    expect((await checkConnection({ ...FREE, GEMINI_MODEL: undefined }, send))[2].isOk).toBe(true);
    expect((await checkConnection({ ...FREE, GEMINI_MODEL: "invalid" }, send))[2].isOk).toBe(false);
    expect(requests.filter(r => r.url.pathname.includes("/models/"))).toHaveLength(1);
  });

  test("only reads, works while research is off and never asks Anthropic", async () => {
    const { requests, send } = mock(GOOD_FREE);
    const checks = await checkConnection(FREE, send);
    expect(checks.map(({ isOk }) => isOk)).toEqual([
      true, true, true, true, null, null, null,
    ]);
    expect(requests.map(({ url }) => url.pathname).sort()).toEqual([
      "/rest/v1/generated_guides",
      "/rest/v1/rpc/get_research_spending",
      "/usage",
      MODEL,
    ]);
    expect(requests.every(({ method, body }) => method === "GET" && !body)).toBe(true);
    expect(JSON.stringify(checks)).not.toMatch(/private|777/i);
  });

  test.each([
    [{ [MODEL]: { status: 400, body: {} } }, 2, /Copy GEMINI_API_KEY again/],
    [{ [MODEL]: { status: 404, body: {} } }, 2, /may use gemini-3.8-flash/],
    [{ [MODEL]: { body: { name: "models/other" } } }, 2, /Do not start/],
    [{ "/usage": { status: 401, body: {} } }, 3, /Copy TAVILY_API_KEY again/],
    [{ "/usage": { body: { account: { paygo_limit: 100 } } } }, 3, /Switch it off/],
    [{ "/usage": { body: { account: { plan_usage: 9, plan_limit: 9 } } } }, 3, /credits renew/],
  ] as [Record<string, Answer>, number, RegExp][])(
    "explains %j",
    async (answers, index, expected) => {
      const { send } = mock({ ...GOOD_FREE, ...answers });
      const check = (await checkConnection(FREE, send))[index];
      expect(check.isOk).toBe(false);
      expect(check.nextAction).toMatch(expected);
    },
  );

  test("does not take a missing pay-as-you-go limit as proof", async () => {
    const { send } = mock({ ...GOOD_FREE, "/usage": { body: { account: {} } } });
    const tavily = (await checkConnection(FREE, send))[3];
    expect(tavily).toMatchObject({ isOk: true });
    expect(tavily.nextAction).toMatch(/did not say/);
  });

  test("contacts no provider without a valid selection", async () => {
    const { requests, send } = mock(GOOD_FREE);
    const checks = await checkConnection({ ...FREE, RESEARCH_PROVIDER: "google" }, send);
    expect(checks.at(-1)).toMatchObject({ isOk: false, status: "Not sent" });
    expect(requests.every(({ url }) => url.pathname.startsWith("/rest/"))).toBe(true);
  });

  test("names what keeps the pilot off, without any value", () => {
    expect(findReasonsOff(FREE)).toEqual(["GEMINI_RESEARCH_ENABLED must be true"]);
    expect(findReasonsOff({ ...FREE, GEMINI_RESEARCH_ENABLED: "true" })).toEqual([]);
  });
});

test("paid research needs the provider and all five settings", () => {
  const all = {
    ...ENV,
    DAILY_RESEARCH_BUDGET_USD: "10",
    RESEARCH_RUN_LIMIT_USD: "10",
  };
  expect(findReasonsOff(all)).toEqual([]);
  for (const name of Object.keys(all)) {
    const env = { ...all, [name]: name.endsWith("USD") ? "0" : "" };
    expect(findReasonsOff(env)).not.toEqual([]);
  }
});
