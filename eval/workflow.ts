import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  buildRequest,
  calculateCost,
  type Reply,
  RESEARCH_SETTINGS,
  type Researcher,
  type Usage,
} from "@/lib/research/claude";
import type { ComposioFacts } from "@/lib/research/composio";
import { investigate } from "@/lib/research/investigate";
import {
  OUTPUT_RULES,
  type ReadResult,
  readOutput,
  researchOutputSchema,
} from "@/lib/research/output";
import type { Page } from "@/lib/research/researcher";

// Runs one workflow on one case and records what happened. This file must
// never read the checks: see tests/prompt-isolation.test.ts.

const TIME_LIMIT_MS = 280_000;

/** Everything a workflow is given. Both workflows get the same object. */
export type CaseInput = {
  id: string;
  app: string;
  composio: {
    /** The facts in words. Both workflows put the same text in their prompts. */
    facts: string;
    sourceUrls: string[];
    /** The same facts for the application, which applies the gate with them. */
    details: Omit<ComposioFacts, "text" | "sourceUrls">;
  };
};

type Workflow = (
  input: CaseInput,
  ask: (request: ReturnType<typeof buildRequest>) => Promise<Reply>,
) => Promise<{ replies: Reply[]; answer: string | null }>;

export const WORKFLOWS: { baseline: Workflow; final: Workflow } = {
  baseline: async (input, ask) => {
    const reply = await ask(buildBaselineRequest(input));
    return { replies: [reply], answer: reply.text };
  },
  // The answer is graded before the application checks or changes it.
  final: ({ app, composio: { facts, sourceUrls, details } }, ask) =>
    investigate(app, {
      ask: ({ prompt, format, limits }) => ask(buildRequest(prompt, format, limits)),
      readFacts: async () => ({ ...details, text: facts, sourceUrls }),
      today: new Date().toISOString().slice(0, 10),
    }),
};

export type WorkflowName = keyof typeof WORKFLOWS;

export function buildBaselineRequest(input: CaseInput) {
  const values: Record<string, string> = {
    app: input.app,
    composio_facts: input.composio.facts,
    max_searches: String(RESEARCH_SETTINGS.maxSearches),
    max_page_reads: String(RESEARCH_SETTINGS.maxPageReads),
    output_rules: OUTPUT_RULES,
  };
  const prompt = readText("eval/baseline-prompt.md").replace(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => values[name],
  );
  return buildRequest(prompt, researchOutputSchema);
}

export type RunRecord = {
  id: string;
  kind: Researcher["kind"];
  workflow: WorkflowName;
  caseId: string;
  isHoldout: boolean;
  startedAt: string;
  /** The models that answered, as reported by the API. */
  models: string[];
  /** Equal for two runs that had the same inputs, settings and format. */
  conditions: string;
  /** Identifies exactly what was sent. */
  requestHash: string;
  result:
    | ReadResult
    | { outcome: "failed"; reason: string; message: string | null };
  pages: Page[];
  /** Every failed request, including those that a retry made up for. */
  failedRequests: string[];
  elapsedMs: number;
  usage: Usage;
  /** False when a request was aborted, so its usage was never reported. */
  isUsageComplete: boolean;
  /** Calculated from usage and list prices. */
  costUsd: number;
  replies: Reply[];
};

export async function runCase(
  workflow: WorkflowName,
  input: CaseInput,
  researcher: Researcher,
  { isHoldout = false, timeLimitMs = TIME_LIMIT_MS } = {},
): Promise<RunRecord> {
  const run = WORKFLOWS[workflow];

  const requests: unknown[] = [];
  const signal = AbortSignal.timeout(timeLimitMs);
  const startedAt = new Date();
  const start = performance.now();
  const { replies, answer } = await run(input, (request) => {
    requests.push(request);
    return researcher.ask(request, signal);
  });
  const elapsedMs = Math.round(performance.now() - start);

  const last = replies[replies.length - 1];
  const usage = addUsage(replies.map((reply) => reply.usage));
  const today = startedAt.toISOString().slice(0, 10);
  return {
    id: randomUUID().slice(0, 8),
    kind: researcher.kind,
    workflow,
    caseId: input.id,
    isHoldout,
    startedAt: startedAt.toISOString(),
    models: [
      ...new Set(
        replies.flatMap(({ messages }) => messages.map(({ model }) => model)),
      ),
    ],
    conditions: fingerprintConditions(input),
    requestHash: sha256(JSON.stringify(requests)),
    result:
      answer === null
        ? {
            outcome: "failed",
            reason: last.failure ?? "no-answer",
            message: last.errorMessage,
          }
        : readOutput(answer, today),
    pages: [
      ...input.composio.sourceUrls.map(
        (url): Page => ({ url, title: "Composio facts", via: "read" }),
      ),
      ...replies.flatMap((reply) => reply.pages),
    ],
    failedRequests: replies.flatMap((reply) => reply.failedRequests),
    elapsedMs,
    usage,
    isUsageComplete: replies.every(
      ({ failure }) => failure !== "timeout" && failure !== "service-error",
    ),
    costUsd: calculateCost(usage),
    replies,
  };
}

/** Covers everything that must be the same for a fair comparison. */
export function fingerprintConditions(input: CaseInput): string {
  const { tools, output_config } = buildRequest("", researchOutputSchema);
  return sha256(
    JSON.stringify([
      input.app,
      input.composio,
      RESEARCH_SETTINGS,
      tools,
      output_config,
      OUTPUT_RULES,
    ]),
  );
}

function addUsage(all: Usage[]): Usage {
  return all.reduce((total, usage) => ({
    requests: total.requests + usage.requests,
    inputTokens: total.inputTokens + usage.inputTokens,
    cacheReadTokens: total.cacheReadTokens + usage.cacheReadTokens,
    cacheWriteTokens: total.cacheWriteTokens + usage.cacheWriteTokens,
    outputTokens: total.outputTokens + usage.outputTokens,
    searches: total.searches + usage.searches,
    pageReads: total.pageReads + usage.pageReads,
    ...((total.isUsOnly || usage.isUsOnly) && { isUsOnly: true }),
  }));
}

/** Git may convert line endings on Windows, so they are always normalized. */
export function readText(path: string): string {
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
