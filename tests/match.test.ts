import { describe, expect, test } from "vitest";
import { type AppEntry, findApp, readQuery } from "@/lib/match";

const library: AppEntry[] = [
  {
    id: "acme",
    name: "Acme Notes",
    aliases: ["Acme"],
    domains: ["acme.com", "notes.acme.io"],
  },
  { id: "acme-bank", name: "Acme Bank", aliases: [], domains: ["acmebank.com"] },
  { id: "week", name: "week.com", aliases: [], domains: ["week.com"] },
];

describe("readQuery", () => {
  test.each([
    "https://www.acme.com/login?token=secret#section",
    "acme.com?token=secret",
    "ACME.com/a path/with spaces?token=secret",
    "https://user:secret@acme.com:8443/",
    "user@acme.com",
    "acme.com?next=https://other.com",
  ])("%s is reduced to its domain", (input) => {
    expect(readQuery(input)).toEqual({ kind: "domain", value: "acme.com" });
  });

  test.each([
    ["  Acme   Notes ", "acme notes"],
    ["acme-notes", "acme notes"],
    ["Acme, Inc.", "acme, inc."],
    ["C#", "c#"],
  ])("%j is a name", (input, value) => {
    expect(readQuery(input)).toEqual({ kind: "name", value });
  });

  test.each([
    "",
    "   ",
    "a".repeat(201),
    "ftp://acme.com/file",
    "http://localhost:3000",
    "http://127.0.0.1/admin",
    "127.0.0.1",
    "https://",
  ])("%j is rejected", (input) => {
    expect(readQuery(input)).toBeNull();
  });
});

describe("findApp", () => {
  test.each(["Acme Notes", "acme", "ACME-NOTES", "https://acme.com/pricing"])(
    "%s matches",
    (input) => {
      expect(findApp(input, library)).toEqual({ status: "match", id: "acme" });
    },
  );

  test("similar names are not merged", () => {
    expect(findApp("Acme Bank", library)).toEqual({
      status: "match",
      id: "acme-bank",
    });
    expect(findApp("Acme Calendar", library).status).toBe("miss");
    expect(findApp("Acm", library).status).toBe("miss");
  });

  test("a product named like a website matches", () => {
    expect(findApp("Week.com", library)).toEqual({
      status: "match",
      id: "week",
    });
  });

  test.each(["developers.acme.com", "acme.io"])(
    "%s is a related domain, so the developer chooses",
    (input) => {
      expect(findApp(input, library)).toMatchObject({
        status: "choose",
        ids: ["acme"],
      });
    },
  );

  test("a lookalike domain is not related", () => {
    expect(findApp("notacme.com", library).status).toBe("miss");
    expect(findApp("acme.com.evil.net", library).status).toBe("miss");
  });

  test("an alias shared by two apps asks the developer to choose", () => {
    const shared = library.map((app) => ({ ...app, aliases: ["Acme"] }));
    expect(findApp("acme", shared)).toMatchObject({
      status: "choose",
      ids: ["acme", "acme-bank", "week"],
    });
  });
});
