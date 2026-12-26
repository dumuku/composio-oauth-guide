import type { LiveConfig } from "./live";
import { createResearcher, readPaidConfig } from "./research/claude";
import { readComposioFacts } from "./research/composio";
import { createFreeResearcher, findFreeProblems } from "./research/free";
import { readGeminiModel } from "./research/gemini";
import { isSimulation } from "./simulation-mode";
import { findStoreProblem, readStore } from "./stored-guides";

// The settings of live research. RESEARCH_PROVIDER selects exactly one provider
// by name. If a setting of that provider is missing, live research is off. It
// never moves on to the other one.

const DEFAULT_TIMEOUT_MS = 120_000;
/** The route may run for 300 seconds. Saving the result needs a part of it. */
const LONGEST_TIMEOUT_MS = 280_000;

type Env = Record<string, string | undefined>;

/** Null keeps live research switched off. */
export async function getLiveConfig(app?: string): Promise<LiveConfig | null> {
  if (process.env.NODE_ENV !== "production" && isSimulation) {
    return (await import("@/dev/simulation")).getSimulation(app);
  }
  return readLiveConfig(process.env);
}

export function readLiveConfig(env: Env, send?: typeof fetch): LiveConfig | null {
  // Both providers need the database, for the limits and for the results.
  const store = readStore(env);
  if (!store) return null;
  const shared = {
    store,
    timeoutMs: readTimeout(env.RESEARCH_TIMEOUT_MS),
    visitorKey: env.SUPABASE_SECRET_KEY ?? "",
    readFacts: (names: string[], signal?: AbortSignal) =>
      readComposioFacts(names, send, signal),
  };

  switch (env.RESEARCH_PROVIDER?.trim()) {
    case "anthropic": {
      const paid = readPaidConfig(env);
      if (!paid) return null;
      return {
        ...shared,
        provider: "anthropic",
        limits: paid.limits,
        createResearcher: (budget) => createResearcher({ apiKey: paid.apiKey, budget }),
      };
    }
    case "gemini": {
      if (findFreeProblems(env).length > 0 || findStoreProblem(env)) return null;
      const model = readGeminiModel(env.GEMINI_MODEL);
      if (!model) return null;
      const keys = {
        model,
        gemini: env.GEMINI_API_KEY?.trim() ?? "",
        tavily: env.TAVILY_API_KEY?.trim() ?? "",
      };
      return {
        ...shared,
        provider: "gemini",
        model,
        createResearcher: () => createFreeResearcher(keys, send),
        report: (summary) => console.info(`Research run: ${JSON.stringify(summary)}`),
      };
    }
    default:
      return null;
  }
}

export function readTimeout(value: string | undefined): number {
  const milliseconds = Number(value);
  return milliseconds >= 1000
    ? Math.min(milliseconds, LONGEST_TIMEOUT_MS)
    : DEFAULT_TIMEOUT_MS;
}
