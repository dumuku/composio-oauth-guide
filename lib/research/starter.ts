import type { AppQuery } from "../match";
import { readCatalog } from "./composio";

const root = "https://docs.composio.dev/toolkits";
const normalize = (s: string) => s.toLowerCase().replace(/[ _-]/g, "");

export type Starter = {
  name: string;
  url: string;
  managed: boolean;
  action: string | null;
};

// Only Composio's catalog determines the URL. Never fetch a visitor's URL.
export async function readStarter(query: AppQuery, load: typeof fetch): Promise<Starter | null> {
  const name = query.kind === "domain"
    ? /^(?:www\.)?([a-z0-9-]+)\.[a-z]+$/i.exec(query.value)?.[1]
    : query.value;
  if (!name || !normalize(name)) return null;
  const signal = AbortSignal.timeout(5500);
  try {
    const catalog = await load(root + ".md", { signal });
    if (!catalog.ok) return null;
    const matches = readCatalog(await catalog.text()).filter(item =>
      [item.name, item.slug].some(alias => normalize(alias) === normalize(name)));
    if (matches.length !== 1) return null;
    const entry = matches[0];
    if (!entry.authTypes.includes("OAUTH2") || !["Yes", "No"].includes(entry.managed)) return null;
    const url = root + "/" + entry.page;
    const response = await load(url + ".md", { signal });
    if (!response.ok) return null;
    const page = (await response.text()).replaceAll("\r", "");
    const header = page.split("\n## ", 1)[0];
    if (!header.includes("- **Slug:** `" + entry.slug + "`") ||
        !/^- \*\*Auth:\*\* .*\bOAUTH2\b/m.test(header) ||
        /^- \*\*Composio-managed OAuth available\?\*\* (Yes|No)$/m.exec(header)?.[1] !== entry.managed)
      return null;
    const tools = page.split("\n## Tools\n")[1]?.split("\n## ", 1)[0] ?? "";
    const action = [...tools.matchAll(/^\*\*Slug:\*\* `([A-Z0-9_]+)`/gm)]
      .map(m => m[1]).find(slug => slug.startsWith(entry.slug + "_") &&
        /^(GET|LIST|SEARCH|FETCH)_/.test(slug.slice(entry.slug.length + 1))) ?? null;
    return { name: entry.name, url, managed: entry.managed === "Yes", action };
  } catch {
    return null;
  }
}
