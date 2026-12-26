import { describe, expect, test } from "vitest";
import { assess, finalizeGuide } from "@/lib/assessment";
import { curatedGuides } from "@/lib/guides";
import type { Audience, Estimate, Route } from "@/lib/schema";
import {
  describeCompletion,
  describeDifficulty,
  formatWait,
  formatWork,
} from "@/lib/wording";
import { nameScope } from "@/lib/wording";
import { exampleDraft } from "./fixtures/example-guide";

const estimate = (
  min: number,
  max: number | null,
  label: Estimate["label"],
): Estimate => ({ min, max, label, basis: "Example", refs: [] });

describe("formatWait", () => {
  test.each([
    [estimate(0, 0, "documented"), "None"],
    [estimate(0, null, "unknown"), "Not known in advance"],
    // A provider that publishes typical times does not promise a limit.
    [estimate(0, null, "documented"), "No guaranteed maximum"],
    [estimate(5, null, "documented"), "At least 5 business days"],
    [estimate(0, 10, "documented"), "Up to 10 business days"],
    [estimate(2, 5, "observed"), "2–5 business days"],
  ])("%o", (wait, words) => {
    expect(formatWait(wait)).toBe(words);
  });
});

test.each([
  [estimate(10, 30, "estimated"), "10–30 minutes"],
  [estimate(240, null, "estimated"), "At least 4 hours"],
  [estimate(90, null, "estimated"), "At least 90 minutes"],
  [estimate(0, null, "unknown"), "Not known in advance"],
])("formatWork %o", (work, words) => {
  expect(formatWork(work)).toBe(words);
});

test("a route without any wait needs no condition", () => {
  const guide = finalizeGuide(exampleDraft());
  const assessment = assess(guide, "managed", {
    capabilities: ["read-notes"],
    audience: "personal",
  })!;
  expect(describeDifficulty(guide, assessment)).toBe("Easy.");
  expect(describeCompletion(guide, assessment)).toMatch(/^\d+–\d+ minutes$/);
});

describe("a route in words", () => {
  const guide = curatedGuides.find((item) => item.app.id === "slack")!;
  const describeRoute = (route: Route, audience: Audience) => {
    const assessment = assess(guide, route, {
      capabilities: ["read-channels"],
      audience,
    })!;
    return [
      describeDifficulty(guide, assessment),
      describeCompletion(guide, assessment),
    ];
  };

  test.each<[Route, Audience, string, string]>([
    [
      "managed",
      "personal",
      "Easy.",
      "5–15 minutes",
    ],
    [
      "managed",
      "internal",
      "Easy if no approval is needed. Otherwise, the completion time depends on your workspace owner.",
      "5–15 minutes of work, plus any wait for your workspace owner",
    ],
    [
      "managed",
      "external",
      "Easy if no approval is needed. Otherwise, the completion time depends on each customer's workspace owner.",
      "5–15 minutes of work, plus any wait for each customer's workspace owner",
    ],
    [
      "own-app",
      "external",
      "Moderate to high. The completion time depends on Slack's review and each customer's workspace owner.",
      "At least 4 hours of work, plus Slack's review and any wait for each customer's workspace owner",
    ],
  ])("%s for %s", (route, audience, difficulty, completion) => {
    expect(describeRoute(route, audience)).toEqual([difficulty, completion]);
  });
});

describe("nameScope", () => {
  const guideWith = (...ids: string[]) => {
    const draft = exampleDraft();
    draft.capabilities[0].scopes = ids.map((id) => ({ id, identity: "user" }));
    return draft;
  };

  test("shortens a web address to what tells it apart", () => {
    const id = "https://www.example.com/auth/mail.readonly";
    expect(nameScope(guideWith(id), id)).toBe("mail.readonly");
  });

  test("leaves every other scope as it is", () => {
    for (const id of ["channels:read", "read_products", "https://mail.example.com/", "https://"]) {
      expect(nameScope(guideWith(id), id)).toBe(id);
    }
  });

  test("two different scopes never share a name", () => {
    const ids = [
      "https://a.example.com/auth/files/read",
      "https://a.example.com/auth/mail/read",
      "https://b.example.com/auth/mail/read",
      "read",
    ];
    const names = ids.map((id) => nameScope(guideWith(...ids), id));
    expect(names).toEqual([
      "files/read",
      "a.example.com/auth/mail/read",
      "b.example.com/auth/mail/read",
      "read",
    ]);
  });
});
