import { type Check, describeStatus, fail, pass } from "./connection-check";
import { readGeminiModel, geminiUrl, type GeminiModel } from "./research/gemini";

// The part of the connection check for Gemini and Tavily. Both answer a request
// that only reads: the description of the model, and the usage of the plan.

type Env = Record<string, string | undefined>;

export async function checkFreeServices(
  env: Env,
  send: typeof fetch,
): Promise<Check[]> {
  const checks = await Promise.all([checkGemini(env, send), checkTavily(env, send)]);
  return [...checks, ...UNTESTED];
}

const UNTESTED: Check[] = [
  {
    name: "Gemini: free project without billing",
    isOk: null,
    status: "A key cannot show this",
    nextAction:
      "In Google AI Studio, check that the project of this key is on the free tier and has no billing account.",
  },
  {
    name: "Gemini: quota that is left",
    isOk: null,
    status: "A key cannot show this",
    nextAction: "Open the rate limit page in Google AI Studio.",
  },
  {
    name: "Writing, searching and reading pages",
    isOk: null,
    status: "Not tried, because it would use up quota",
    nextAction: "Only the first real run shows this.",
  },
];

async function checkGemini(env: Env, send: typeof fetch): Promise<Check> {
  const model = readGeminiModel(env.GEMINI_MODEL);
  if (!model) return fail("Gemini", "Not sent", "Choose a supported GEMINI_MODEL.");
  const name = `Gemini: model details (${model})`;
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return fail(name, "Not sent", "Set GEMINI_API_KEY.");
  const { status, data } = await getJson(geminiUrl(model), { "x-goog-api-key": key }, send);
  if (status !== 200) {
    return fail(name, describeStatus(status), explainGemini(status, model));
  }
  const methods = data?.supportedGenerationMethods;
  return data?.name === `models/${model}` &&
    Array.isArray(methods) &&
    methods.includes("generateContent")
    ? pass(name)
    : fail(name, "Unexpected answer", "Do not start research. The model may have changed.");
}

function explainGemini(status: number, model: GeminiModel): string {
  if ([400, 401, 403].includes(status)) {
    return "Copy GEMINI_API_KEY again from Google AI Studio, and check that its project may use the Gemini API.";
  }
  if (status === 404) {
    return `Check in Google AI Studio that this project may use ${model}.`;
  }
  return "Check your network, wait a minute, then try again.";
}

async function checkTavily(env: Env, send: typeof fetch): Promise<Check> {
  const name = "Tavily: key and plan";
  const key = env.TAVILY_API_KEY?.trim();
  if (!key) return fail(name, "Not sent", "Set TAVILY_API_KEY.");
  const { status, data } = await getJson(
    "https://api.tavily.com/usage",
    { authorization: `Bearer ${key}` },
    send,
  );
  if (status !== 200) {
    return fail(name, describeStatus(status), explainTavily(status));
  }
  const account = (data?.account ?? {}) as Record<string, unknown>;
  const { plan_usage: used, plan_limit: limit, paygo_limit: payAsYouGo } = account;
  if (typeof payAsYouGo === "number" && payAsYouGo > 0) {
    return fail(
      name,
      "Pay-as-you-go is on",
      "Switch it off in the Tavily dashboard, or searches can cost money.",
    );
  }
  if (typeof used === "number" && typeof limit === "number" && used >= limit) {
    return fail(name, "No credits left", "Wait until the credits renew.");
  }
  return {
    ...pass(name),
    // A missing value proves nothing.
    nextAction:
      payAsYouGo === 0
        ? null
        : "Tavily did not say whether pay-as-you-go is off. Check it in the Tavily dashboard.",
  };
}

function explainTavily(status: number): string {
  if (status === 401 || status === 403) {
    return "Copy TAVILY_API_KEY again from the Tavily dashboard.";
  }
  return status === 429
    ? "Wait 10 minutes. Tavily allows 10 of these checks in that time."
    : "Check your network, then try again.";
}

async function getJson(
  url: string,
  headers: Record<string, string>,
  send: typeof fetch,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  try {
    const response = await send(url, { headers });
    const data = response.ok ? await response.json() : null;
    return { status: response.status, data };
  } catch {
    return { status: 0, data: null };
  }
}
