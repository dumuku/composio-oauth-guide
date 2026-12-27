import { test, expect, vi } from "vitest";
import { readStarter } from "@/lib/research/starter";

const catalog = "| [Sample Notes](/toolkits/notes.md) | `SAMPLE_NOTES` | 2 | 1 | OAUTH2, API_KEY | Yes |";
const page = `# Sample Notes
- **Auth:** OAUTH2, API_KEY
- **Composio-managed OAuth available?** Yes
- **Slug:** \`SAMPLE_NOTES\`

## Tools
**Slug:** \`SAMPLE_NOTES_DELETE_NOTE\`
**Slug:** \`SAMPLE_NOTES_LIST_NOTES\`

## Triggers
**Slug:** \`SAMPLE_NOTES_GET_ALERTS\``;
const query = { kind: "domain", value: "sample-notes.example" } as const;
function docs(list = catalog, detail = page) {
  return vi.fn(async (url: RequestInfo | URL) => new Response(
    String(url).endsWith("toolkits.md") ? list : detail));
}

test("only fetches documentation URLs and suggests a read operation", async () => {
  const load = docs();
  expect(await readStarter(query, load)).toEqual({
    name: "Sample Notes", managed: true, action: "SAMPLE_NOTES_LIST_NOTES",
    url: "https://docs.composio.dev/toolkits/notes",
  });
  expect(load.mock.calls.map(([url]) => url)).toEqual([
    "https://docs.composio.dev/toolkits.md", "https://docs.composio.dev/toolkits/notes.md",
  ]);
});
test("supports custom OAuth without inventing an action", async () => {
  expect(await readStarter({kind:"name", value:"Sample Notes"},
    docs(catalog.replace("Yes","No"),page.replace("Yes","No").replace("LIST_", "WRITE_"))))
    .toMatchObject({managed:false, action:null});
});
test.each([
  [catalog + "\n" + catalog, page],
  [catalog.replace("OAUTH2", "API_KEY"), page],
  [catalog, page.replace("Yes","No")],
  [catalog, page.replace("SAMPLE_NOTES", "OTHER")],
  [catalog, ""],
  [catalog.replace("notes.md", "../user.md"), page],
])("rejects ambiguous, missing or inconsistent evidence %#", async (list, detail) => {
  expect(await readStarter(query, docs(list, detail))).toBeNull();
});
test("ignores subdomain guesses and survives a docs outage", async () => {
  const load = docs();
  expect(await readStarter({...query,value:"sample-notes.other.example"},load)).toBeNull();
  expect(load).not.toHaveBeenCalled();
  expect(await readStarter(query, async () => { throw Error("offline"); })).toBeNull();
});
