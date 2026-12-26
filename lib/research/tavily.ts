import { isPublicDomain } from "../match";
import { normalizeUrl } from "./check";
import {
  type Failure,
  type Notify,
  type Gather,
  type GatherRequest,
  GUIDE_LIMITS,
  type Page,
} from "./researcher";

// Finds and reads public pages with Tavily, for a model without web access.
// Code writes every search, and only names and addresses of public apps are
// sent. Search results show that a page exists. Only a page whose text arrived
// counts as read.

const BASE_URL = "https://api.tavily.com";
const CALL_TIMEOUT_MS = 30_000;
/** Seconds that Tavily may spend on one group of pages. */
const EXTRACT_TIMEOUT = 20;
const RESULTS_PER_SEARCH = 6;
/** Small groups, so that little is wasted when the quota runs out. */
const SEARCHES_AT_ONCE = 3;
const PAGES_AT_ONCE = 5;
const READS = { identify: 3, investigate: 9 };

/** Even with only 2 characters per token, a page stays within its limit. */
const MAX_PAGE_CHARACTERS = GUIDE_LIMITS.maxTokensPerPage * 2;
const MAX_EVIDENCE_CHARACTERS = { identify: 60_000, investigate: 240_000 };
const MAX_SNIPPET_CHARACTERS = 400;
/** Shorter texts are error pages, cookie notices or empty shells. */
const MIN_PAGE_CHARACTERS = 200;

type Search = { query: string; domains?: string[] };
type Result = { url: string; title: string; content: string; score: number };
type ReadPage = { id: string; url: string; title: string; text: string };

export type RetrievalUsage = {
  /** Every search that was sent, including failed ones. */
  searches: number;
  pagesRead: number;
  pagesFailed: number;
  /** As reported by Tavily. Null if one answer did not say. */
  credits: number | null;
};

export type Retriever = {
  gather: (
    request: GatherRequest,
    signal: AbortSignal,
    onPage: (page: Page) => void,
    notify?: Notify,
  ) => ReturnType<Gather>;
  /** Replaces the IDs of pages in an answer with their addresses. */
  resolve: (json: string) => string;
  getUsage: () => RetrievalUsage;
  /** Numbers of errors only, never the text of an error. */
  failedRequests: string[];
};

/** Ends the whole run, because another call would end the same way. */
class Stop extends Error {
  constructor(readonly failure: Failure) {
    super(failure);
  }
}

