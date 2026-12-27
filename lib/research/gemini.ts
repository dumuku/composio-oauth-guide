import type { Stage } from "./investigate";
import { z } from "zod";
import { describeTypes } from "./format";
import type { Answer, Failure, Question, Notify, Activity } from "./researcher";

// The only place that asks Gemini. It uses the documented REST address with one
// explicit key. The vendor's own client could pick up other credentials from this
// machine, switch to a paid service or repeat requests unseen.
//
// The model gets no tools: no web search, no code and no other service.

export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";
export type GeminiModel = typeof DEFAULT_GEMINI_MODEL | "gemini-3.8-flash" | "gemini-3.5-flash-lite";

/** Choose once, before a run. An invalid override must not select a fallback. */
export function readGeminiModel(value?: string): GeminiModel | null {
  const model = value?.trim() ?? DEFAULT_GEMINI_MODEL;
  return model === DEFAULT_GEMINI_MODEL || model === "gemini-3.8-flash" || model === "gemini-3.5-flash-lite" ? model : null;
}

export function geminiUrl(model: GeminiModel) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}`;
}

/**
 * For one whole run, including the correction and every failed request. Four
 * requests are the most that a guide needs, and each may be repeated.
 */
export const MAX_ATTEMPTS = 8;
/** For one question. An overload often passes within some seconds. */
const TRIES = 3;
const MAX_OUTPUT_TOKENS = 48_000;
/** A longer prompt is not sent. The evidence has smaller limits of its own. */
const MAX_PROMPT_CHARACTERS = 420_000;
/** The first pause. The second is three times as long. Both vary a little. */
const REPEAT_DELAY_MS = 2_000;
/** A longer pause would leave the visitor waiting without any progress. */
const LONGEST_DELAY_MS = 30_000;
/** Identification is short. A long answer is given more time before a repeat. */
const TRY_MS = { identify: 30_000, investigate: 60_000, consolidate: 75_000 };
const IDENTIFY_MS = 65_000;
/**
 * Gemini rejects the exact format of a whole guide, because it has "too many
 * states". Above this size, only the structure is enforced, and the prompt
 * explains the rest. Without any schema, the answer was sometimes no JSON.
 */
const MAX_SCHEMA_CHARACTERS = 6_000;

export type GeminiUsage = {
  /** Every request that was sent, including failed ones. */
  attempts: number;
  timings: {
    stage: Stage;
    status: number;
    elapsedMs: number;
    deadline?: Activity["deadline"];
    /** Of this request. Missing if the service did not report them. */
    tokens?: { input: number; output: number; thoughts: number };
    /** Which limit a 429 named. Never the text of the error. */
    quota?: QuotaPeriod;
  }[];
  /** The model as the API names it. Null before the first answer. */
  model: string | null;
  /** Null if no answer reported its usage. */
  tokens: { input: number; output: number; thoughts: number } | null;
  answersWithoutUsage: number;
};

export type GeminiClient = {
  ask: (
    question: Question,
    signal: AbortSignal,
    stage?: Stage,
    notify?: Notify,
  ) => Promise<Answer>;
  getUsage: () => GeminiUsage;
  /** Numbers of errors only, never the text of an error. */
  failedRequests: string[];
};

const count = z.number().nonnegative().catch(0);
const responseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(
                z.object({
                  text: z.string().optional(),
                  thought: z.boolean().optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  modelVersion: z.string().optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number(),
      candidatesTokenCount: count,
      thoughtsTokenCount: count,
    })
    .optional()
    .catch(undefined),
});

export function createGemini(
  apiKey: string,
  send: typeof fetch,
  delayMs = REPEAT_DELAY_MS,
  model: GeminiModel = DEFAULT_GEMINI_MODEL,
): GeminiClient {
  const failedRequests: string[] = [];
  const usage: GeminiUsage = {
    attempts: 0,
    timings: [],
    model: null,
    tokens: null,
    answersWithoutUsage: 0,
  };
  /** False once the API has rejected a schema. */
  let acceptsSchema = true;
  let identificationEnd: number | undefined;

  const answer = (text: string | null, failure: Failure | null): Answer => ({
    text,
    failure,
    pages: [],
    usage: { searches: 0, pageReads: 0 },
  });

  async function ask(
    { prompt, format, limits }: Question,
    signal: AbortSignal,
    stage: Stage = "consolidate",
    notify?: Notify,
  ): Promise<Answer> {
    const exact = toGeminiSchema(format);
    const isSmall = JSON.stringify(exact).length <= MAX_SCHEMA_CHARACTERS;
    const schema = isSmall ? exact : toStructure(format);
    // A value of any type cannot be enforced.
    const isEnforced = acceptsSchema && !JSON.stringify(schema).includes(":{}");
    const text = isEnforced && isSmall ? prompt : describeFormat(prompt, format);
    if (text.length > MAX_PROMPT_CHARACTERS) return answer(null, "rejected");
    const body = JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        maxOutputTokens: Math.min(limits.maxOutputTokens, MAX_OUTPUT_TOKENS),
        responseMimeType: "application/json",
        // Writing the guide needs more thought than finding facts.
        thinkingConfig: { thinkingLevel: stage === "consolidate" ? "medium" : "low" },
        ...(isEnforced && { responseJsonSchema: schema }),
      },
    });

    const identifying = stage === "identify";
    // For the whole question, so a repeat cannot use up the run.
    if (identifying) identificationEnd = performance.now() + IDENTIFY_MS;
    const remaining = () =>
      identifying ? identificationEnd! - performance.now() : Infinity;
    function expired(deadline: Activity["deadline"]) {
      notify?.({ type: "activity", operation: "deadline", deadline });
      return answer(null, "timeout");
    }
    let stalled = false;
    for (let repeats = 0; ; repeats += 1) {
      if (signal.aborted) return expired("overall");
      if (remaining() <= 0) return expired("identify");
      if (usage.attempts >= MAX_ATTEMPTS) return answer(null, "attempt-limit");
      usage.attempts += 1;
      const started = performance.now();
      const left = remaining();
      const controller = new AbortController();
      const limitMs = Math.ceil(Math.min(TRY_MS[stage], left));
      const timer = setTimeout(() => controller.abort(), limitMs);
      const requestSignal = AbortSignal.any([signal, controller.signal]);
      const timing: GeminiUsage["timings"][number] = { stage, status: 0, elapsedMs: 0 };
      usage.timings.push(timing);
      notify?.({ type: "activity", operation: "gemini", attempt: repeats + 1, limitMs });
      let retryDelay = delayMs * 3 ** repeats * (1 + Math.random() / 4);
      let status = 0;
      try {
        const response = await send(`${geminiUrl(model)}:generateContent`, {
          method: "POST",
          headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
          body,
          cache: "no-store",
          redirect: "error",
          signal: requestSignal,
        });
        timing.status = status = response.status;
        const raw = await response.text();
        requestSignal.throwIfAborted();
        if (response.ok) return readAnswer(JSON.parse(raw), timing);
        const asked = readDelay(response.headers.get("retry-after"), raw);
        if (asked !== null) retryDelay = Math.max(retryDelay, asked);
        const period = status === 429 ? readQuotaPeriod(raw) : null;
        // Without a period or a pause, nothing says that a repeat could help.
        const failure =
          period === "minute" || (period === "unknown" && asked !== null)
            ? null
            : explainError(status, raw, isEnforced);
        failedRequests.push(`Gemini HTTP ${status}${period ? ` (${period})` : ""}`);
        if (period) timing.quota = period;
        if (failure === "schema-not-met") acceptsSchema = false;
        if (failure) return answer(null, failure);
      } catch {
        if (requestSignal.aborted) {
          timing.deadline = signal.aborted
            ? "overall"
            : left <= TRY_MS[stage]
              ? "identify"
              : "attempt";
          // One repeat, because a stalled request says nothing about the next.
          if (timing.deadline !== "attempt" || stalled) return expired(timing.deadline);
          stalled = true;
          failedRequests.push("Gemini attempt timed out");
        } else {
          failedRequests.push(status ? "Gemini answer unreadable" : "Gemini no answer");
          // A second request after an answer could use up the quota for nothing.
          if (status) return answer(null, "service-error");
        }
      } finally {
        clearTimeout(timer);
        timing.elapsedMs = Math.round(performance.now() - started);
      }
      if (
        repeats + 1 >= TRIES ||
        retryDelay >= remaining() ||
        retryDelay > LONGEST_DELAY_MS ||
        usage.attempts >= MAX_ATTEMPTS
      )
        return answer(null, "service-error");
      notify?.({
        type: "activity",
        operation: "backoff",
        status,
        limitMs: Math.round(retryDelay),
      });
      await wait(retryDelay, signal);
    }
  }

  function readAnswer(json: unknown, timing: GeminiUsage["timings"][number]): Answer {
    const response = responseSchema.parse(json);
    usage.model = response.modelVersion ?? usage.model;
    const reported = response.usageMetadata;
    if (reported) {
      timing.tokens = {
        input: reported.promptTokenCount,
        output: reported.candidatesTokenCount,
        thoughts: reported.thoughtsTokenCount,
      };
      const { input, output, thoughts } = usage.tokens ?? {
        input: 0,
        output: 0,
        thoughts: 0,
      };
      usage.tokens = {
        input: input + reported.promptTokenCount,
        output: output + reported.candidatesTokenCount,
        thoughts: thoughts + reported.thoughtsTokenCount,
      };
    } else {
      usage.answersWithoutUsage += 1;
    }
    const candidate = response.candidates?.[0];
    if (response.promptFeedback?.blockReason) return answer(null, "refused");
    const reason = candidate?.finishReason;
    if (reason !== "STOP") {
      return answer(null, (reason && FAILURES[reason]) || "schema-not-met");
    }
    const text = (candidate?.content?.parts ?? [])
      .flatMap((part) => (part.thought || !part.text ? [] : [part.text]))
      .join("");
    return text ? answer(text, null) : answer(null, "schema-not-met");
  }

  return { ask, failedRequests, getUsage: () => structuredClone(usage) };
}

const FAILURES: Record<string, Failure> = {
  MAX_TOKENS: "cut-short",
  SAFETY: "refused",
  RECITATION: "refused",
  BLOCKLIST: "refused",
  PROHIBITED_CONTENT: "refused",
  SPII: "refused",
};

type QuotaPeriod = "minute" | "day" | "unknown";

/** A limit per minute passes by itself. A limit per day does not. */
function readQuotaPeriod(text: string): QuotaPeriod {
  if (/per_?day|daily|quota_exceeded/i.test(text)) return "day";
  return /per_?minute|per-minute|rate_limit_exceeded/i.test(text) ? "minute" : "unknown";
}

/** The pause that the service asks for, from its header or its error details. */
function readDelay(header: string | null, text: string): number | null {
  const inBody = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(text)?.[1];
  const delays = [
    header && /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header ?? "") - Date.now(),
    Number(inBody ?? NaN) * 1000,
  ].filter((delay) => Number.isFinite(delay));
  return delays.length > 0 ? Math.max(0, ...delays) : null;
}

/** Null for a fault that may pass. The text is only searched, never kept. */
function explainError(status: number, text: string, hasSchema: boolean): Failure | null {
  if (status === 429 || status === 402) return "quota";
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 400) {
    if (/api[ _]key|failed_precondition/i.test(text)) return "unauthorized";
    // The correction then sends the format as text. See `acceptsSchema`.
    return hasSchema ? "schema-not-met" : "rejected";
  }
  return status >= 500 || status === 408 ? null : "rejected";
}

function describeFormat(prompt: string, format: z.ZodType): string {
  return `${prompt}

