import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Activity } from "@/components/home/research-progress";
import type { Entry } from "@/components/home/research-stream";

function recovery(url: string, via: "read" | "search" = "read", domain?: string) {
  const entries: Entry[] = [{
    at: 0, event: { type: "page", page: { title: "Setup", via, url } },
  }];
  return renderToStaticMarkup(<Activity domain={domain} entries={entries} />)
    .split("<details")[0];
}
const page = "https://developers.acme.example/docs/oauth";
test("an opened provider reference gives a way forward without retrying", () => {
  expect(recovery(page, "read", "acme.example")).toContain(page);
  const rootGuide = "https://developers.acme.example/oauth-guide";
  expect(recovery(rootGuide, "read", "acme.example")).toContain(rootGuide);
  expect(recovery(page, "search", "acme.example")).toBe("");
  expect(recovery(page)).toBe("");
});
test.each([
  "http://developers.acme.example/docs/oauth",
  "https://badacme.example/docs/oauth",
  "https://acme.example.other.example/docs/oauth",
  "https://community.acme.example/docs/oauth",
  "https://acme.example/docs/oauth?code=private",
  "https://acme.example/api/oauth/authorize",
  "https://acme.example/api/oauth/token",
])("never highlights %s as a recovery link", (url) => {
  expect(recovery(url, "read", "acme.example")).toBe("");
});
