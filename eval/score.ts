import { z } from "zod";
import type { GuideDraft } from "@/lib/schema";
import type { RunRecord } from "./workflow";

// Turns a run and a graded sheet into the measures defined in METHODOLOGY.md.

const CLAIMS_PER_GUIDE = 10;

export const checkSchema = z.strictObject({
  id: z.string(),
  category: z.enum([
    "step",
    "scope",
    "route",
    "blocker",
    "next-step",
    "unsupported-claim",
  ]),
  critical: z.boolean(),
  expectation: z.string().min(1),
  onlyIf: z.string().min(1).nullable(),
  basis: z.array(z.url()).min(1),
});

export const checksFileSchema = z.strictObject({
  note: z.string(),
  sourcesRead: z.iso.date(),
  cases: z.record(z.string(), z.array(checkSchema)),
});

export type Check = z.infer<typeof checkSchema>;

/** What the grader fills in. Null means "not graded yet". */
export const sheetSchema = z.strictObject({
  runId: z.string(),
  gradedBy: z.string(),
  checks: z.array(
    checkSchema.extend({
      result: z
        .enum(["met", "missing", "wrong", "unclear", "not-applicable"])
        .nullable(),
      quote: z.string(),
    }),
  ),
  claims: z.array(
    z.strictObject({
      where: z.string(),
      claim: z.string(),
      sources: z.array(z.string()),
      result: z
        .enum(["supported", "contradicted", "not-found", "unreachable"])
        .nullable(),
    }),
  ),
  nextStep: z.strictObject({
    score: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullable(),
    reason: z.string(),
  }),
  guide: z.unknown(),
});

export type Sheet = z.infer<typeof sheetSchema>;

type Rate = { count: number; of: number };

export type Score = {
  /** Checks met, of those that could be assessed. */
  checks: Rate;
  byCategory: { category: Check["category"]; rate: Rate }[];
  criticalFailures: string[];
  wrong: string[];
  unclear: string[];
  notApplicable: string[];
  /** Claims supported, of those that could be assessed. */
  claims: Rate;
  unreachable: number;
  unsupportedClaims: number;
  nextStep: number;
};

type Claim = { where: string; claim: string; sources: string[] };

export function getGuide(run: RunRecord): GuideDraft | null {
  return run.result.outcome === "guide" ? run.result.draft : null;
}

/** Creates the sheet to grade. It does not reveal the workflow. */
export function createSheet(run: RunRecord, checks: Check[]): Sheet {
  const guide = getGuide(run);
  return {
    runId: run.id,
    gradedBy: guide ? "" : "script",
    checks: checks.map((check) => ({
      ...check,
      result: guide ? null : check.onlyIf ? "not-applicable" : "missing",
      quote: "",
    })),
    claims: guide
      ? sampleClaims(guide).map((claim) => ({ ...claim, result: null }))
      : [],
    nextStep: {
      score: guide ? null : 0,
      reason: guide ? "" : "The run produced no guide.",
    },
    guide,
  };
}

/** Finds mistakes in a sheet. A sheet with problems is not scored. */
export function findSheetProblems(sheet: Sheet, checks: Check[]): string[] {
  const problems: string[] = [];
  const ids = (items: { id: string }[]) => items.map(({ id }) => id).join();
  if (ids(sheet.checks) !== ids(checks)) {
    problems.push("The sheet does not contain exactly the checks of this case");
  }
  const guideText = normalize(collectText(sheet.guide).join("\n"));
  for (const { id, category, onlyIf, result, quote } of sheet.checks) {
    if (result === "not-applicable" && !onlyIf) {
      problems.push(`${id}: only a check with a condition can be not applicable`);
    }
    const needsQuote =
      result === "wrong" ||
      (result === "met" && category !== "unsupported-claim");
    if (needsQuote && !quote.trim()) {
      problems.push(`${id}: "${result}" needs a quote from the guide`);
    }
    if (quote.trim() && !guideText.includes(normalize(quote))) {
      problems.push(`${id}: the quote is not in the guide`);
    }
  }
  return problems;
}

