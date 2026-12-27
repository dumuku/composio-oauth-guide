import { libraryApps } from "./guides";
import { type AppEntry, type AppQuery, findApp, readQuery } from "./match";
import { createAppId, prepareGuide } from "./publish";
import { reviewCached } from "./reliability";
import { type Budget, estimateUpperCost, type SpendingLimits } from "./research/budget";
import { buildRequest, calculateCost, type Researcher } from "./research/claude";
import type { ComposioFacts } from "./research/composio";
import type { FreeResearcher } from "./research/free";
import {
  IDENTIFY_LIMITS,
  investigate,
  type Progress,
  type Stage,
} from "./research/investigate";
import {
  type Answer,
  type Failure,
  type Gather,
  GUIDE_LIMITS,
  type Question,
} from "./research/researcher";
import type { ResearchResult, RunLimits, RunRecord, Store } from "./store/store";

// Live research for an app without a guide. This file joins the library, the
// limits, the research workflow and the storage. Nothing here runs for an app
// that already has a guide.

export type LiveConfig = {
  store: Store;
  timeoutMs: number;
  /** Makes the stored hash of a visitor useless to anybody else. */
  visitorKey: string;
  readFacts: (names: string[], signal?: AbortSignal) => Promise<ComposioFacts>;
  /** Ends a run early, for example because its connection is gone. */
  signal?: AbortSignal;
  /** Gets a summary of each run without names, answers or page content. */
  report?: (summary: object) => void;
} & (
  | {
      /** Paid. Every request needs a reservation within both limits. */
      provider: "anthropic";
      limits: SpendingLimits;
      createResearcher: (budget: Budget) => Researcher;
    }
  /** The free pilot. It has no budget, because it must not spend anything. */
  | {
      provider: "gemini";
      model?: import("./research/gemini").GeminiModel;
      createResearcher: () => FreeResearcher;
    }
);

export type Lookup =
  | { status: "invalid" }
  | { status: "match"; id: string; name: string }
  | { status: "miss"; query: AppQuery; canResearch: boolean };

export const RUN_LIMITS: Omit<RunLimits, "staleAfterSeconds"> = {
  perVisitor: 5,
  atOnce: 3,
};

/**
 * What the first request reserves. If that does not fit, no run starts. If it
 * fits, the run can still stop later: each request is checked on its own, with
 * its own limits and with what the earlier ones really cost.
 */
export const FIRST_REQUEST_USD = estimateUpperCost({
  promptTokens: 10_000,
  outputTokens: IDENTIFY_LIMITS.maxOutputTokens,
  searches: IDENTIFY_LIMITS.maxSearches,
  pageReads: IDENTIFY_LIMITS.maxPageReads,
  maxTokensPerPage: GUIDE_LIMITS.maxTokensPerPage,
});

/** What a visitor is told. Everything else means that no answer was usable. */
const FAILURES: Partial<
  Record<Failure | "unusable", Extract<ResearchResult, { kind: "failed" }>["reason"]>
> = {
  "over-budget": "budget",
  "over-run-limit": "run-limit",
  "spending-blocked": "blocked",
  timeout: "timeout",
  "service-error": "service",
  "attempt-limit": "service",
  rejected: "setup",
  unauthorized: "setup",
  quota: "quota",
  unreadable: "unreadable",
};

