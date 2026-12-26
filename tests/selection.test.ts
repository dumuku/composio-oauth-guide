import { describe, expect, test } from "vitest";
import { finalizeGuide } from "@/lib/assessment";
import { guideLink, isApplicable, parseSelection } from "@/lib/selection";
import { exampleDraft } from "./fixtures/example-guide";

const guide = finalizeGuide(exampleDraft());

/** Reads a link the way the page receives it. */
function open(link: string) {
  const { searchParams } = new URL(link, "https://example.com");
  return parseSelection(Object.fromEntries(searchParams), guide);
}

test("a shared link restores the same selection", () => {
  const selection = {
    capabilities: ["read-notes", "export-team"],
    audience: "internal" as const,
  };
  const link = guideLink(guide, selection);
  expect(link).toBe(
    "/acme?capabilities=read-notes,export-team&audience=internal",
  );
  expect(open(link)).toEqual({ status: "ready", selection });
});

test("the order of selection does not change the link", () => {
  const link = (capabilities: string[]) =>
    guideLink(guide, { capabilities, audience: "personal" });
  expect(link(["export-team", "read-notes"])).toBe(
    link(["read-notes", "export-team"]),
  );
});

test("a link without selections asks for them without an error", () => {
  expect(open("/acme")).toEqual({
    status: "needs-input",
    capabilities: [],
    audience: null,
    problems: [],
  });
});

test("unknown values are flagged, not repeated, and the rest is kept", () => {
  const result = open(
    "/acme?capabilities=read-notes,<script>&audience=everyone",
  );
  expect(result).toEqual({
    status: "needs-input",
    capabilities: ["read-notes"],
    audience: null,
    problems: ["unknown-capability", "unknown-audience"],
  });
  expect(JSON.stringify(result)).not.toContain("script");
});

test("repeated parameters are handled", () => {
  expect(
    parseSelection(
      {
        capabilities: ["read-notes", "export-team,read-notes"],
        audience: "external",
      },
      guide,
    ),
  ).toMatchObject({
    status: "ready",
    selection: { capabilities: ["read-notes", "export-team"] },
  });
  expect(
    parseSelection(
      { capabilities: "read-notes", audience: ["internal", "external"] },
      guide,
    ),
  ).toMatchObject({ problems: ["unknown-audience"] });
});

describe("isApplicable", () => {
  const [createApp, submitReview] = guide.steps;

  test("an empty capability list applies to any selection", () => {
    const selection = {
      capabilities: ["read-notes"],
      audience: "personal" as const,
    };
    expect(isApplicable(createApp.appliesTo, "own-app", selection)).toBe(true);
    expect(isApplicable(createApp.appliesTo, "managed", selection)).toBe(false);
  });

  test("route, audience and capability must all match", () => {
    const check = (capabilities: string[], audience: "internal" | "external") =>
      isApplicable(submitReview.appliesTo, "own-app", {
        capabilities,
        audience,
      });
    expect(check(["export-team"], "external")).toBe(true);
    expect(check(["export-team"], "internal")).toBe(false);
    expect(check(["read-notes"], "external")).toBe(false);
  });
});
