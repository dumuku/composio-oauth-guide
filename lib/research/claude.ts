import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import {
  type Budget,
  countPromptTokens,
  estimateUpperCost,
  getLargestContext,
  PRICES,
  type Refusal,
  type Reservation,
  type SpendingLimits,
  US_ONLY_FACTOR,
} from "./budget";
import {
  type Failure,
  GUIDE_LIMITS,
  type Page,
  type Question,
} from "./researcher";

// The only place that talks to Claude. Every research workflow uses these
// settings, so the model, tools and limits are always the same.

export const RESEARCH_SETTINGS = {
  model: "claude-opus-5-6",
  effort: "medium",
  ...GUIDE_LIMITS,
} as const;

/**
 * Paid research is off unless Anthropic is selected by name, and a key and both
 * limits above 0 are set.
 */
export function readPaidConfig(
  env: Record<string, string | undefined>,
): { apiKey: string; limits: SpendingLimits } | null {
  if (env.RESEARCH_PROVIDER?.trim() !== "anthropic") return null;
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  const limits = {
    dailyUsd: Number(env.DAILY_RESEARCH_BUDGET_USD),
    perRunUsd: Number(env.RESEARCH_RUN_LIMIT_USD),
  };
  const isEnabled = Object.values(limits).every(
    (limit) => Number.isFinite(limit) && limit > 0,
  );
  return apiKey && isEnabled ? { apiKey, limits } : null;
}

export type Usage = {
  requests: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  /** Successful searches. Failed ones are not billed. */
  searches: number;
  pageReads: number;
  /** Some answers came from servers in the US only, which costs more. */
  isUsOnly?: boolean;
};

export function calculateCost(usage: Usage): number {
  return (
    ((usage.isUsOnly ? US_ONLY_FACTOR : 1) *
      (usage.inputTokens * PRICES.inputPerMillion +
        usage.outputTokens * PRICES.outputPerMillion +
        usage.cacheReadTokens * PRICES.cacheReadPerMillion +
        usage.cacheWriteTokens * PRICES.cacheWritePerMillion)) /
      1_000_000 +
    usage.searches * PRICES.perSearch
  );
}

export type Reply = {
  /** The answer, or null when there is none to use. */
  text: string | null;
  failure: Failure | null;
  errorMessage: string | null;
  /** Every failed request, including those that a retry made up for. */
  failedRequests: string[];
  pages: Page[];
  usage: Usage;
  /** Unmodified API responses. */
  messages: Anthropic.Message[];
};

type Request = ReturnType<typeof buildRequest>;

export type Researcher = {
  /** "mocked" means that no request reached Claude. */
  kind: "measured" | "mocked";
  ask: (
    request: Request,
    signal: AbortSignal,
    /** Called for each page as soon as Claude finds or opens it. */
    onPage?: (page: Page) => void,
  ) => Promise<Reply>;
};

export function buildRequest(
  prompt: string,
  output: Question["format"],
  limits: Question["limits"] = RESEARCH_SETTINGS,
) {
  const { schema } = zodOutputFormat(output);
  return {
    model: RESEARCH_SETTINGS.model,
    max_tokens: limits.maxOutputTokens,
    cache_control: { type: "ephemeral" as const },
    output_config: {
      effort: RESEARCH_SETTINGS.effort,
      format: { type: "json_schema" as const, schema },
    },
    // Called directly, both limits also hold when a paused request resumes.
    tools: [
      {
        type: "web_search_20260318" as const,
        name: "web_search" as const,
        allowed_callers: ["direct" as const],
        max_uses: limits.maxSearches,
      },
      {
        type: "web_fetch_20260318" as const,
        name: "web_fetch" as const,
        allowed_callers: ["direct" as const],
        max_uses: limits.maxPageReads,
        max_content_tokens: RESEARCH_SETTINGS.maxTokensPerPage,
      },
      // The API accepts no limit of 0, so a tool without uses is left out.
    ].filter((tool) => tool.max_uses > 0),
    messages: [{ role: "user" as const, content: prompt }],
  };
}

