import type { z } from "zod";

// What every provider of research has in common. The workflow in investigate.ts
// knows only these types, so it never depends on one provider.

/** A page that was opened, or only seen in search results. */
export type Page = { url: string; title: string; via: "read" | "search" };

/** What one request may use of the limits for a whole guide. */
export type RequestLimits = {
  maxOutputTokens: number;
  maxSearches: number;
  maxPageReads: number;
};

/** The limits for one whole guide, however many requests it takes. */
export const GUIDE_LIMITS = {
  maxOutputTokens: 64_000,
  maxSearches: 12,
  maxPageReads: 15,
  maxTokensPerPage: 20_000,
} as const;

/** One question to the model, before a provider gives it its own format. */
export type Question = {
  prompt: string;
  format: z.ZodType;
  limits: RequestLimits;
};

export type Failure =
  | "refused"
  | "cut-short"
  | "schema-not-met"
  | "timeout"
  /** The API did not accept the request, so the setup is wrong. */
  | "rejected"
  /** The API did not accept the key. */
  | "unauthorized"
  /** A free quota or a rate limit is used up. */
  | "quota"
  /** The run has used all of its requests to the model. */
  | "attempt-limit"
  /** The search found pages, but none of them could be opened. */
  | "unreadable"
  /** The request did not fit into the day's budget, so it was not sent. */
  | "over-budget"
  /** The same for the limit of a single run. */
  | "over-run-limit"
  /** The cost accounting needs a look, so nothing more is sent. */
  | "spending-blocked"
  | "service-error";

export type Answer = {
  /** The answer, or null when there is none to use. */
  text: string | null;
  failure: Failure | null;
  pages: Page[];
  /** Searches and page reads that the model made itself. */
  usage: { searches: number; pageReads: number };
};

/** What to look for before a question, if the model has no web access. */
export type GatherRequest =
  | {
      stage: "identify";
      app: string;
      /** The second attempt looks in other places than the first. */
      isRepeated: boolean;
    }
  | {
      stage: "investigate";
      name: string;
      domain: string;
      /** Pages that the first answer recommends. */
      suggestedUrls: string[];
    };

export type Gathered = {
  /** In memory only. Excluded from progress, logs and stored guides. */
  excerpts?: Map<string, string>;
  /** The text for the prompt. It holds everything that was read so far. */
  evidence: string;
  pages: Page[];
  failure: Failure | null;
  /** A search or a page about access failed, so something could be missing. */
  isIncomplete?: boolean;
};

/** Searches and reads pages for a model that cannot do it itself. */
export type Gather = (
  request: GatherRequest,
  onPage: (page: Page) => void,
) => Promise<Gathered>;

export type Activity = {
  type: "activity";
  operation:
    | "catalog"
    | "search"
    | "extract"
    | "gemini"
    | "backoff"
    | "validate"
    | "save"
    | "model"
    | "deadline";
  searches?: number;
  attempt?: number;
  limitMs?: number;
  status?: number;
  deadline?: "attempt" | "identify" | "overall";
};
export type Notify = (activity: Activity) => void;
