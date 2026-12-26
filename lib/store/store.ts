import type { AppEntry } from "../match";
import type { Budget, SpendingLimits } from "../research/budget";
import type { Guide } from "../schema";

// Where generated guides and the record of research runs live. Curated guides
// are files in this repository and never touch it.

/** What a finished run leads to. Also shown for the next equal request. */
export type ResearchResult =
  | { kind: "guide"; id: string; name: string; isPartial: boolean }
  | { kind: "choose"; candidates: { name: string; domain: string }[] }
  | {
      kind: "unsupported";
      explanation: string;
      alternative: string | null;
      sourceUrls: string[];
    }
  | { kind: "unclear"; about: "app" | "oauth"; explanation: string }
  | {
      kind: "failed";
      reason:
        | "disabled"
        /** What is left of today's budget does not cover the next request. */
        | "budget"
        /** The same for the limit of a single run. */
        | "run-limit"
        /** The cost accounting needs a look before anything more is spent. */
        | "blocked"
        | "too-many"
        | "running"
        | "timeout"
        | "service"
        /** A free quota or a rate limit of a service is used up. */
        | "quota"
        /** A service did not accept the key or the request. */
        | "setup"
        /** The search found pages, but none of them could be opened. */
        | "unreadable"
        | "unusable";
    };

export type RunLimits = {
  /** Runs that one visitor may start per day. */
  perVisitor: number;
  /** Runs at the same time, for everybody together. */
  atOnce: number;
  /** After this time, an unfinished run counts as lost. */
  staleAfterSeconds: number;
};

export type RunRecord = {
  result: ResearchResult;
  /** Sanitized: codes and rule names only, never answers or page content. */
  problems: string[];
  requests: number;
  searches: number;
  pageReads: number;
  /** Null if nobody measured it. A free quota is not a measured cost of 0. */
  costUsd: number | null;
  elapsedMs: number;
  diagnostics?: Diagnostics;
};

/** What the free pilot reports. Null means that a service did not say. */
export type Diagnostics = {
  provider: "gemini";
  requestedModel?: import("../research/gemini").GeminiModel;
  lastStage?: import("../research/investigate").Stage;
  lastOperation?: import("../research/researcher").Activity["operation"];
  deadline?: import("../research/researcher").Activity["deadline"];
  timings?: import("../research/gemini").GeminiUsage["timings"];
  /** As the API names it in its answers. */
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  thoughtTokens: number | null;
  answersWithoutUsage: number;
  searchCredits: number | null;
  pagesFailed: number;
  /** Points that the saved guide marks as open. */
  openPoints: number | null;
  billing: "not measured";
};

export type StartedRun =
  | { status: "started"; runId: string }
  /** Somebody else is researching the same app right now. */
  | { status: "running" }
  | { status: "too-many" }
  /** The same request was answered not long ago. */
  | { status: "known"; result: ResearchResult };

export type Store = {
  listApps: () => Promise<AppEntry[]>;
  getGuide: (id: string) => Promise<Guide | null>;
  /** Never replaces a guide. Returns false if the address is taken. */
  saveGuide: (guide: Guide) => Promise<boolean>;
  startRun: (
    query: string,
    /** A one-way hash. Addresses of visitors are never stored. */
    visitor: string,
    limits: RunLimits,
  ) => Promise<StartedRun>;
  /** The evaluation keeps its results elsewhere, so it has none to store. */
  finishRun: (
    runId: string,
    record: Omit<RunRecord, "result"> & { result: ResearchResult | null },
  ) => Promise<void>;
  /**
   * Registers a run of the evaluation, so that it spends from the same daily
   * budget as the website. The limits for visitors do not apply to it.
   */
  startEvaluation: (caseId: string) => Promise<string>;
  getBudget: (runId: string, limits: SpendingLimits) => Budget;
  /** What is left today, in US dollars. */
  getRemainingUsd: (dailyLimitUsd: number) => Promise<number>;
};

/**
 * Findings about an app are worth reusing. A fault on our side is not: the
 * next attempt may work.
 */
export function isReusable(result: ResearchResult): boolean {
  return ["choose", "unsupported", "unclear"].includes(result.kind);
}

export const REUSE_DAYS = 7;