/** How often a request is repeated after a fault that may pass. */
const MAX_REPEATS = 2;
/** How often a paused answer may continue. The API sets no limit itself. */
const MAX_CONTINUATIONS = 5;
const REPEAT_DELAY_MS = 1_000;

type Options = {
  apiKey: string;
  /** Checked before every request that reaches the API. */
  budget: Budget;
  /** Answers requests locally. The results then count as "mocked". */
  mockFetch?: typeof fetch;
};

const REFUSALS: Record<
  Refusal["refusal"],
  { failure: Failure; message: string }
> = {
  "daily-limit": {
    failure: "over-budget",
    message: "What is left of the daily budget does not cover this request",
  },
  "run-limit": {
    failure: "over-run-limit",
    message: "What is left of the limit for one run does not cover this request",
  },
  blocked: {
    failure: "spending-blocked",
    message: "The cost accounting needs a look before anything more is sent",
  },
};

/** Handles one run: it keeps no request going once its costs are unclear. */
export function createResearcher({
  apiKey,
  budget,
  mockFetch,
}: Options): Researcher {
  let isBlocked = false;
  /** A cost that cannot be recorded keeps its reservation and stops the run. */
  const record = async (change: Promise<void>) => {
    try {
      await change;
    } catch {
      isBlocked = true;
    }
  };
  const reserve = async (amountUsd: number): Promise<Reservation | Refusal> => {
    if (isBlocked) return { refusal: "blocked" };
    try {
      return await budget.reserve(amountUsd);
    } catch {
      return { refusal: "blocked" };
    }
  };

  return {
    kind: mockFetch ? "mocked" : "measured",
    async ask(request, signal, onPage = () => {}) {
      // Every credential and address is explicit, so the client cannot pick up
      // others from this machine. It must not repeat a request on its own,
      // because each one needs its own reservation.
      const client = new Anthropic({
        apiKey,
        authToken: null,
        baseURL: "https://api.anthropic.com",
        maxRetries: 0,
        fetch: mockFetch ?? fetch,
      });
      const failedRequests: string[] = [];
      const responses: Anthropic.Message[] = [];
      const messages: Anthropic.MessageParam[] = [...request.messages];
      const fail = (failure: Failure, error: unknown): Reply => ({
        ...summarize(responses),
        text: null,
        failure,
        errorMessage: error instanceof Error ? error.message : String(error),
        failedRequests,
      });

      let promptTokens = countPromptTokens(request);
      let repeats = 0;
      while (true) {
        if (signal.aborted) return fail("timeout", signal.reason);
        const { usage } = summarize(responses);
        const limits = {
          promptTokens,
          outputTokens: request.max_tokens,
          searches: Math.max(0, getLimit(request, "web_search") - usage.searches),
          pageReads: Math.max(0, getLimit(request, "web_fetch") - usage.pageReads),
          maxTokensPerPage: RESEARCH_SETTINGS.maxTokensPerPage,
        };
        const reservedUsd = estimateUpperCost(limits);
        const reservation = await reserve(reservedUsd);
        if ("refusal" in reservation) {
          const { failure, message } = REFUSALS[reservation.refusal];
          return fail(failure, message);
        }

        let response: Anthropic.Message;
        try {
          response = await client.messages
            .stream({ ...request, messages }, { signal })
            .on("contentBlock", (block) => readPages([block]).forEach(onPage))
            .finalMessage();
        } catch (error) {
          // An error status means that no answer was started or billed. In any
          // other case the usage is unknown, so the whole amount stays reserved.
          const status = error instanceof Anthropic.APIError && error.status;
          if (status) await record(reservation.release());
          if (signal.aborted) return fail("timeout", error);
          failedRequests.push(status ? `HTTP ${status}` : "No connection");
          if (isRejection(error)) return fail("rejected", error);
          if (repeats === MAX_REPEATS) return fail("service-error", error);
          repeats += 1;
          await wait(readDelay(error) ?? REPEAT_DELAY_MS * repeats, signal);
          continue;
        }

        responses.push(response);
        // Without complete usage, the whole reservation stays.
        if (hasUsage(response)) {
          const costUsd = calculateCost(summarize([response]).usage);
          await record(reservation.settle(costUsd));
          // The estimate was too low, so the next one could be as well.
          if (costUsd > reservedUsd) isBlocked = true;
        }
        if (response.stop_reason !== "pause_turn") {
          return { ...summarize(responses), failedRequests };
        }
        if (responses.length > MAX_CONTINUATIONS) {
          return fail("service-error", "The answer paused too often");
        }
        // A long search can pause. Sending it back lets Claude continue.
        messages.push({ role: "assistant", content: response.content });
        promptTokens = getLargestContext(limits);
      }
    },
  };
}

