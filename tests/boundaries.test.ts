import { existsSync, globSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import HomePage from "@/app/page";
import { SiteHeader } from "@/components/site-header";
import { curatedGuides, getGuide, libraryApps } from "@/lib/guides";
import { draftShape } from "@/lib/schema";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

/**
 * The two places where live research touches the interface: the server route
 * that starts it, and the search panel that calls this route. No guide, no
 * page and no other component may be on this list.
 */
const LIVE_RESEARCH = [
  "app/api/research/route.ts",
  "components/home/live-research.tsx",
];

/** What visitors get: pages, components and the modules they use. */
const interfaceFiles = [
  ...globSync("app/**/*.{ts,tsx}"),
  ...globSync("components/**/*.{ts,tsx}"),
].map((path) => ({
  path: path.replaceAll("\\", "/"),
  source: readFileSync(path, "utf8"),
}));

describe("the interface", () => {
  test("is not empty, so the checks below mean something", () => {
    expect(interfaceFiles.length).toBeGreaterThan(15);
  });

  test.each([
    ["sends no requests", /\bfetch\(|XMLHttpRequest|sendBeacon|"use server"/],
    ["uses no model, search service or database", /anthropic|supabase/i],
    // Next.js itself fixes NODE_ENV when it builds.
    ["reads no environment variables", /process\.env(?!\.NODE_ENV)/],
    [
      "imports nothing that does research",
      /from "[^"]*(?:lib\/research|lib\/live|lib\/store\/)/,
    ],
  ])("%s, outside live research", (_, pattern) => {
    const offenders = interfaceFiles
      .filter(({ path }) => !LIVE_RESEARCH.includes(path))
      .filter(({ source }) => pattern.test(source))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  test("imports no evaluation, private notes or test data anywhere", () => {
    const pattern = /from "[^"]*(?:eval\/|research-private|tests\/|fixtures)/;
    const offenders = interfaceFiles
      .filter(({ source }) => pattern.test(source))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  test("the search panel only calls our own research route", () => {
    const panel = interfaceFiles.find(({ path }) => path === LIVE_RESEARCH[1]);
    const calls = panel?.source.match(/\bfetch\([^,)]*/g) ?? [];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toContain("ADDRESS");
    expect(panel?.source).toContain('const ADDRESS = "/api/research";');
    expect(panel?.source).not.toMatch(/from "[^"]*lib\/(?:research\/|live|store)/);
  });

  test("links to the project from the main navigation", () => {
    const nav = renderToStaticMarkup(SiteHeader()).match(
      /<nav aria-label="Main"[\s\S]*?<\/nav>/,
    )?.[0];
    expect(nav).toContain('href="https://github.com/dumuku/composio-oauth-guide"');
    expect(nav).toMatch(/Library[\s\S]*Docs[\s\S]*GitHub/);
  });

  test("names no app in guide logic, so every guide uses the same pages", () => {
    const names = curatedGuides.map((guide) => guide.app.name).join("|");
    const offenders = interfaceFiles
      // Only the project link label overlaps a curated app name.
      .map(({ path, source }) => ({
        path,
        source: path === "components/site-header.tsx"
          ? source.replace(/^\s*GitHub\s*$/m, "")
          : source,
      }))
      .filter(({ source }) => new RegExp(`\\b(?:${names})\\b`).test(source))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });
});

test("the homepage shows no difficulty, time or unverified highlight", () => {
  const html = renderToStaticMarkup(HomePage());
  const text = html.replace(/<[^>]+>/g, " ");
  expect(text).not.toMatch(
    /\b(?:easy|moderate|high|difficulty|minutes|hours|days)\b/i,
  );
  const [hero] = text.split("Integration library");
  for (const { app, metadata } of curatedGuides) {
    if (metadata.verification === "verified") continue;
    // The search may use an app as an example. The panel may not feature it.
    expect(hero.replace(/placeholder="[^"]*"/, "")).not.toContain(app.name);
  }
});

describe("the library", () => {
  test("lists exactly the curated guides", () => {
    expect(libraryApps.map((app) => app.id)).toEqual(
      curatedGuides.map((guide) => guide.app.id),
    );
    expect(curatedGuides.every(({ metadata }) => metadata.origin === "curated"))
      .toBe(true);
  });

  test("has no guide for an unknown address", () => {
    expect(getGuide("acme")).toBeNull();
    expect(getGuide("notion")).toBeNull();
  });

  test.each(curatedGuides.map((guide) => [guide.app.name, guide] as const))(
    "%s can be shown as a card and in the questions",
    (_, { app, capabilities }) => {
      expect(app.category).toBeTruthy();
      expect(app.description).toBeTruthy();
      expect(existsSync(`public${app.logo}`)).toBe(true);
      for (const capability of capabilities) {
        expect(capability.description).toBeTruthy();
      }
    },
  );
});

test("the frozen output format has none of the fields for browsing", () => {
  const { app, capabilities, steps } = draftShape.shape;
  expect(Object.keys(app.shape)).not.toContain("logo");
  expect(Object.keys(app.shape)).not.toContain("description");
  expect(Object.keys(app.shape)).not.toContain("category");
  expect(Object.keys(capabilities.element.shape)).not.toContain("description");
  expect(Object.keys(steps.element.shape)).not.toContain("onlyIf");
});
