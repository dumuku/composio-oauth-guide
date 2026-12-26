import { afterEach, describe, expect, test, vi } from "vitest";
import { GET, POST } from "@/app/api/research/route";
import { readLiveConfig, readTimeout } from "@/lib/live-config";
import { isSimulation } from "@/lib/simulation-mode";

// The route as a visitor reaches it, without a key, a budget or a database.
// Any request to another server would fail the test.

vi.mock("next/server", () => ({ after: () => {} }));

const network = vi.fn(() => {
  throw new Error("No request may leave");
});
vi.stubGlobal("fetch", network);

const COMPLETE = {
  RESEARCH_PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "example-key",
  DAILY_RESEARCH_BUDGET_USD: "10",
  RESEARCH_RUN_LIMIT_USD: "5",
  SUPABASE_URL: "https://database.example",
  SUPABASE_SECRET_KEY: "example-secret",
};

afterEach(() => {
  vi.unstubAllEnvs();
  network.mockClear();
});

function switchOff() {
  for (const name of Object.keys(COMPLETE)) vi.stubEnv(name, "");
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("https://guides.example/api/research", {
      method: "POST",
      headers: { host: "guides.example", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe("switching live research on", () => {
  test("needs a key, a budget and a database", () => {
    expect(readLiveConfig(COMPLETE)).toMatchObject({
      limits: { dailyUsd: 10, perRunUsd: 5 },
    });
  });

  test.each(Object.keys(COMPLETE))("stays off without %s", (name) => {
    expect(readLiveConfig({ ...COMPLETE, [name]: "" })).toBeNull();
    expect(readLiveConfig({ ...COMPLETE, [name]: undefined })).toBeNull();
  });

  test.each(["0", "-5", "ten", "NaN", " "])(
    "stays off with a budget of %j",
    (budget) => {
      const env = { ...COMPLETE, DAILY_RESEARCH_BUDGET_USD: budget };
      expect(readLiveConfig(env)).toBeNull();
    },
  );

  test("limits the time for a run to what the server allows", () => {
    expect(readTimeout(undefined)).toBe(120_000);
    expect(readTimeout("nonsense")).toBe(120_000);
    expect(readTimeout("90000")).toBe(90_000);
    expect(readTimeout("9999999")).toBe(280_000);
  });

  test("the simulation is off unless it is asked for", () => {
    expect(isSimulation).toBe(false);
  });
});

describe("the research route while live research is off", () => {
  test("finds a curated guide without any other service", async () => {
    switchOff();
    const response = await GET(
      new Request("https://guides.example/api/research?app=shopify.com"),
    );
    expect(await response.json()).toMatchObject({
      status: "match",
      id: "shopify",
    });
    expect(network).not.toHaveBeenCalled();
  });

  test("says that it cannot research an unknown app", async () => {
    switchOff();
    const response = await GET(
      new Request("https://guides.example/api/research?app=acme.example"),
    );
    expect(await response.json()).toMatchObject({
      status: "miss",
      canResearch: false,
    });
    expect(network).not.toHaveBeenCalled();
  });

  test("tells the homepage that research is off, without asking a database", async () => {
    switchOff();
    const ask = () => GET(new Request("https://guides.example/api/research"));
    expect(await (await ask()).json()).toEqual({ canResearch: false });
    for (const [name, value] of Object.entries(COMPLETE)) vi.stubEnv(name, value);
    expect(await (await ask()).json()).toEqual({ canResearch: true });
    expect(network).not.toHaveBeenCalled();
  });

  test("starts nothing, even when asked directly", async () => {
    switchOff();
    const response = await post({ app: "acme.example" });
    const lines = (await response.text()).trim().split("\n");
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      { type: "result", result: { kind: "failed", reason: "disabled" } },
    ]);
    expect(network).not.toHaveBeenCalled();
  });
});

describe("requests that the route refuses", () => {
  test("those from another website", async () => {
    const response = await post(
      { app: "acme.example" },
      { origin: "https://elsewhere.example" },
    );
    expect(response.status).toBe(403);
  });

  test.each([{}, { app: "" }, { app: "a".repeat(201) }, { app: "a", budget: 9 }])(
    "an unusable request: %j",
    async (body) => {
      expect((await post(body)).status).toBe(400);
    },
  );
});
