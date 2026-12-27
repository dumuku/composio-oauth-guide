import type { Stage } from "./investigate";
import { z } from "zod";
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

/** For one whole run, including the correction and every failed request. */
export const MAX_ATTEMPTS = 8; // Four logical requests, one retry each for a transient transport error.
const MAX_OUTPUT_TOKENS = 48_000;
/** A longer prompt is not sent. The evidence has smaller limits of its own. */
const MAX_PROMPT_CHARACTERS = 420_000;
const REPEAT_DELAY_MS = 2_000;
/**
 * The documentation says that very large or deeply nested schemas may be
 * rejected, without a number. A rejection would use up the one correction, so
 * the format of a whole guide goes into the prompt instead.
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
    const schema = toGeminiSchema(format);
    const isEnforced =
      acceptsSchema && JSON.stringify(schema).length <= MAX_SCHEMA_CHARACTERS;
    // As text, the complete format with all of its rules is fine.
    const text = isEnforced ? prompt : describeFormat(prompt, z.toJSONSchema(format));
    if (text.length > MAX_PROMPT_CHARACTERS) return answer(null, "rejected");
    const body = JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: {
        maxOutputTokens: Math.min(limits.maxOutputTokens, MAX_OUTPUT_TOKENS),
        thinkingConfig: { thinkingLevel: "low" },
        responseMimeType: "application/json",
        ...(isEnforced && { responseJsonSchema: schema }),
      },
    });

    const identifying = stage === "identify";
    if (identifying) identificationEnd ??= performance.now() + 65_000;
    const remaining = () =>
      identifying ? identificationEnd! - performance.now() : Infinity;
    function expired(deadline: Activity["deadline"]) {
      notify?.({ type: "activity", operation: "deadline", deadline });
      return answer(null, "timeout");
    }
    for (let repeats = 0; ; repeats += 1) {
      if (signal.aborted) return expired("overall");
      if (remaining() <= 0) return expired("identify");
      if (usage.attempts >= MAX_ATTEMPTS) return answer(null, "attempt-limit");
      usage.attempts += 1;
      const started = performance.now();
      const left = remaining();
      const controller = new AbortController();
      const limitMs = identifying ? Math.ceil(Math.min(30_000, left)) : undefined;
      const timer =
        limitMs !== undefined ? setTimeout(() => controller.abort(), limitMs) : undefined;
      const requestSignal = AbortSignal.any([signal, controller.signal]);
      const timing: GeminiUsage["timings"][number] = { stage, status: 0, elapsedMs: 0 };
      usage.timings.push(timing);
      notify?.({ type: "activity", operation: "gemini", attempt: repeats + 1, limitMs });
      let retryDelay = delayMs;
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
        if (response.ok) return readAnswer(JSON.parse(raw));
        const retryAfter = response.headers.get("retry-after");
        if (retryAfter) {
          const delay = /^\d+$/.test(retryAfter)
            ? Number(retryAfter) * 1000
            : Date.parse(retryAfter) - Date.now();
          if (Number.isFinite(delay)) retryDelay = Math.max(retryDelay, delay);
        }
        const failure = explainError(status, raw, isEnforced);
        failedRequests.push(`Gemini HTTP ${status}`);
        if (failure === "schema-not-met") acceptsSchema = false;
        if (failure) return answer(null, failure);
      } catch {
        if (requestSignal.aborted) {
          timing.deadline = signal.aborted
            ? "overall"
            : left <= 30_000
              ? "identify"
              : "attempt";
          return expired(timing.deadline);
        }
        failedRequests.push(status ? "Gemini answer unreadable" : "Gemini no answer");
        // A second request after an answer could use up the quota for nothing.
        if (status) return answer(null, "service-error");
      } finally {
        clearTimeout(timer);
        timing.elapsedMs = Math.round(performance.now() - started);
      }
      if (
        repeats ||
        retryDelay >= remaining() ||
        retryDelay > 10_000 ||
        usage.attempts >= MAX_ATTEMPTS
      )
        return answer(null, "service-error");
      notify?.({ type: "activity", operation: "backoff", status });
      await wait(retryDelay, signal);
    }
  }

  function readAnswer(json: unknown): Answer {
    const response = responseSchema.parse(json);
    usage.model = response.modelVersion ?? usage.model;
    const reported = response.usageMetadata;
    if (reported) {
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

function describeFormat(prompt: string, schema: unknown): string {
  return `${prompt}

# JSON

Return one JSON object that matches this JSON schema, and nothing else. Include every required field, also when its value is null or an empty list. Add no other field.

${JSON.stringify(schema)}`;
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
