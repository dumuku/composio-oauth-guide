import { execFile } from "node:child_process";
import { describe, expect, test } from "vitest";
import {
  MOCK_CHECKS,
  MOCK_INPUT,
  MOCK_RESEARCH,
  mockAnswer,
  mockAnswers,
  mockFetch,
  mockResearcher,
  mockText,
} from "@/eval/mock";
import { decide, type ReportRow } from "@/eval/decision";
import { buildReport } from "@/eval/report";
import {
  createSheet,
  findMissingParts,
  findSheetProblems,
  getGuide,
  measureTraceability,
  sampleClaims,
  scoreSheet,
  type Sheet,
} from "@/eval/score";
import {
  fingerprintConditions,
  runCase,
  type RunRecord,
  type WorkflowName,
} from "@/eval/workflow";

function mockRun(
  message: Parameters<typeof mockFetch>[0][number] = {
    content: [...MOCK_RESEARCH, mockText(mockAnswer())],
  },
): Promise<RunRecord> {
  const researcher = mockResearcher(mockFetch([message]));
  return runCase("baseline", MOCK_INPUT, researcher);
}

const run = await mockRun();
const failedRun = await mockRun({ content: [], stop_reason: "refusal" });

/** Grades every item, using quotes that are in the example guide. */
function gradeSheet(target: RunRecord, change?: (sheet: Sheet) => void): Sheet {
  const sheet = createSheet(target, MOCK_CHECKS);
  if (getGuide(target)) {
    const quotes = ["Create an app and paste the redirect URI", "team:export", ""];
    sheet.checks.forEach((check, index) => {
      check.result = "met";
      check.quote = quotes[index];
    });
    for (const claim of sheet.claims) claim.result = "supported";
    sheet.nextStep = { score: 2, reason: "Names the place and the action." };
  }
  change?.(sheet);
  return sheet;
}

