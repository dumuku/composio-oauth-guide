import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  type Budget,
  createMemoryBudget,
  estimateUpperCost,
  type Ledger,
  type SpendingLimits,
} from "@/lib/research/budget";
import {
  createResearcher,
  readPaidConfig,
  RESEARCH_SETTINGS,
} from "@/lib/research/claude";
import type { Store } from "@/lib/store/store";
import { readStore } from "@/lib/stored-guides";
import { MOCK_INPUT, mockAnswers, mockFetch, mockResearcher } from "./mock";
import {
  type CaseInput,
  readText,
  runCase,
  type RunRecord,
  type WorkflowName,
  WORKFLOWS,
} from "./workflow";

// npm run eval:run                    one mocked run, free
// npm run eval:run -- --paid          real runs on the fixed cases
// Options: --workflow baseline|final, --case github, --holdout
//
// Paid runs spend from the same daily budget as the website, which is in the
// database. --local-ledger replaces it with a file, and is only for a setup
// without a database, where the website cannot do paid research either.

/** Upper end of the estimate in METHODOLOGY.md. Not a measurement. */
const ESTIMATED_COST_PER_GUIDE_USD = 1.9;

async function main() {
  const { values } = parseArgs({
    options: {
      paid: { type: "boolean", default: false },
      holdout: { type: "boolean", default: false },
      workflow: { type: "string", default: "baseline" },
      case: { type: "string" },
      "local-ledger": { type: "boolean", default: false },
    },
  });
  if (!(values.workflow in WORKFLOWS)) {
    throw new Error("The workflow must be baseline or final.");
  }
  const workflow = values.workflow as WorkflowName;

  // Also for mocked runs: nobody who selects Gemini may get Claude's path.
  const provider = process.env.RESEARCH_PROVIDER?.trim();
  if (provider === "gemini") {
    throw new Error(
      "Not run: the evaluation supports only RESEARCH_PROVIDER=anthropic. It has no Gemini workflow yet. See eval/CHANGES.md.",
    );
  }

  if (!values.paid) {
    const mock = mockResearcher(mockFetch(mockAnswers(workflow)));
    save(await runCase(workflow, MOCK_INPUT, mock));
    return;
  }

  if (provider !== "anthropic") {
    throw new Error("Not run: a paid run needs RESEARCH_PROVIDER=anthropic.");
  }
  const config = readPaidConfig(process.env);
  if (!config) {
    throw new Error(
      "Not run: paid research needs ANTHROPIC_API_KEY, and a DAILY_RESEARCH_BUDGET_USD and a RESEARCH_RUN_LIMIT_USD above 0.",
    );
  }
  if (config.limits.perRunUsd < LARGEST_REQUEST_USD) {
    // The baseline would be refused, but not the other workflow.
    throw new Error(
      `Not run: one request of the baseline reserves up to $${LARGEST_REQUEST_USD.toFixed(2)}, so RESEARCH_RUN_LIMIT_USD must be at least that high for a fair comparison.`,
    );
  }
  const spending = openLedger(
    readStore(process.env),
    values["local-ledger"],
    config.limits,
  );
  const inputs = loadInputs(values.holdout, values.case);
  console.log(
    `Estimate, not a measurement: up to $${(inputs.length * ESTIMATED_COST_PER_GUIDE_USD).toFixed(2)} for ${inputs.length} guides.`,
  );
  for (const input of inputs) {
    if ((await spending.getRemainingUsd()) < ESTIMATED_COST_PER_GUIDE_USD) {
      throw new Error(
        `Stopped before ${input.id}: not enough of the daily budget is left.`,
      );
    }
    const { budget, finish } = await spending.startRun(input.id);
    const researcher = createResearcher({ apiKey: config.apiKey, budget });
    const run = await runCase(workflow, input, researcher, {
      isHoldout: values.holdout,
    });
    save(run);
    await finish(run);
  }
}