/** Returns null until every item on the sheet is graded. */
export function scoreSheet({ checks, claims, nextStep }: Sheet): Score | null {
  const isGraded =
    checks.every(({ result }) => result !== null) &&
    claims.every(({ result }) => result !== null);
  if (!isGraded || nextStep.score === null) return null;

  const rate = (items: Sheet["checks"]): Rate => ({
    count: items.filter(({ result }) => result === "met").length,
    of: items.filter(({ result }) => isDecided(result)).length,
  });
  const claimsWith = (...results: Sheet["claims"][number]["result"][]) =>
    claims.filter(({ result }) => results.includes(result)).length;
  const checksWith = (result: Sheet["checks"][number]["result"]) =>
    checks.filter((check) => check.result === result);
  const idsWith = (result: Sheet["checks"][number]["result"]) =>
    checksWith(result).map(({ id }) => id);
  const wrong = checksWith("wrong");
  const unsupported = claimsWith("contradicted", "not-found");

  return {
    checks: rate(checks),
    byCategory: checkSchema.shape.category.options.map((category) => ({
      category,
      rate: rate(checks.filter((check) => check.category === category)),
    })),
    criticalFailures: [...checksWith("missing"), ...wrong]
      .filter(({ critical }) => critical)
      .map(({ id }) => id),
    wrong: idsWith("wrong"),
    unclear: idsWith("unclear"),
    notApplicable: idsWith("not-applicable"),
    claims: {
      count: claimsWith("supported"),
      of: claimsWith("supported") + unsupported,
    },
    unreachable: claimsWith("unreachable"),
    unsupportedClaims:
      unsupported +
      wrong.filter(({ category }) => category === "unsupported-claim").length,
    nextStep: nextStep.score,
  };
}

function isDecided(result: Sheet["checks"][number]["result"]): boolean {
  return result === "met" || result === "missing" || result === "wrong";
}

/** Counts documented claims whose sources were all returned in that run. */
export function measureTraceability(run: RunRecord): Rate {
  const guide = getGuide(run);
  if (!guide) return { count: 0, of: 0 };
  const seen = new Set(run.pages.map(({ url }) => normalizeUrl(url)));
  const claims = listDocumentedClaims(guide);
  return {
    count: claims.filter(
      ({ sources }) =>
        sources.length > 0 &&
        sources.every((url) => seen.has(normalizeUrl(url))),
    ).length,
    of: claims.length,
  };
}

/** Names the parts of a useful guide that are missing. */
export function findMissingParts(guide: GuideDraft): string[] {
  const hasPhase = (phase: GuideDraft["steps"][number]["phase"]) =>
    guide.steps.some((step) => step.phase === phase);
  const known = guide.capabilities.filter(
    ({ action }) => action.kind !== "unknown",
  );
  const ownApp = guide.scenarios.filter(({ route }) => route === "own-app");
  const parts: [string, boolean][] = [
    ["OAuth and app details", guide.app.developerLinks.length > 0],
    ["two capabilities", known.length >= 2],
    ["prerequisites", guide.prerequisites.length > 0],
    ["setup steps", hasPhase("setup")],
    ["approval steps", hasPhase("approval")],
    ["validation steps", hasPhase("validation")],
    ["blockers", guide.blockers.length > 0],
    [
      "difficulty",
      ownApp.length === 3 &&
        ownApp.every(
          ({ facts }) =>
            facts.technical !== "unknown" && facts.approval !== "unknown",
        ),
    ],
  ];
  return parts.filter(([, isPresent]) => !isPresent).map(([name]) => name);
}

export const PARTS_PER_GUIDE = 8;

/**
 * Picks different documented claims, evenly spaced from the first to the last.
 * The same guide always gives the same sample.
 */
export function sampleClaims(guide: GuideDraft): Claim[] {
  // The same sentence is often repeated for several routes and audiences.
  const claims = [
    ...new Map(
      listDocumentedClaims(guide).map((item) => [item.claim, item]),
    ).values(),
  ];
  if (claims.length <= CLAIMS_PER_GUIDE) return claims;
  const gap = (claims.length - 1) / (CLAIMS_PER_GUIDE - 1);
  return Array.from(
    { length: CLAIMS_PER_GUIDE },
    (_, index) => claims[Math.round(index * gap)],
  );
}

const NOT_PART_OF_CLAIM = ["evidence", "refs", "label", "id", "appliesTo"];

function listDocumentedClaims(guide: GuideDraft): Claim[] {
  const urls = new Map(guide.sources.map(({ id, url }) => [id, url]));
  const claims: Claim[] = [];
  const visit = (value: unknown, path: string[]) => {
    if (value === null || typeof value !== "object") return;
    const node = value as Record<string, unknown>;
    // Evidence sits beside a claim. An estimate carries its own.
    const evidence = ("basis" in node ? node : node.evidence) as
      | { label?: string; refs?: string[] }
      | undefined;
    if (evidence?.label === "documented") {
      const content = Object.entries(node)
        .filter(([key]) => !NOT_PART_OF_CLAIM.includes(key))
        .map(([, child]) => child);
      claims.push({
        where: path.join("."),
        claim: collectText(content).join(" | "),
        sources: (evidence.refs ?? []).map((ref) => urls.get(ref) ?? ref),
      });
    }
    for (const [key, child] of Object.entries(node)) visit(child, [...path, key]);
  };
  visit(guide, []);
  return claims;
}

function collectText(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value !== "object") return [String(value)];
  return Object.values(value).flatMap(collectText);
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeUrl(url: string): string {
  return url.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
}