function hasUsage({ usage }: Anthropic.Message): boolean {
  return (
    Number.isFinite(usage?.input_tokens) && Number.isFinite(usage?.output_tokens)
  );
}

function getLimit(request: Request, name: "web_search" | "web_fetch"): number {
  return request.tools.find((tool) => tool.name === name)?.max_uses ?? 0;
}

/** How long the API asks to wait, if it says so. */
function readDelay(error: unknown): number | null {
  if (!(error instanceof Anthropic.APIError)) return null;
  const milliseconds = Number(error.headers?.get("retry-after-ms") || NaN);
  const seconds = Number(error.headers?.get("retry-after") || NaN);
  if (milliseconds >= 0) return milliseconds;
  return seconds >= 0 ? seconds * 1000 : null;
}

/** Ends early when the time for the whole guide is up. */
function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** True for errors that would happen again, unlike a rate limit or outage. */
function isRejection(error: unknown): boolean {
  if (!(error instanceof Anthropic.APIError) || !error.status) return false;
  return error.status < 500 && ![408, 409, 429].includes(error.status);
}

const FAILURES: Partial<
  Record<Anthropic.StopReason, Failure>
> = {
  refusal: "refused",
  max_tokens: "cut-short",
  model_context_window_exceeded: "cut-short",
  schema_enforcement_failed: "schema-not-met",
};

function summarize(
  messages: Anthropic.Message[],
): Omit<Reply, "failedRequests"> {
  const content = messages.flatMap((message) => message.content);
  const stopReason = messages.at(-1)?.stop_reason;
  const failure = (stopReason && FAILURES[stopReason]) ?? null;
  const answer = content.filter((block) => block.type === "text").at(-1);

  const sum = (read: (usage: Anthropic.Usage) => number | null | undefined) =>
    messages.reduce(
      (total, { usage }) => total + ((usage && read(usage)) ?? 0),
      0,
    );

  return {
    text: failure ? null : (answer?.text ?? null),
    failure,
    errorMessage: null,
    pages: readPages(content),
    usage: {
      requests: messages.length,
      inputTokens: sum((usage) => usage.input_tokens),
      cacheReadTokens: sum((usage) => usage.cache_read_input_tokens),
      cacheWriteTokens: sum((usage) => usage.cache_creation_input_tokens),
      outputTokens: sum((usage) => usage.output_tokens),
      searches: sum((usage) => usage.server_tool_use?.web_search_requests),
      pageReads: sum((usage) => usage.server_tool_use?.web_fetch_requests),
      ...(messages.some(({ usage }) => usage?.inference_geo === "us") && {
        isUsOnly: true,
      }),
    },
    messages,
  };
}

function readPages(content: Anthropic.ContentBlock[]): Page[] {
  return content.flatMap((block): Page[] => {
    if (block.type === "web_search_tool_result") {
      return Array.isArray(block.content)
        ? block.content.map(({ url, title }) => ({ url, title, via: "search" }))
        : [];
    }
    if (
      block.type === "web_fetch_tool_result" &&
      block.content.type === "web_fetch_result"
    ) {
      const { url, content: document } = block.content;
      return [{ url, title: document.title ?? url, via: "read" }];
    }
    return [];
  });
}