/** What the single request of the baseline reserves. */
const LARGEST_REQUEST_USD = estimateUpperCost({
  promptTokens: 20_000,
  outputTokens: RESEARCH_SETTINGS.maxOutputTokens,
  searches: RESEARCH_SETTINGS.maxSearches,
  pageReads: RESEARCH_SETTINGS.maxPageReads,
  maxTokensPerPage: RESEARCH_SETTINGS.maxTokensPerPage,
});

type Spending = {
  getRemainingUsd: () => Promise<number>;
  startRun: (caseId: string) => Promise<{
    budget: Budget;
    finish: (run: RunRecord) => Promise<void>;
  }>;
};

function openLedger(
  store: Store | null,
  isLocal: boolean,
  limits: SpendingLimits,
): Spending {
  if (store && isLocal) {
    throw new Error(
      "Not run: a database is configured, so the evaluation must use its budget. Leave out --local-ledger.",
    );
  }
  if (store) {
    return {
      getRemainingUsd: () => store.getRemainingUsd(limits.dailyUsd),
      async startRun(caseId) {
        const runId = await store.startEvaluation(caseId);
        return {
          budget: store.getBudget(runId, limits),
          finish: (run) =>
            store.finishRun(runId, {
              // The record in eval/raw/ holds the result.
              result: null,
              problems: [],
              requests: run.usage.requests,
              searches: run.usage.searches,
              pageReads: run.usage.pageReads,
              costUsd: run.costUsd,
              elapsedMs: run.elapsedMs,
            }),
        };
      },
    };
  }
  if (!isLocal) {
    throw new Error(
      "Not run: without SUPABASE_URL and SUPABASE_SECRET_KEY, the evaluation cannot share the daily budget with the website. If nothing else spends money with this key, add --local-ledger.",
    );
  }
  return {
    getRemainingUsd: async () => limits.dailyUsd - readLedger().spentUsd,
    startRun: async () => ({
      budget: createMemoryBudget(limits, readLedger(), saveLedger),
      finish: async () => {},
    }),
  };
}

/** Fails before any paid request if an input is incomplete. */
function loadInputs(isHoldout: boolean, onlyCase?: string): CaseInput[] {
  const path = isHoldout ? "eval/raw/holdout-inputs.json" : "eval/inputs.json";
  if (!existsSync(path)) throw new Error(`Not run: ${path} does not exist.`);
  const cases = JSON.parse(readText(path)) as { id: string; app: string }[];
  const selected = cases.filter(({ id }) => !onlyCase || id === onlyCase);
  if (selected.length === 0) throw new Error("Not run: no such case.");
  return selected.map((item) => {
    const factsPath = `eval/raw/composio-facts/${item.id}.json`;
    if (!existsSync(factsPath)) {
      throw new Error(
        `Not run: ${factsPath} does not exist. Run "npm run eval:facts" first, so that both workflows get the same Composio facts.`,
      );
    }
    return { ...item, composio: JSON.parse(readText(factsPath)) };
  });
}

const SPENDING_FILE = "eval/raw/spending.json";

/** Includes the full reservation of requests whose usage was never reported. */
function readLedger(): Ledger {
  if (!existsSync(SPENDING_FILE)) return { spentUsd: 0 };
  const { day, usd, isBlocked = false } = JSON.parse(readText(SPENDING_FILE));
  // A block stays until somebody has looked at it and removed it from the file.
  return { spentUsd: day === getToday() ? usd : 0, isBlocked };
}

/** Written before and after every request, so a crash loses nothing. */
function saveLedger({ spentUsd, isBlocked }: Ledger) {
  mkdirSync("eval/raw", { recursive: true });
  writeFileSync(
    SPENDING_FILE,
    JSON.stringify({ day: getToday(), usd: spentUsd, isBlocked }),
  );
}

function getToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function save(run: RunRecord) {
  const folder = join("eval/raw", run.kind);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${run.id}.json`), JSON.stringify(run, null, 2));
  const label = run.kind === "mocked" ? "MOCKED, not a measurement" : "Measured";
  console.log(
    `${label}: ${run.caseId}, ${run.workflow}, ${run.result.outcome}. Saved as ${run.id} in ${folder}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
