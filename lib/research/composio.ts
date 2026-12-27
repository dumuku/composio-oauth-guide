// Reads what Composio's public documentation says about one app. Plain code
// does this, not a model, so a page that cannot be read or understood leads to
// "uncertain" and never to "missing". The evaluation uses the same reader.

import { cleanPage } from "./excerpts";

const DOCS = "https://docs.composio.dev";
const CATALOG_URL = `${DOCS}/toolkits`;
const PAGE_TIMEOUT_MS = 10_000;
/** Enough for the largest toolkits, and still a small part of the context. */
const MAX_TOOLS = 500;
const MAX_NOTES_LENGTH = 8_000;

export type ComposioFacts = {
  toolkit: "available" | "missing" | "uncertain";
  managedOAuth: "available" | "unavailable" | "uncertain";
  slug: string | null;
  authTypes: string[];
  /** Slugs of the ready-made actions. */
  tools: string[];
  /** All the facts in words, as the frozen evaluation receives them. */
  text: string;
  /** The same facts in parts. A stage only gets the ones that it needs. */
  parts?: { header: string; notes: string | null };
  sourceUrls: string[];
};

type CatalogEntry = {
  name: string;
  page: string;
  slug: string;
  authTypes: string[];
  managed: string;
};

const CATALOG_ROW =
  /^\| \[(.+?)\]\(\/toolkits\/([a-z0-9_-]+)\.md\) \| `([A-Z0-9_]+)` \| \d+ \| \d+ \| (.*?) \| (.*?) \|$/;

export function readCatalog(markdown: string): CatalogEntry[] {
  return markdown.split(/\r?\n/).flatMap((line) => {
    const row = CATALOG_ROW.exec(line);
    if (!row) return [];
    const [, name, page, slug, auth, managed] = row;
    return [{ name, page, slug, authTypes: auth.split(/,\s*/), managed }];
  });
}

/** "Example Notes", "example-notes" and "EXAMPLE_NOTES" are the same name. */
function simplify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Takes the names of one app. The first one that the catalog lists counts. */
export async function readComposioFacts(
  names: string[],
  load: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ComposioFacts> {
  const catalog = readCatalog((await loadPage(CATALOG_URL, load, signal)) ?? "");
  if (catalog.length === 0) {
    return uncertain("Composio's list of toolkits could not be read.", []);
  }

  const entry = names
    .map(simplify)
    .map((name) =>
      catalog.find((item) =>
        [item.name, item.slug].some((other) => simplify(other) === name),
      ),
    )
    .find((item) => item !== undefined);
  if (!entry) return describeAbsence(names, catalog);

  const url = `${CATALOG_URL}/${entry.page}`;
  const page = (await loadPage(url, load, signal)) ?? "";
  const answer =
    /^- \*\*Composio-managed OAuth available\?\*\* (\w+)/m.exec(page)?.[1] ??
    entry.managed;
  const managedOAuth =
    answer === "Yes"
      ? "available"
      : answer === "No" || !entry.authTypes.some((type) => type.includes("OAUTH"))
        ? "unavailable"
        : "uncertain";
  // Triggers have the same format, in a section of their own.
  const list = /^## Tools$([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(page)?.[1] ?? "";
  const tools = [
    ...list.matchAll(/^### (.+)\r?\n\r?\n\*\*Slug:\*\* `([A-Z0-9_]+)`/gm),
  ].map(([, title, slug]) => ({ title, slug }));
  const notes = /^## Frequently Asked Questions$([\s\S]*?)^## /m.exec(page)?.[1];
  const header = [
    `Toolkit: ${entry.name}, slug ${entry.slug}. Source: ${page ? url : CATALOG_URL}`,
    `Authentication types: ${entry.authTypes.join(", ")}`,
    `Managed OAuth app: ${managedOAuth}`,
  ];

  return {
    toolkit: "available",
    managedOAuth,
    slug: entry.slug,
    authTypes: entry.authTypes,
    tools: tools.map((tool) => tool.slug),
    sourceUrls: [CATALOG_URL, ...(page ? [url] : [])],
    parts: {
      header: header.join("\n"),
      notes: notes ? withoutCode(cleanPage(notes)).slice(0, MAX_NOTES_LENGTH) : null,
    },
    text: [
      ...header,
      ...(tools.length > 0
        ? [
            `Actions (${Math.min(tools.length, MAX_TOOLS)} of ${tools.length}):`,
            ...tools.slice(0, MAX_TOOLS).map(({ slug, title }) => `- ${slug}: ${title}`),
          ]
        : ["Actions: the list could not be read."]),
      ...(notes
        ? [
            "Notes on the toolkit's page:",
            // Smaller headings cannot be confused with those of the prompt.
            notes.trim().replace(/^#+ /gm, "").slice(0, MAX_NOTES_LENGTH),
          ]
        : []),
    ].join("\n"),
  };
}

/** The samples show how to call Composio's API, which no guide describes. */
function withoutCode(notes: string): string {
  return notes
    .replace(/^```[\s\S]*?^```$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^#+ /gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The facts for one stage. The names of the actions already say what they do,
 * so their titles are left out. `actions` limits the list to the chosen ones.
 */
export function selectFacts(
  { parts, tools, text }: ComposioFacts,
  include: { actions: "none" | "all" | string[]; notes: boolean },
): string {
  if (!parts) return text;
  const { actions } = include;
  const chosen =
    actions === "all"
      ? tools.slice(0, MAX_TOOLS)
      : tools.filter((tool) => actions !== "none" && actions.includes(tool));
  return [
    parts.header,
    ...(actions === "all" && tools.length === 0
      ? ["Actions: the list could not be read."]
      : []),
    ...(chosen.length > 0
      ? [`Actions${actions === "all" ? "" : " that the notes use"}: ${chosen.join(", ")}`]
      : []),
    ...(include.notes && parts.notes ? ["Notes on the toolkit's page:", parts.notes] : []),
  ].join("\n");
}

function describeAbsence(names: string[], catalog: CatalogEntry[]): ComposioFacts {
  // A similar name may be the same app, so its absence is not certain.
  const related = catalog.filter((item) =>
    names.some((name) => {
      const [short, long] = [simplify(name), simplify(item.name)].sort(
        (a, b) => a.length - b.length,
      );
      return short.length > 2 && long.startsWith(short);
    }),
  );
  if (related.length > 0) {
    const list = related.slice(0, 10).map(({ name, slug }) => `${name} (${slug})`);
    return uncertain(
      `The catalog has no toolkit with exactly this name. Similar ones: ${list.join(", ")}.`,
      [CATALOG_URL],
    );
  }
  return {
    toolkit: "missing",
    managedOAuth: "unavailable",
    slug: null,
    authTypes: [],
    tools: [],
    sourceUrls: [CATALOG_URL],
    text: `Composio's catalog of ${catalog.length} toolkits does not list this app. Source: ${CATALOG_URL}`,
  };
}

function uncertain(text: string, sourceUrls: string[]): ComposioFacts {
  return {
    toolkit: "uncertain",
    managedOAuth: "uncertain",
    slug: null,
    authTypes: [],
    tools: [],
    sourceUrls,
    text: `${text} Whether there is a toolkit or a managed OAuth app is not known.`,
  };
}

async function loadPage(url: string, load: typeof fetch, signal?: AbortSignal) {
  if (signal?.aborted) return null;
  try {
    const response = await load(`${url}.md`, {
      signal: AbortSignal.any([
        AbortSignal.timeout(PAGE_TIMEOUT_MS),
        ...(signal ? [signal] : []),
      ]),
    });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}
