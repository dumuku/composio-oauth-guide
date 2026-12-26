import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { MOCK_INPUT } from "@/eval/mock";
import { checksFileSchema } from "@/eval/score";
import {
  buildBaselineRequest,
  readText as read,
  sha256,
} from "@/eval/workflow";

const OFFICIAL_SITES = [
  "docs.github.com",
  "docs.slack.dev",
  "slack.com",
  "developers.google.com",
  "support.google.com",
  "shopify.dev",
  "docs.composio.dev",
];

const { cases } = checksFileSchema.parse(JSON.parse(read("eval/checks.json")));
const allChecks = Object.values(cases).flat();

test("the agent is given only an app name or website", () => {
  expect(JSON.parse(read("eval/inputs.json"))).toEqual([
    { id: "github", app: "GitHub" },
    { id: "slack", app: "Slack" },
    { id: "gmail", app: "Gmail" },
    { id: "shopify", app: "shopify.com" },
  ]);
});

test("each case has about ten checks, some of them critical", () => {
  expect(Object.keys(cases)).toEqual(["github", "slack", "gmail", "shopify"]);
  for (const checks of Object.values(cases)) {
    expect(checks.length).toBeGreaterThanOrEqual(10);
    expect(checks.length).toBeLessThanOrEqual(12);
    expect(checks.some((check) => check.critical)).toBe(true);
  }
});

test("check IDs are unique", () => {
  const ids = allChecks.map((check) => check.id);
  expect(new Set(ids).size).toBe(ids.length);
});

test("every check rests on official documentation", () => {
  const sites = allChecks
    .flatMap((check) => check.basis)
    .map((url) => new URL(url).hostname);
  expect(sites.filter((site) => !OFFICIAL_SITES.includes(site))).toEqual([]);
});

test("nothing has changed since it was frozen", () => {
  const { baselineRequest, ...files } = JSON.parse(read("eval/frozen.json"));
  expect(Object.keys(files)).toEqual([
    "eval/inputs.json",
    "eval/checks.json",
    "eval/baseline-prompt.md",
    "eval/METHODOLOGY.md",
  ]);
  for (const [path, hash] of Object.entries(files)) {
    expect(sha256(read(path)), `${path} was changed after it was frozen`).toBe(
      hash,
    );
  }
  // Also covers the model, tools, limits, output format and format rules.
  expect(
    sha256(JSON.stringify(buildBaselineRequest(MOCK_INPUT))),
    "The baseline request was changed after it was frozen",
  ).toBe(baselineRequest);
});

test("the benchmark has 43 checks, 23 of them critical", () => {
  expect(allChecks).toHaveLength(43);
  expect(allChecks.filter((check) => check.critical)).toHaveLength(23);
});

test("product code never refers to the evaluation files", () => {
  const files = ["lib", "app", "components"]
    .filter((folder) => existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: "utf8" }).map((name) =>
        join(folder, name),
      ),
    )
    .filter((path) => /\.(ts|tsx|json|md)$/.test(path));
  expect(files.length).toBeGreaterThan(0);
  expect(files.filter((path) => /\beval\//.test(read(path)))).toEqual([]);
});
