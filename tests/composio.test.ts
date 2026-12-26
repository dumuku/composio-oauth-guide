import { expect, test } from "vitest";
import { readComposioFacts } from "@/lib/research/composio";

// Shortened copies of the format of Composio's public pages, with made-up apps.

const CATALOG = `# Toolkits

| Toolkit | Slug | Tools | Triggers | Auth | Managed App |
|---------|------|-------|----------|------|-------------|
| [Sample Notes](/toolkits/sample_notes.md) | \`SAMPLE_NOTES\` | 2 | 1 | OAUTH2, API_KEY | Yes |
| [Sample Notes MCP](/toolkits/sample_notes_mcp.md) | \`SAMPLE_NOTES_MCP\` | 9 | 0 | DCR_OAUTH | No |
| [Sample Vault](/toolkits/sample_vault.md) | \`SAMPLE_VAULT\` | 4 | 0 | API_KEY | — |
`;
const PAGE = `# Sample Notes

- **Auth:** OAUTH2, API_KEY
- **Composio-managed OAuth available?** Yes

## Frequently Asked Questions

### Scopes

The default auth config requests \`notes:read\`.

## Tools

### List notes

**Slug:** \`SAMPLE_NOTES_LIST\`

### Create a note

**Slug:** \`SAMPLE_NOTES_CREATE\`

## Triggers

### New note

**Slug:** \`SAMPLE_NOTES_NEW\`
`;

const load =
  (pages: Record<string, string>): typeof fetch =>
  async (input) => {
    const path = new URL(String(input)).pathname;
    return path in pages
      ? new Response(pages[path])
      : new Response("", { status: 404 });
  };
const docs = load({
  "/toolkits.md": CATALOG,
  "/toolkits/sample_notes.md": PAGE,
});

test("reads the toolkit, the managed app, the actions and the notes", async () => {
  const facts = await readComposioFacts(["sample-notes"], docs);
  expect(facts).toMatchObject({
    toolkit: "available",
    managedOAuth: "available",
    slug: "SAMPLE_NOTES",
    authTypes: ["OAUTH2", "API_KEY"],
    // Triggers are not actions.
    tools: ["SAMPLE_NOTES_LIST", "SAMPLE_NOTES_CREATE"],
  });
  expect(facts.text).toContain("requests `notes:read`");
  expect(facts.text).not.toContain("SAMPLE_NOTES_NEW");
});

test("a toolkit without OAuth has no managed app", async () => {
  const facts = await readComposioFacts(["Sample Vault"], docs);
  expect(facts).toMatchObject({ toolkit: "available", managedOAuth: "unavailable" });
});

test("only a complete catalog without the app means missing", async () => {
  const facts = await readComposioFacts(["Other App"], docs);
  expect(facts).toMatchObject({ toolkit: "missing", managedOAuth: "unavailable" });
});

test("a similar name is uncertain, and never the same app", async () => {
  const facts = await readComposioFacts(["Sample"], docs);
  expect(facts).toMatchObject({ toolkit: "uncertain", slug: null });
  expect(facts.text).toContain("SAMPLE_NOTES_MCP");
});

test.each<[string, typeof fetch]>([
  ["a missing page", load({})],
  ["a new page format", load({ "/toolkits.md": "# Toolkits\n\nNew design" })],
  ["no connection", async () => Promise.reject(new Error("offline"))],
])("%s is uncertain, never missing", async (_, broken) => {
  const facts = await readComposioFacts(["Sample Notes"], broken);
  expect(facts).toMatchObject({
    toolkit: "uncertain",
    managedOAuth: "uncertain",
  });
});

test("an unreadable toolkit page falls back to the catalog", async () => {
  const facts = await readComposioFacts(
    ["Sample Notes"],
    load({ "/toolkits.md": CATALOG }),
  );
  expect(facts).toMatchObject({ managedOAuth: "available", tools: [] });
  expect(facts.text).toContain("could not be read");
});
