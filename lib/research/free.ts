import type { Notify } from "./researcher";
import type { Stage } from "./investigate";
import { createGemini, readGeminiModel, type GeminiModel, type GeminiUsage } from "./gemini";
import type { Answer, Gather, Page, Question } from "./researcher";
import { createRetriever, type RetrievalUsage } from "./tavily";

// The free pilot: Gemini writes, Tavily searches and reads. Nothing here knows
// about prices or budgets. That no money is spent depends on the two accounts,
// and only their owner can confirm that they are free.

type Env = Record<string, string | undefined>;

/** What keeps the pilot off, as names of settings. Empty if it is ready. */
export function findFreeProblems(env: Env): string[] {
  const isZero = (value: string | undefined) =>
    value !== undefined && value.trim() !== "" && Number(value) === 0;
  return [
    ...(env.RESEARCH_PROVIDER?.trim() === "gemini"
      ? []
      : ["RESEARCH_PROVIDER must be gemini"]),
    ...(readGeminiModel(env.GEMINI_MODEL) ? [] : ["Choose a supported GEMINI_MODEL"]),
    ...(env.GEMINI_RESEARCH_ENABLED?.trim() === "true"
      ? []
      : ["GEMINI_RESEARCH_ENABLED must be true"]),
    ...["GEMINI_API_KEY", "TAVILY_API_KEY"]
      .filter((name) => !env[name]?.trim())
      .map((name) => `${name} is missing`),
    // An amount here would suggest that this mode controls spending.
    ...["DAILY_RESEARCH_BUDGET_USD", "RESEARCH_RUN_LIMIT_USD"]
      .filter((name) => !isZero(env[name]))
      .map((name) => `${name} must be 0`),
    ...(env.NODE_ENV === "production" ? ["The pilot only runs with npm run dev"] : []),
  ];
}

export type FreeResearcher = {
  ask: (
    question: Question,
    signal: AbortSignal,
    stage?: Stage,
    notify?: Notify,
  ) => Promise<Answer>;
  gather: (
    request: Parameters<Gather>[0],
    signal: AbortSignal,
    onPage: (page: Page) => void,
    notify?: Notify,
  ) => ReturnType<Gather>;
  getUsage: () => { gemini: GeminiUsage; retrieval: RetrievalUsage };
  getFailedRequests: () => string[];
};

/** Handles one run, because all limits apply to a run as a whole. */
export function createFreeResearcher(
  keys: { gemini: string; tavily: string; model?: GeminiModel },
  send: typeof fetch = fetch,
  delayMs?: number,
): FreeResearcher {
  const gemini = createGemini(keys.gemini, send, delayMs, keys.model);
  const retriever = createRetriever(keys.tavily, send);
  return {
    async ask(question, signal, stage, notify) {
      const answer = await gemini.ask(question, signal, stage, notify);
      return { ...answer, text: answer.text && retriever.resolve(answer.text) };
    },
    gather: retriever.gather,
    getUsage: () => ({
      gemini: gemini.getUsage(),
      retrieval: retriever.getUsage(),
    }),
    getFailedRequests: () => [...retriever.failedRequests, ...gemini.failedRequests],
  };
}
