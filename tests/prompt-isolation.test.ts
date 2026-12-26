import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { MOCK_INPUT } from "@/eval/mock";
import { checksFileSchema } from "@/eval/score";
import { buildBaselineRequest, readText } from "@/eval/workflow";

// Research prompts must not contain benchmark answers, the owner's findings or
// curated guides. New prompt files in lib/research are covered automatically.

const WORDS_IN_A_ROW = 6;

const { cases } = checksFileSchema.parse(
  JSON.parse(readText("eval/checks.json")),
);
const checks = Object.values(cases).flat();
const expectations = checks.flatMap(({ expectation, onlyIf }) => [
  expectation,
  onlyIf ?? "",
]);
const priorAttempts = readText("tests/fixtures/prior-attempts.md")
  .split("\n")
  .filter((line) => /^\| (GitHub|Slack|Gmail|Shopify) \|/.test(line));
const curatedGuides = listFiles("guides").map(readText);
const secrets = [...expectations, ...priorAttempts, ...curatedGuides];

const appNames = ["github", "slack", "gmail", "google", "shopify"];
/** Scopes, methods, headers, limits and pages that appear in the answer key. */
const answerTerms = unique([
  ...expectations.flatMap(
    (text) =>
      text.match(
        /\b[a-z]+(?:[._:][a-z_]+)+\b|\b[a-z]+[A-Z]\w+|\bX-[\w-]+|\b(?:\d+|seven) (?:listed )?(?:test )?(?:days|months|users)\b/g,
      ) ?? [],
  ),
  ...checks.flatMap(({ basis }) => basis),
]);

/** The owner's finding that the application, not a prompt, must handle. */
const withheldFinding =
  /http (?:status|success|\d{3})|status code|zero[- ](?:count|result)|count of zero|connection badge/i;

function findLeaks(prompt: string): string[] {
  const text = prompt.toLowerCase();
  const names = appNames.filter((name) =>
    new RegExp(`\\b${name}\\b`).test(text),
  );
  const terms = answerTerms.filter((term) => text.includes(term.toLowerCase()));
  const phrases = new Set(getPhrases(prompt));
  const copied = secrets
    .flatMap(getPhrases)
    .filter((phrase) => phrases.has(phrase));
  const withheld = prompt.match(withheldFinding) ?? [];
  return unique([...names, ...terms, ...copied, ...withheld]);
}

function getPhrases(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9_:.]+/g) ?? [];
  return words
    .slice(0, Math.max(0, words.length - WORDS_IN_A_ROW + 1))
    .map((_, index) => words.slice(index, index + WORDS_IN_A_ROW).join(" "));
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function listFiles(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.\w+$/.test(name))
    .map((name) => join(folder, name));
}

const promptFiles = ["eval/baseline-prompt.md", ...listFiles("lib/research")];

test.each(promptFiles)("%s contains no answers or findings", (path) => {
  expect(findLeaks(readText(path))).toEqual([]);
});

test("the complete baseline request contains no answers or findings", () => {
  const request = JSON.stringify(buildBaselineRequest(MOCK_INPUT));
  expect(findLeaks(request)).toEqual([]);
});

test("the code that runs research never reads answers, guides or findings", () => {
  const files = ["eval/run.ts", "eval/workflow.ts", ...listFiles("lib/research")];
  const forbidden = /prior-attempts|checks\.json|holdout-checks|guides\/|research-private|CLAUDE\.md/;
  // workflow.ts only names the test that enforces this rule.
  expect(files.filter((path) => forbidden.test(readText(path)))).toEqual([]);
});

describe("the leak detector", () => {
  test("knows the terms of all four cases", () => {
    expect(priorAttempts).toHaveLength(4);
    expect(answerTerms).toEqual(
      expect.arrayContaining([
        "X-OAuth-Scopes",
        "channels:read",
        "gmail.readonly",
        "read_orders",
        "currentAppInstallation",
        "seven days",
        "12 months",
      ]),
    );
  });

  test.each([
    ["an app name", "Research the app. Slack is a good example."],
    ["a scope", "Check whether the app needs team:read."],
    ["a source", checks[0].basis[0]],
    ["a copied answer", `Remember: ${expectations[0]}`],
    ["a prior finding", priorAttempts[0].split("|")[2]],
    ["the withheld status finding", "Do not trust the HTTP status alone."],
    ["the withheld count finding", "A zero count can mean denied access."],
  ])("finds %s", (_, prompt) => {
    expect(findLeaks(prompt)).not.toEqual([]);
  });

  test("accepts a neutral prompt", () => {
    expect(findLeaks("Find out where a developer registers an app.")).toEqual([]);
  });
});