/** Names reach a prompt, so only what a product name needs gets through. */
const RESEARCHABLE_NAME = /^[\p{L}\p{N}][\p{L}\p{N} .&+'()!-]{1,59}$/u;

/**
 * Something like a key or a token that was pasted by mistake. No app has a name
 * like that, and it must not reach any other service.
 */
const LOOKS_SECRET =
  /(?:^|[^a-z])(?:sk|pk|rk|gh[opsu]|xox[a-z]|shpat|tvly|sb_secret|akia|aiza|eyj)[-_a-z0-9]{12,}|(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{24,}/i;

function readResearchQuery(input: string): AppQuery | null {
  const query = readQuery(input);
  if (query?.kind !== "name") return query;
  return RESEARCHABLE_NAME.test(query.value) && !LOOKS_SECRET.test(input) ? query : null;
}

/** Checks curated and generated guides. Never starts any research. */
export async function lookUp(
  input: string,
  store: Store | null,
  canResearch: boolean,
): Promise<Lookup> {
  const query = readResearchQuery(input);
  if (!query) return { status: "invalid" };
  const library = [...libraryApps, ...((await store?.listApps()) ?? [])];
  const id = findMatch(input, library);
  const name = library.find((app) => app.id === id)?.name;
  return id && name
    ? { status: "match", id, name }
    : { status: "miss", query, canResearch };
}

function findMatch(input: string, library: AppEntry[]): string | null {
  const result = findApp(input, library);
  return result.status === "match" ? result.id : null;
}

export async function research(
  input: string,
  visitor: string,
  config: LiveConfig,
  onProgress: (progress: Progress) => void,
): Promise<ResearchResult> {
  const { store, timeoutMs } = config;
  const found = await lookUp(input, store, true);
  if (found.status === "invalid") {
    return {
      kind: "unclear",
      about: "app",
      explanation: "That does not look like an app name or a public website.",
    };
  }
  if (found.status === "match") return savedResult(store, found.id, found.name);
  if (config.provider === "anthropic") {
    const { limits } = config;
    if (limits.perRunUsd < FIRST_REQUEST_USD) {
      return { kind: "failed", reason: "run-limit" };
    }
    if ((await store.getRemainingUsd(limits.dailyUsd)) < FIRST_REQUEST_USD) {
      return { kind: "failed", reason: "budget" };
    }
  }

  const { value: query } = found.query;
  const run = await store.startRun(query, await hash(visitor, config.visitorKey), {
    ...RUN_LIMITS,
    // Leaves time to save after the last answer.
    staleAfterSeconds: Math.ceil(timeoutMs / 1000) + 30,
  });
  if (run.status === "known") return run.result;
  if (run.status !== "started") {
    return { kind: "failed", reason: run.status };
  }

  const start = performance.now();
  const record: RunRecord = {
    result: { kind: "failed", reason: "service" },
    problems: [],
    requests: 0,
    searches: 0,
    pageReads: 0,
    costUsd: config.provider === "anthropic" ? 0 : null,
    elapsedMs: 0,
  };
  try {
    const trace: Pick<
      NonNullable<RunRecord["diagnostics"]>,
      "lastStage" | "lastOperation" | "deadline"
    > = {};
    record.result = await runResearch(query, run.runId, config, record, (event) => {
      if (event.type === "stage") trace.lastStage = event.stage;
      if (event.type === "activity") {
        if (event.operation === "deadline") trace.deadline = event.deadline;
        else trace.lastOperation = event.operation;
      }
      onProgress(event);
    });
    if (record.diagnostics) Object.assign(record.diagnostics, trace);
  } catch (error) {
    // The message may quote a request, so only the kind of error is recorded.
    record.problems.push(error instanceof Error ? error.name : "Unknown error");
  }
  record.elapsedMs = Math.round(performance.now() - start);
  config.report?.(summarize(record));
  try {
    await store.finishRun(run.runId, record);
  } catch {
    // The guide is saved already. Losing the record must not hide it.
    console.error("The record of a research run could not be saved");
  }
  return record.result;
}

async function runResearch(
  query: string,
  runId: string,
  config: LiveConfig,
  record: RunRecord,
  onProgress: (progress: Progress) => void,
): Promise<ResearchResult> {
  const { store, timeoutMs } = config;
  const signal = AbortSignal.any([
    AbortSignal.timeout(timeoutMs),
    ...(config.signal ? [config.signal] : []),
  ]);
  const library = [...libraryApps, ...(await store.listApps())];
  let stage: Stage = "identify";
  const researcher = openResearcher(
    config,
    runId,
    record,
    signal,
    () => stage,
    onProgress,
  );
  let domain = "";

  const evidence = new Map<string,string>();
  const { result } = await investigate(query, {
    evidence,
    today: new Date().toISOString().slice(0, 10),
    readFacts(names) {
      onProgress({ type: "activity", operation: "catalog" });
      return config.readFacts(names, signal);
    },
    ...researcher,
    review({ draft, app, pages, facts }) {
      const id = createAppId(app.name) || createAppId(app.domain);
      const checked = prepareGuide({ draft, app: { ...app, id }, pages, facts, evidence });
      return checked.isUsable ? [] : checked.problems;
    },
    findExisting: (app) => findSameApp(app, library),
    onProgress(progress) {
      if (progress.type === "stage") stage = progress.stage;
      if (progress.type === "identified") domain = progress.domain;
      onProgress(progress);
    },
  });

  switch (result.outcome) {
    case "existing": {
      const name = library.find((app) => app.id === result.id)?.name ?? query;
      return savedResult(store,result.id,name);
    }
    case "stopped":
      return describeStop(result);
    case "failed":
      record.problems.push(result.reason);
      return {
        kind: "failed",
        reason: FAILURES[result.reason] ?? "unusable",
      };
    case "guide": {
      onProgress({ type: "activity", operation: "validate" });
      const { name } = result.draft.app;
      // A different app may already have this address.
      for (const id of [createAppId(name), createAppId(domain)]) {
        if (libraryApps.some((app) => app.id === id)) continue;
        const prepared = prepareGuide({ ...result, app: { id, name, domain }, evidence });
        if (!prepared.isUsable) {
          record.problems.push(...prepared.problems.map(removeUrls));
          continue;
        }
        const { guide } = prepared;
        onProgress({ type: "activity", operation: "save" });
        if (await store.saveGuide(guide)) {
          const isPartial = guide.metadata.quality === "partial";
          if (record.diagnostics) {
            const { notVerified, metadata } = guide;
            record.diagnostics.openPoints = notVerified.length + metadata.warnings.length;
          }
          return { kind: "guide", id, name, isPartial };
        }
      }
      return { kind: "failed", reason: "unusable" };
    }
  }
}

async function savedResult(store: Store, id: string, name: string): Promise<ResearchResult> {
  if (libraryApps.some(app=>app.id===id)) return {kind:"guide",id,name,isPartial:false};
  const row = await store.getGuide(id);
  const checked = row && reviewCached(row);
  return checked
    ? {kind:"guide",id,name,isPartial:checked.metadata.quality==="partial"}
    : {kind:"failed",reason:"unusable"};
}

/** Connects the workflow with one provider, and records what it uses. */
function openResearcher(
  config: LiveConfig,
  runId: string,
  record: RunRecord,
  signal: AbortSignal,
  currentStage: () => Stage,
  notify: (progress: Progress) => void,
): {
  ask: (question: Question, onPage: Parameters<Gather>[1]) => Promise<Answer>;
  gather?: Gather;
} {
  if (config.provider === "anthropic") {
    const { store, limits } = config;
    const researcher = config.createResearcher(store.getBudget(runId, limits));
    return {
      async ask({ prompt, format, limits }, onPage) {
        notify({ type: "activity", operation: "model" });
        const request = buildRequest(prompt, format, limits);
        const reply = await researcher.ask(request, signal, onPage);
        record.requests += reply.usage.requests;
        record.searches += reply.usage.searches;
        record.pageReads += reply.usage.pageReads;
        record.costUsd = (record.costUsd ?? 0) + calculateCost(reply.usage);
        record.problems.push(...reply.failedRequests);
        return reply;
      },
    };
  }

  const researcher = config.createResearcher();
  const update = () => {
    const { gemini, retrieval } = researcher.getUsage();
    record.requests = gemini.attempts;
    record.searches = retrieval.searches;
    record.pageReads = retrieval.pagesRead;
    record.problems = researcher.getFailedRequests();
    record.diagnostics = {
      provider: "gemini",
      requestedModel: config.model,
      timings: gemini.timings,
      model: gemini.model,
      inputTokens: gemini.tokens?.input ?? null,
      outputTokens: gemini.tokens?.output ?? null,
      thoughtTokens: gemini.tokens?.thoughts ?? null,
      answersWithoutUsage: gemini.answersWithoutUsage,
      searchCredits: retrieval.credits,
      pagesFailed: retrieval.pagesFailed,
      openPoints: null,
      billing: "not measured",
    };
  };
  return {
    ask: (question) =>
      researcher.ask(question, signal, currentStage(), notify).finally(update),
    gather: (request, onPage) =>
      researcher.gather(request, signal, onPage, notify).finally(update),
  };
}

/** For the log of the server: numbers, codes and names of rules only. */
function summarize({ result, elapsedMs, ...record }: RunRecord): object {
  return {
    outcome: result.kind,
    ...(result.kind === "failed" && { reason: result.reason }),
    ...(result.kind === "guide" && { isPartial: result.isPartial }),
    seconds: Math.round(elapsedMs / 1000),
    ...record,
  };
}

function describeStop({
  decision,
  explanation,
}: Extract<
  Awaited<ReturnType<typeof investigate>>["result"],
  { outcome: "stopped" }
>): ResearchResult {
  if (decision.action === "choose-app") {
    return { kind: "choose", candidates: decision.candidates };
  }
  if (decision.reason === "oauth-unsupported") {
    const { alternative, sourceUrls } = decision;
    return { kind: "unsupported", explanation, alternative, sourceUrls };
  }
  const about = decision.reason === "app-not-found" ? "app" : "oauth";
  return { kind: "unclear", about, explanation };
}

/** The same name alone is not enough: unrelated products can share one. */
function findSameApp(
  app: { name: string; domain: string },
  library: AppEntry[],
): string | null {
  const id = findMatch(app.name, library);
  const domains = library.find((entry) => entry.id === id)?.domains ?? [];
  const isSameSite = domains.some(
    (domain) =>
      domain === app.domain ||
      domain.endsWith(`.${app.domain}`) ||
      app.domain.endsWith(`.${domain}`),
  );
  return isSameSite ? id : null;
}

/** Works in Node.js and in a Worker, which has no other cryptography. */
async function hash(value: string, key: string): Promise<string> {
  const { subtle } = crypto;
  const encode = (text: string) => new TextEncoder().encode(text);
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const secret = await subtle.importKey("raw", encode(key), algorithm, false, ["sign"]);
  const signature = new Uint8Array(await subtle.sign("HMAC", secret, encode(value)));
  return [...signature].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function removeUrls(problem: string): string {
  return problem.replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
}