export function createRetriever(apiKey: string, send: typeof fetch): Retriever {
  const results = new Map<string, Result>();
  const pages: ReadPage[] = [];
  /** Every page that was asked for, so none is asked for twice. */
  const requested = new Set<string>();
  const failedUrls: string[] = [];
  const failedRequests: string[] = [];
  let searches = 0;
  let credits: number | null = 0;

  /** Returns null if this call failed but the next one may still work. */
  async function call(
    path: "/search" | "/extract",
    body: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<Record<string, unknown> | null> {
    if (signal.aborted) throw new Stop("timeout");
    let status = 0;
    try {
      const response = await send(`${BASE_URL}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ ...body, include_usage: true }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]),
      });
      status = response.status;
      if (response.ok) {
        const data = (await response.json()) as Record<string, unknown>;
        const used = (data.usage as { credits?: unknown } | undefined)?.credits;
        credits = credits === null || typeof used !== "number" ? null : credits + used;
        return data;
      }
    } catch {
      if (signal.aborted) throw new Stop("timeout");
    }
    failedRequests.push(`Tavily ${path} ${status ? `HTTP ${status}` : "no answer"}`);
    if (status === 401 || status === 403) throw new Stop("unauthorized");
    // 432 and 433 are Tavily's own codes for a used-up plan.
    if ([402, 429, 432, 433].includes(status)) throw new Stop("quota");
    return null;
  }

  async function search(
    { query, domains }: Search,
    signal: AbortSignal,
    onPage: (page: Page) => void,
  ): Promise<Result[] | null> {
    const data = await call(
      "/search",
      {
        query,
        topic: "general",
        search_depth: "basic",
        auto_parameters: false,
        include_answer: false,
        include_raw_content: false,
        include_images: false,
        max_results: RESULTS_PER_SEARCH,
        ...(domains && { include_domains: domains }),
      },
      signal,
    );
    if (!data) return null;
    const items = Array.isArray(data.results)
      ? data.results.slice(0, RESULTS_PER_SEARCH)
      : [];
    return items.flatMap((item: Partial<Result> | null) => {
      const url = cleanPublicUrl(item?.url);
      if (!url) return [];
      const result = {
        url,
        title: toLine(item?.title) || url,
        content: toLine(item?.content).slice(0, MAX_SNIPPET_CHARACTERS),
        score: typeof item?.score === "number" ? item.score : 0,
      };
      const key = normalizeUrl(url);
      if (!results.has(key)) {
        results.set(key, result);
        onPage({ url, title: result.title, via: "search" });
      }
      return [result];
    });
  }

  async function read(urls: string[], signal: AbortSignal, onPage: (page: Page) => void) {
    for (const url of urls) requested.add(normalizeUrl(url));
    const data = await call(
      "/extract",
      {
        urls,
        extract_depth: "basic",
        format: "markdown",
        include_images: false,
        timeout: EXTRACT_TIMEOUT,
      },
      signal,
    );
    const items = (Array.isArray(data?.results) ? data.results : []) as {
      url?: unknown;
      raw_content?: unknown;
    }[];
    for (const url of urls) {
      const key = normalizeUrl(url);
      // Text for an address that nobody asked for is not used.
      const found = items.find((item) => normalizeUrl(String(item?.url)) === key);
      const text = typeof found?.raw_content === "string" ? found.raw_content.trim() : "";
      if (!isUsable(text)) {
        failedUrls.push(url);
        continue;
      }
      const title = results.get(key)?.title ?? url;
      pages.push({ id: `PAGE-${pages.length + 1}`, url, title, text });
      onPage({ url, title, via: "read" });
    }
  }

  async function gather(
    asked: GatherRequest,
    signal: AbortSignal,
    onPage: (page: Page) => void,
    notify?: Notify,
  ) {
    const request: GatherRequest =
      asked.stage === "identify"
        ? asked
        : {
            ...asked,
            // Only pages that a search found. The model could invent others.
            suggestedUrls: asked.suggestedUrls.flatMap(
              (url) => results.get(normalizeUrl(url))?.url ?? [],
            ),
          };
    const found: Result[][] = [];
    const queries = writeSearches(request).slice(0, GUIDE_LIMITS.maxSearches - searches);
    let answered = 0;
    for (const group of chunk(queries, SEARCHES_AT_ONCE)) {
      if (signal.aborted) throw new Stop("timeout");
      searches += group.length;
      notify?.({ type: "activity", operation: "search", searches });
      const answers = await Promise.all(
        group.map((query) => search(query, signal, onPage)),
      );
      for (const answer of answers) {
        if (!answer) continue;
        answered += 1;
        found.push(answer);
      }
    }
    if (queries.length > 0 && answered === 0) throw new Stop("service-error");

    const candidates = choosePages(request, found).filter(
      (url) => !requested.has(normalizeUrl(url)),
    );
    const chosen = candidates.slice(
      0,
      Math.min(READS[request.stage], GUIDE_LIMITS.maxPageReads - requested.size),
    );
    for (const group of chunk(chosen, PAGES_AT_ONCE)) {
      if (signal.aborted) throw new Stop("timeout");
      notify?.({ type: "activity", operation: "extract" });
      await read(group, signal, onPage);
    }
    // Without a single page, no answer could rest on anything.
    if (pages.length === 0 && chosen.length > 0) throw new Stop("unreadable");
  }

  return {
    failedRequests,
    getUsage: () => ({
      searches,
      pagesRead: pages.length,
      pagesFailed: failedUrls.length,
      credits,
    }),
    resolve: (json) =>
      json.replace(/"(PAGE-\d+)"/g, (match, id: string) => {
        const page = pages.find((item) => item.id === id);
        return page ? JSON.stringify(page.url) : match;
      }),
    async gather(request, signal, onPage, notify) {
      let failure: Failure | null = null;
      try {
        await gather(request, signal, onPage, notify);
      } catch (error) {
        if (!(error instanceof Stop)) throw error;
        failure = error.failure;
      }
      return {
        failure,
        pages: [
          ...[...results.values()].map(
            ({ url, title }): Page => ({ url, title, via: "search" }),
          ),
          ...pages.map(({ url, title }): Page => ({ url, title, via: "read" })),
        ],
          excerpts: new Map(pages.map(({ url, text }) => [
            normalizeUrl(url),
            shorten(text, excerptLimit(request.stage, pages.length)),
          ])),
          evidence: writeEvidence(
          request.stage,
          pages,
          // Later, they would only tempt the model to cite an unread page.
          request.stage === "identify" ? [...results.values()] : [],
          failedUrls,
        ),
      };
    },
  };
}

/** The same searches for every app. None of them names a provider. */
function writeSearches(request: GatherRequest): Search[] {
  if (request.stage === "identify") {
    const app = toSearchTerm(request.app);
    if (request.isRepeated) {
      return [
        { query: `${app} API authentication methods, API key or OAuth` },
        { query: `${app} developer portal create an app` },
      ];
    }
    return isPublicDomain(app)
      ? [
          { query: "developer documentation API OAuth", domains: [app] },
          { query: `${app} API OAuth for developers` },
        ]
      : [
          { query: `${app} software official website` },
          { query: `${app} API developer documentation` },
          { query: `${app} OAuth 2.0 register an app client ID` },
        ];
  }
  const { domain, suggestedUrls } = request;
  const name = toSearchTerm(request.name);
  const domains = [domain, ...suggestedUrls.map((url) => new URL(url).hostname)].filter(
    (host, index, all) =>
      !isComposio(host) &&
      all.indexOf(host) === index &&
      (index === 0 || !host.endsWith(`.${domain}`)),
  );
  return [
    { query: `${name} create OAuth app client ID redirect URI`, domains },
    { query: `${name} OAuth scopes permissions reference`, domains },
    { query: `${name} app review verification publish requirements`, domains },
    { query: `${name} organization admin approve third-party app`, domains },
    { query: `${name} API endpoint required scope example response permission errors`, domains },
    { query: `${name} OAuth distribution test workspace external users listing`, domains },
    { query: `${name} OAuth approval decision review time conditions`, domains },
    { query: `${name} API OAuth access token redirect authorization troubleshooting`, domains },
  ];
}

const ABOUT_ACCESS =
  /oauth|auth|scope|permission|developer|docs|api|review|approv|verif|publish/i;
const DISCUSSION =
  /(?:^|\.)(?:reddit|youtube|facebook|x|twitter|linkedin|instagram|tiktok|quora|medium|stackoverflow|pinterest)\.com$/;

/** The best page of each search first, then the second best, and so on. */
function choosePages(request: GatherRequest, found: Result[][]): string[] {
  const domain =
    request.stage === "investigate"
      ? request.domain
      : isPublicDomain(request.app)
        ? request.app
        : null;
  const rank = ({ url, score }: Result) => {
    const { hostname, pathname } = new URL(url);
    return (
      score +
      (domain && `.${hostname}`.endsWith(`.${domain}`) ? 2 : 0) +
      (ABOUT_ACCESS.test(hostname + pathname) ? 1 : 0) -
      (DISCUSSION.test(hostname) ? 3 : 0)
    );
  };
  const lists = found.map((list) => [...list].sort((a, b) => rank(b) - rank(a)));
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const inTurn = Array.from({ length: longest }, (_, index) =>
    lists.flatMap((list) => list[index] ?? []),
  ).flat();
  const first =
    request.stage === "investigate"
      ? request.suggestedUrls
      : domain && !request.isRepeated
        ? [`https://${domain}/`]
        : [];
  const byAddress = new Map(
    [...first, ...inTurn.map(({ url }) => url)]
      // Composio's pages are read by the application itself.
      .filter((url) => !isComposio(new URL(url).hostname))
      .map((url) => [normalizeUrl(url), url] as const),
  );
  return [...byAddress.values()];
}

function excerptLimit(stage: GatherRequest["stage"], pageCount: number) {
  return Math.min(MAX_PAGE_CHARACTERS, Math.floor(
    MAX_EVIDENCE_CHARACTERS[stage] / Math.max(1, pageCount),
  ));
}

function writeEvidence(
  stage: GatherRequest["stage"],
  pages: ReadPage[],
  results: Result[],
  failedUrls: string[],
): string {
  const share = excerptLimit(stage, pages.length);
  return [
    ...(results.length > 0
      ? [
          "Search results:",
          ...results.map(({ url, title, content }) => `- ${url} (${title}) ${content}`),
        ]
      : []),
    ...(failedUrls.length > 0
      ? [
          "These pages exist but could not be opened, so what they say is unknown:",
          ...failedUrls.map((url) => `- ${url}`),
        ]
      : []),
    ...(pages.length === 0 ? ["No page could be read."] : []),
  ]
    .map(hideTags)
    .concat(
      pages.map(
        ({ id, url, title, text }) =>
          `<page id="${id}" url="${url}" title="${hideTags(title).replaceAll('"', "'")}">\n${hideTags(shorten(text, share))}\n</page>`,
      ),
    )
    .join("\n");
}

/** A page must not be able to end its own tag and pretend to be the prompt. */
function hideTags(text: string): string {
  return text.replace(/<(?=\/?[a-z_]+[^>]*>)/gi, "‹");
}

const TOPICS =
  /oauth|scope|redirect|client id|approv|review|verif|permission|admin|publish|distribut|consent|access token/gi;

/** Keeps the parts of a long page that are most about access and approval. */
export function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const parts: string[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    // Very long tables have no empty lines, so they are cut as well.
    for (const piece of paragraph.match(/[\s\S]{1,1500}/g) ?? []) {
      const last = parts.at(-1);
      if (last !== undefined && last.length + piece.length < 1500) {
        parts[parts.length - 1] = `${last}\n\n${piece}`;
      } else {
        parts.push(piece);
      }
    }
  }
  const gap = "\n[...]\n";
  const ranked = parts
    .map((part, index) => ({
      index,
      // The beginning says what the page is about.
      weight: index === 0 ? Infinity : (part.match(TOPICS)?.length ?? 0),
    }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  const kept = new Set<number>();
  let length = 0;
  for (const { index } of ranked) {
    const added = parts[index].length + gap.length;
    if (length + added > limit) continue;
    length += added;
    kept.add(index);
  }
  return parts.filter((_, index) => kept.has(index)).join(gap);
}

function isUsable(text: string): boolean {
  if (text.length < MIN_PAGE_CHARACTERS) return false;
  return (
    text.length > 1_500 ||
    !/enable javascript|captcha|access denied|page not found|are you (?:a )?human/i.test(
      text,
    )
  );
}

const PRIVATE_PARAMETER =
  /token|secret|password|passwd|signature|^sig$|key|session|^code$|credential|auth/i;

/** Null for anything but an ordinary public page. */
export function cleanPublicUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500 || !URL.canParse(value)) {
    return null;
  }
  const url = new URL(value);
  const isPublic =
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.port === "" &&
    isPublicDomain(url.hostname) &&
    ![...url.searchParams.keys()].some((name) => PRIVATE_PARAMETER.test(name));
  if (!isPublic) return null;
  url.hash = "";
  return url.href;
}

/** The name can come from an answer, so only what a name needs is sent. */
function toSearchTerm(name: string): string {
  return name
    .replace(/[^\p{L}\p{N} .&+'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

function toLine(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function isComposio(host: string): boolean {
  return `.${host}`.endsWith(".composio.dev");
}

function chunk<Item>(items: Item[], size: number): Item[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}
