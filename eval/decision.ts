import { RESEARCH_SETTINGS } from "@/lib/research/claude";
import { type Check, findSheetProblems, scoreSheet, type Sheet } from "./score";
import type { RunRecord, WorkflowName } from "./workflow";

// Applies the decision rule from METHODOLOGY.md.

export type ReportRow = {
  run: RunRecord;
  sheet: Sheet;
  checks: Check[];
  /** Identifies the unmodified original, which stays private. */
  fileHash: string;
};

type Verdict = "Better" | "Worse" | "No improvement shown";

export type Decision = {
  verdict: Verdict | "Insufficient evidence" | "Not run";
  reasons: string[];
};

/** The service or the setup failed, so the run says nothing about quality. */
export function isServiceError({ result }: RunRecord): boolean {
  return (
    result.outcome === "failed" &&
    [
      "service-error",
      "rejected",
      "over-budget",
      "over-run-limit",
      "spending-blocked",
    ].includes(result.reason)
  );
}

export function decide(caseIds: string[], rows: ReportRow[]): Decision {
  if (rows.length === 0) return { verdict: "Not run", reasons: [] };

  const obstacles: string[] = [];
  const pairs = caseIds.flatMap((caseId) => {
    const own = rows.filter(
      ({ run }) => run.caseId === caseId && !isServiceError(run),
    );
    const problem = findObstacle(own);
    if (problem) obstacles.push(`${caseId}: ${problem}`);
    const byWorkflow = (workflow: WorkflowName) =>
      own.filter(({ run }) => run.workflow === workflow);
    const finals = byWorkflow("final");
    return problem
      ? []
      : byWorkflow("baseline").map((baseline, index) => ({
          baseline,
          final: finals[index],
        }));
  });
  if (obstacles.length > 0) {
    return { verdict: "Insufficient evidence", reasons: obstacles };
  }

  const total = pairs.reduce((sum, { baseline }) => sum + baseline.checks.length, 0);
  const comparable = pairs.reduce(
    (sum, { baseline, final }) => sum + getSharedChecks(baseline, final).length,
    0,
  );
  const count = (side: "baseline" | "final", uncertain: Uncertain) =>
    addUp(
      pairs.map((pair) =>
        side === "baseline"
          ? tally(pair.baseline, pair.final, uncertain)
          : tally(pair.final, pair.baseline, uncertain),
      ),
    );
  const baseline = count("baseline", "left-out");
  const final = count("final", "left-out");
  const reasons = [
    `Compared on ${comparable} of ${total} checks, those that apply to both guides.`,
    `Critical failures: ${baseline.critical} baseline, ${final.critical} final.`,
    `Wrong answers: ${baseline.wrong} baseline, ${final.wrong} final.`,
    `Claims supported: ${baseline.supported}/${baseline.claims} baseline, ${final.supported}/${final.claims} final.`,
    `Uncertain results: ${baseline.uncertain} baseline, ${final.uncertain} final.`,
  ];
  if (baseline.claims === 0 || final.claims === 0) {
    return {
      verdict: "Insufficient evidence",
      reasons: [...reasons, "One workflow has no claim that could be checked."],
    };
  }

  // The verdict must hold however the uncertain results would have turned out.
  const lowest = judge(count("baseline", "good"), count("final", "bad"));
  const highest = judge(count("baseline", "bad"), count("final", "good"));
  return lowest === highest
    ? { verdict: lowest, reasons }
    : {
        verdict: "Insufficient evidence",
        reasons: [
          ...reasons,
          `The uncertain results could change the verdict from "${lowest}" to "${highest}".`,
        ],
      };
}

/** Explains why the runs of one case cannot be compared, if they cannot. */
function findObstacle(rows: ReportRow[]): string | null {
  const runs = rows.map(({ run }) => run);
  const count = (workflow: WorkflowName) =>
    runs.filter((run) => run.workflow === workflow).length;
  if (count("baseline") === 0 || count("final") === 0) {
    return "both workflows need a result";
  }
  if (count("baseline") !== count("final")) {
    return "the workflows have a different number of runs";
  }
  const isGraded = rows.every(
    ({ sheet, checks }) =>
      findSheetProblems(sheet, checks).length === 0 && scoreSheet(sheet),
  );
  if (!isGraded) return "not every run is graded";
  const differs = (read: (run: RunRecord) => string) =>
    new Set(runs.map(read)).size > 1;
  if (differs(({ conditions }) => conditions)) {
    return "the inputs, settings or output format differ";
  }
  // A run that never got an answer reports no model.
  const answered = new Set(runs.flatMap(({ models }) => models));
  if (answered.size > 1) return "different models answered";
  const isOverLimit = runs.some(
    ({ usage }) =>
      usage.searches > RESEARCH_SETTINGS.maxSearches ||
      usage.pageReads > RESEARCH_SETTINGS.maxPageReads,
  );
  return isOverLimit ? "a run exceeded the search or page limit" : null;
}

/**
 * How to treat unclear checks and unreachable claims: as if they had turned
 * out well, badly, or not at all.
 */
type Uncertain = "good" | "bad" | "left-out";

type Tally = {
  critical: number;
  wrong: number;
  supported: number;
  claims: number;
  uncertain: number;
};

/** Leaves out a check if it does not apply to one of the two guides. */
function getSharedChecks(row: ReportRow, other: ReportRow) {
  return row.sheet.checks.filter(
    ({ result }, index) =>
      result !== "not-applicable" &&
      other.sheet.checks[index].result !== "not-applicable",
  );
}

function tally(row: ReportRow, other: ReportRow, uncertain: Uncertain): Tally {
  const checks = getSharedChecks(row, other);
  const { claims } = row.sheet;
  const unclear = checks.filter(({ result }) => result === "unclear");
  const wrong = checks.filter(
    ({ result }) =>
      result === "wrong" || (uncertain === "bad" && result === "unclear"),
  );
  const missing = checks.filter(({ result }) => result === "missing");
  const unreachable = claims.filter(({ result }) => result === "unreachable");
  const supported = claims.filter(({ result }) => result === "supported");
  return {
    critical: [...missing, ...wrong].filter(({ critical }) => critical).length,
    wrong: wrong.length,
    supported: supported.length + (uncertain === "good" ? unreachable.length : 0),
    claims: claims.length - (uncertain === "left-out" ? unreachable.length : 0),
    uncertain: unclear.length + unreachable.length,
  };
}

function addUp(tallies: Tally[]): Tally {
  return tallies.reduce((total, item) => ({
    critical: total.critical + item.critical,
    wrong: total.wrong + item.wrong,
    supported: total.supported + item.supported,
    claims: total.claims + item.claims,
    uncertain: total.uncertain + item.uncertain,
  }));
}

function judge(baseline: Tally, final: Tally): Verdict {
  if (final.critical > baseline.critical) return "Worse";
  const isBetter =
    final.critical < baseline.critical &&
    final.wrong <= baseline.wrong &&
    final.supported / final.claims >= baseline.supported / baseline.claims;
  return isBetter ? "Better" : "No improvement shown";
}