# JSON

Return one JSON object of the type Answer, and nothing else. Include every field, also when its value is null or an empty list. Only fields marked with "?" may be left out. Add no other field. Write it on one line, without indentation. An "id" has lowercase letters, digits and single hyphens. A "string" is never empty and never null.

${describeTypes(format)}`;
}

/** What Gemini documents for structured output. It ignores or rejects others. */
const KEYWORDS = [
  "type",
  "description",
  "properties",
  "required",
  "additionalProperties",
  "enum",
  "items",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "anyOf",
];

type Schema = Record<string, unknown>;

/**
 * The same format in the subset that Gemini supports. Rules that get lost here,
 * such as patterns, are still checked: every answer goes through the full Zod
 * schema.
 */
export function toGeminiSchema(format: z.ZodType): Schema {
  const convert = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(convert);
    if (value === null || typeof value !== "object") return value;
    const { const: only, oneOf, properties, ...rest } = value as Schema;
    return {
      ...Object.fromEntries(
        Object.entries(rest)
          .filter(([key]) => KEYWORDS.includes(key))
          .map(([key, child]) => [key, convert(child)]),
      ),
      ...(only !== undefined && { enum: [only] }),
      ...(oneOf !== undefined && { anyOf: convert(oneOf) }),
      ...(properties !== undefined && {
        properties: Object.fromEntries(
          Object.entries(properties as Schema).map(([key, child]) => [
            key,
            convert(child),
          ]),
        ),
      }),
    };
  };
  return convert(z.toJSONSchema(format)) as Schema;
}

/**
 * Only the structure of a large format: its fields, lists and types. Allowed
 * words and lengths are left out, and every answer is still checked for them.
 */
export function toStructure(format: z.ZodType): Schema {
  const convert = (value: unknown): Schema => {
    const { $ref, $defs, const: only, anyOf, oneOf, properties, items, ...rest } =
      value as Schema;
    if ($ref) return { $ref };
    const choices = ((anyOf ?? oneOf ?? []) as Schema[]).map(convert);
    const others = choices.filter(({ type }) => type !== "null");
    // "string or null" as one type needs fewer states than two choices.
    const isNullable =
      others.length === 1 && choices.length === 2 && typeof others[0].type === "string";
    return {
      ...($defs !== undefined && { $defs: convertAll($defs) }),
      ...(rest.type !== undefined && { type: rest.type }),
      ...(only !== undefined && { enum: [only] }),
      ...(Array.isArray(rest.enum) && { type: "string" }),
      ...(properties !== undefined && {
        properties: convertAll(properties),
        required: rest.required,
      }),
      ...(items !== undefined && { items: convert(items) }),
      ...(isNullable
        ? { ...others[0], type: [others[0].type, "null"] }
        : choices.length > 0 && { anyOf: choices }),
    };
  };
  const convertAll = (fields: unknown) =>
    Object.fromEntries(
      Object.entries(fields as Schema).map(([key, child]) => [key, convert(child)]),
    );
  return convert(z.toJSONSchema(format, { reused: "ref" }));
}

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    const timer = setTimeout(done, milliseconds);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted) done();
  });
}