describe("running a case", () => {
  test("records the answer, usage and calculated cost as mocked", () => {
    expect(run).toMatchObject({
      kind: "mocked",
      workflow: "baseline",
      models: ["claude-opus-5-6"],
      result: { outcome: "guide", problems: [] },
      usage: { requests: 1, inputTokens: 1000, outputTokens: 500, searches: 1 },
      isUsageComplete: true,
    });
    expect(run.costUsd).toBeCloseTo(0.024);
    expect(run.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(run.replies[0].messages).toHaveLength(1);
  });

  test("records a failure instead of losing it", async () => {
    expect(failedRun.result).toMatchObject({
      outcome: "failed",
      reason: "refused",
    });
    const never: typeof fetch = (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const late = await runCase(
      "baseline",
      MOCK_INPUT,
      mockResearcher(never),
      { timeLimitMs: 20 },
    );
    expect(late.result).toMatchObject({ outcome: "failed", reason: "timeout" });
    expect(late.isUsageComplete).toBe(false);
  });

  test("the final workflow runs in stages, under the same conditions", async () => {
    const requests: { messages: { content: string }[]; tools: unknown[] }[] = [];
    const final = await runCase(
      "final",
      MOCK_INPUT,
      mockResearcher(mockFetch(mockAnswers("final"), requests)),
    );
    expect(final).toMatchObject({
      kind: "mocked",
      workflow: "final",
      result: { outcome: "guide", problems: [] },
      usage: { requests: 4 },
      conditions: run.conditions,
    });
    // Both workflows get the same facts. Writing and correcting the guide
    // happens without web access.
    for (const { messages } of requests) {
      expect(messages[0].content).toContain(MOCK_INPUT.composio.facts);
    }
    expect(requests.map(({ tools }) => tools.length)).toEqual([2, 2, 0, 0]);
  });

  test("a stop at the gate is an answer in the same format", async () => {
    const [discovery] = mockAnswers("final");
    const text = JSON.stringify(discovery).replace(
      '\\"status\\":\\"supported\\"',
      '\\"status\\":\\"unsupported\\"',
    );
    const final = await runCase(
      "final",
      MOCK_INPUT,
      mockResearcher(mockFetch([JSON.parse(text)])),
    );
    expect(final.result).toMatchObject({
      outcome: "stopped",
      reason: "oauth-unsupported",
    });
  });

  test("different evidence gives different conditions", () => {
    expect(run.conditions).toBe(fingerprintConditions(MOCK_INPUT));
    const other = {
      ...MOCK_INPUT,
      composio: { ...MOCK_INPUT.composio, facts: "Something else." },
    };
    expect(fingerprintConditions(other)).not.toBe(run.conditions);
  });
});

describe("grading", () => {
  test("the sheet hides the workflow, time and cost", () => {
    const sheet = createSheet(run, MOCK_CHECKS);
    expect(Object.keys(sheet)).toEqual([
      "runId",
      "gradedBy",
      "checks",
      "claims",
      "nextStep",
      "guide",
    ]);
    expect(JSON.stringify(sheet)).not.toMatch(/baseline|elapsedMs|costUsd/);
  });

  test("nothing is scored until everything is graded", () => {
    expect(scoreSheet(createSheet(run, MOCK_CHECKS))).toBeNull();
    const almost = gradeSheet(run, (sheet) => void (sheet.nextStep.score = null));
    expect(scoreSheet(almost)).toBeNull();
  });

  test("counts results and keeps unknowns out of the rates", () => {
    const sheet = gradeSheet(run, ({ checks, claims }) => {
      checks[0].result = "missing";
      checks[1].result = "not-applicable";
      checks[2].result = "unclear";
      claims[0].result = "contradicted";
      claims[1].result = "not-found";
      claims[2].result = "unreachable";
    });
    expect(scoreSheet(sheet)).toMatchObject({
      checks: { count: 0, of: 1 },
      criticalFailures: ["example-register"],
      wrong: [],
      unclear: ["example-no-invented-wait"],
      notApplicable: ["example-export-scope"],
      claims: { count: 7, of: 9 },
      unreachable: 1,
      unsupportedClaims: 2,
      nextStep: 2,
    });
  });

  test("an invented fact counts as an unsupported claim", () => {
    const sheet = gradeSheet(run, ({ checks }) => {
      checks[2].result = "wrong";
    });
    expect(scoreSheet(sheet)).toMatchObject({
      wrong: ["example-no-invented-wait"],
      criticalFailures: [],
      unsupportedClaims: 1,
    });
  });

  test("a run without a guide fails every unconditional check", () => {
    const sheet = createSheet(failedRun, MOCK_CHECKS);
    expect(scoreSheet(sheet)).toMatchObject({
      checks: { count: 0, of: 2 },
      criticalFailures: ["example-register"],
      notApplicable: ["example-export-scope"],
      nextStep: 0,
    });
  });

  test("a sheet with invented quotes or changed checks is rejected", () => {
    const problemsAfter = (change: (sheet: Sheet) => void) =>
      findSheetProblems(gradeSheet(run, change), MOCK_CHECKS);
    expect(problemsAfter(() => {})).toEqual([]);
    expect(
      problemsAfter(({ checks }) => void (checks[0].quote = "Not in there")),
    ).toEqual(["example-register: the quote is not in the guide"]);
    expect(problemsAfter(({ checks }) => void (checks[0].quote = ""))).toEqual([
      'example-register: "met" needs a quote from the guide',
    ]);
    expect(
      problemsAfter(({ checks }) => void (checks[0].result = "not-applicable")),
    ).toHaveLength(1);
    expect(problemsAfter(({ checks }) => void checks.pop())).toHaveLength(1);
  });
});

describe("automatic measures", () => {
  const guide = () => structuredClone(getGuide(run)!);

  test("a source that was never returned is not traceable", () => {
    const { count, of } = measureTraceability(run);
    expect(count).toBe(of);
    expect(of).toBeGreaterThan(0);
    expect(measureTraceability({ ...run, pages: [] })).toEqual({ count: 0, of });
  });

  test("the claim sample is fixed and covers the whole guide", () => {
    const sample = sampleClaims(guide());
    expect(sample).toEqual(sampleClaims(guide()));
    expect(new Set(sample.map(({ claim }) => claim)).size).toBe(10);
    expect(sample[0].where).toBe("app.oauth");
    expect(sample[9].where).toBe("steps.1");
    expect(sample[0].sources).toEqual(["https://developers.acme.com/oauth"]);
  });

  test("missing parts are named", () => {
    expect(findMissingParts(guide())).toEqual([
      "prerequisites",
      "validation steps",
      "blockers",
    ]);
  });
});

function row(
  workflow: WorkflowName,
  change?: (sheet: Sheet) => void,
  changes: Partial<RunRecord> = {},
): ReportRow {
  const target: RunRecord = { ...run, kind: "measured", workflow, ...changes };
  return {
    run: target,
    sheet: gradeSheet(target, change),
    checks: MOCK_CHECKS,
    fileHash: "hash",
  };
}
const setCheck =
  (index: number, result: Sheet["checks"][number]["result"]) =>
  ({ checks }: Sheet) => {
    const quote = result === "wrong" ? "team:export" : "";
    Object.assign(checks[index], { result, quote });
  };
const setClaim =
  (result: Sheet["claims"][number]["result"]) =>
  ({ claims }: Sheet) =>
    void (claims[0].result = result);
const missing = setCheck(0, "missing");
const lostRun = {
  failedRequests: ["HTTP 529", "HTTP 529", "HTTP 529"],
  result: {
    outcome: "failed",
    reason: "service-error",
    message: "529 overloaded",
  },
} satisfies Partial<RunRecord>;

describe("the decision", () => {
  const verdictOn = (...rows: ReportRow[]) => decide(["example"], rows).verdict;

  test("follows the rule", () => {
    expect(verdictOn(row("baseline", missing), row("final"))).toBe("Better");
    expect(verdictOn(row("baseline"), row("final", missing))).toBe("Worse");
    expect(verdictOn(row("baseline"), row("final"))).toBe(
      "No improvement shown",
    );
    // Fewer critical failures do not outweigh a new wrong answer...
    expect(
      verdictOn(row("baseline", missing), row("final", setCheck(2, "wrong"))),
    ).toBe("No improvement shown");
    // ...or a claim that its source does not support.
    expect(
      verdictOn(row("baseline", missing), row("final", setClaim("not-found"))),
    ).toBe("No improvement shown");
  });

  test("an unclear result cannot replace a failure to win", () => {
    const { verdict, reasons } = decide(
      ["example"],
      [row("baseline", missing), row("final", setCheck(0, "unclear"))],
    );
    expect(verdict).toBe("Insufficient evidence");
    expect(reasons.at(-1)).toBe(
      'The uncertain results could change the verdict from "No improvement shown" to "Better".',
    );
  });

  test("an unreachable source cannot hide a weaker claim", () => {
    expect(
      verdictOn(row("baseline", missing), row("final", setClaim("unreachable"))),
    ).toBe("Insufficient evidence");
  });

  test("leaving a topic out cannot avoid a failure to win", () => {
    const { verdict, reasons } = decide(
      ["example"],
      [
        row("baseline", setCheck(1, "missing")),
        row("final", setCheck(1, "not-applicable")),
      ],
    );
    expect(verdict).toBe("No improvement shown");
    expect(reasons[0]).toContain("Compared on 2 of 3 checks");
  });

  test("uncertain results that change nothing do not block a verdict", () => {
    const twoFailures = (sheet: Sheet) => {
      missing(sheet);
      setCheck(1, "missing")(sheet);
      setCheck(2, "wrong")(sheet);
      setClaim("not-found")(sheet);
    };
    expect(
      verdictOn(row("baseline", twoFailures), row("final", setCheck(2, "unclear"))),
    ).toBe("Better");
  });

  test("names why a comparison cannot be made", () => {
    const reasonFor = (...rows: ReportRow[]) => {
      const { verdict, reasons } = decide(["example"], rows);
      expect(verdict).toBe("Insufficient evidence");
      return reasons.join();
    };
    const final = (changes: Partial<RunRecord>) =>
      row("final", undefined, changes);
    expect(reasonFor(row("baseline"))).toContain("both workflows need a result");
    expect(reasonFor(row("baseline", undefined, lostRun), final({}))).toContain(
      "both workflows need a result",
    );
    expect(reasonFor(row("baseline"), final({}), final({}))).toContain(
      "different number of runs",
    );
    expect(
      reasonFor(
        row("baseline"),
        row("final", ({ nextStep }) => void (nextStep.score = null)),
      ),
    ).toContain("not every run is graded");
    expect(reasonFor(row("baseline"), final({ conditions: "other" }))).toContain(
      "inputs, settings or output format differ",
    );
    expect(reasonFor(row("baseline"), final({ models: ["other"] }))).toContain(
      "different models",
    );
    expect(
      reasonFor(
        row("baseline"),
        final({ usage: { ...run.usage, searches: 13 } }),
      ),
    ).toContain("exceeded the search or page limit");
    const allUnreachable = ({ claims }: Sheet) => {
      for (const claim of claims) claim.result = "unreachable";
    };
    expect(reasonFor(row("baseline"), row("final", allUnreachable))).toContain(
      "no claim that could be checked",
    );
  });

  test("is not run when there are no runs", () => {
    expect(decide(["example"], [])).toEqual({ verdict: "Not run", reasons: [] });
  });
});

describe("the report", () => {
  const report = (...rows: ReportRow[]) =>
    buildReport("measured", ["example"], rows);

  test("shows uncertain counts next to the accuracy", () => {
    const text = report(
      row("baseline", (sheet) => {
        setCheck(2, "unclear")(sheet);
        setCheck(1, "not-applicable")(sheet);
        setClaim("unreachable")(sheet);
      }),
    );
    // Checks, unclear, not applicable, critical, claims, unreachable, next step.
    expect(text).toContain(
      "| example | baseline | Guide | 1/1 | 1 | 1 | 0 | 9/9 | 1 | 2 |",
    );
    expect(text).toContain("Unclear: example-no-invented-wait.");
  });

  test("shows missing results as not run", () => {
    expect(report(row("baseline"))).toMatch(/\| example \| final \| Not run \|/);
    expect(report()).toMatch(/## Decision\n\n\*\*Not run\*\*/);
  });

  test("counts service errors, including those a retry made up for", () => {
    const text = report(
      row("baseline", undefined, lostRun),
      row("baseline", undefined, { failedRequests: ["HTTP 429"] }),
    );
    expect(text).toContain("Service error, not a result");
    expect(text).toContain(
      "baseline: 1 of 2 runs lost (50%), 0 of them because the API rejected the request. 4 failed requests, including retries.",
    );
    expect(text).toContain("HTTP 429, the run continued.");
    expect(text).toContain("Error: 529 overloaded.");
  });

  test("labels mocked results and refuses to mix them with measured ones", () => {
    const mocked = row("baseline", undefined, { kind: "mocked" });
    expect(buildReport("mocked", ["example"], [mocked])).toMatch(/^# MOCKED/);
    expect(() => report(row("final"), mocked)).toThrow("cannot share a report");
  });

  test("reports the holdout separately", () => {
    const [fixed, separate] = report(
      row("baseline", undefined, { caseId: "secret", isHoldout: true }),
    ).split("## Holdout, reported separately");
    expect(fixed).not.toContain("secret");
    expect(separate).toContain("secret");
  });

  test("shows an incomplete cost as a lower limit", () => {
    expect(
      report(row("baseline", undefined, { isUsageComplete: false })),
    ).toContain("at least $0.02");
  });
});

// Each test starts processes of its own, so they run next to each other.
describe.concurrent("the command line", { timeout: 40_000 }, () => {
  function runScript(...args: string[]): Promise<string> {
    const settings = {
      RESEARCH_PROVIDER: "anthropic",
      ANTHROPIC_API_KEY: "",
      DAILY_RESEARCH_BUDGET_USD: "0",
    };
    return runWith(settings, ...args);
  }

  function runWith(
    settings: Record<string, string>,
    ...args: string[]
  ): Promise<string> {
    const env = { ...process.env, SUPABASE_URL: "", SUPABASE_SECRET_KEY: "", ...settings };
    return new Promise((resolve) => {
      execFile(
        process.execPath,
        ["--import", "tsx", "eval/run.ts", ...args],
        { env },
        (error, _, stderr) => resolve(error ? stderr : "succeeded"),
      );
    });
  }

  test("refuses a paid run without a key and a budget", async () => {
    expect(await runScript("--paid")).toContain("Not run: paid research needs");
  });

  // An unknown case ends each of these before any request, whatever happens.
  const PAID = {
    RESEARCH_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "example-key",
    DAILY_RESEARCH_BUDGET_USD: "20",
    RESEARCH_RUN_LIMIT_USD: "10",
  };
  const paid = ["--paid", "--case", "none"];

  test("refuses a limit per run that only one workflow could meet", async () => {
    expect(await runWith({ ...PAID, RESEARCH_RUN_LIMIT_USD: "2" }, ...paid)).toContain(
      "for a fair comparison",
    );
  });

  test("refuses to spend beside the website's budget", async () => {
    expect(await runWith(PAID, ...paid)).toContain("cannot share the daily budget");
    const database = {
      SUPABASE_URL: "https://database.example",
      SUPABASE_SECRET_KEY: "example-secret",
    };
    expect(await runWith({ ...PAID, ...database }, ...paid, "--local-ledger")).toContain(
      "Leave out --local-ledger",
    );
    expect(await runWith(PAID, ...paid, "--local-ledger")).toContain("no such case");
  });

  test("never uses Claude for another provider", async () => {
    const gemini = { ...PAID, RESEARCH_PROVIDER: "gemini" };
    expect(await runWith(gemini, ...paid)).toContain("no Gemini workflow yet");
    expect(await runWith(gemini)).toContain("no Gemini workflow yet");
    expect(await runWith({ ...PAID, RESEARCH_PROVIDER: "" }, ...paid)).toContain(
      "needs RESEARCH_PROVIDER=anthropic",
    );
  });

  test("refuses a paid run of the final workflow in the same way", async () => {
    expect(await runScript("--workflow", "final", "--paid")).toContain(
      "Not run: paid research needs",
    );
  });
});
