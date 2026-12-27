import { createSampleGuide } from "@/dev/simulation/guide";

// Gemini, Tavily and Composio's public pages as they answer in tests. The app
// is fictional, and no request leaves this machine.

export const ENV = {
  RESEARCH_PROVIDER: "gemini",
  GEMINI_RESEARCH_ENABLED: "true",
  GEMINI_API_KEY: "gemini-private",
  TAVILY_API_KEY: "tavily-private",
  SUPABASE_URL: "https://database.example",
  SUPABASE_SECRET_KEY: "sb_secret_private",
  DAILY_RESEARCH_BUDGET_USD: "0",
  RESEARCH_RUN_LIMIT_USD: "0",
  RESEARCH_TIMEOUT_MS: "280000",
};

type Json = Record<string, unknown>;
export type Sent = { host: string; path: string; headers: Headers; body: Json };

const DOCS = "https://developers.notes.example";

export const RESULTS = [
  { title: "Sample Notes", url: "https://notes.example/", content: "Notes for teams." },
  { title: "Sample Notes: OAuth", url: `${DOCS}/oauth`, content: "Register an OAuth app." },
  { title: "Sample Notes: Scopes", url: `${DOCS}/scopes`, content: "All OAuth scopes." },
  { title: "Sample Notes: App review", url: `${DOCS}/review`, content: "App review." },
];

/** Long enough to count as a page that was really read. */
export const PAGE = "Outside developers register an OAuth app here. ".repeat(20)
  + "Available permissions include notes:read, notes:write and members:read. Sample Notes says that a review takes 3 to 10 business days.";

export const DISCOVERY = {
  identity: {
    status: "confirmed",
    name: "Sample Notes",
    domain: "notes.example",
    candidates: [] as { name: string; domain: string }[],
  },
  oauth: {
    status: "supported",
    explanation: "Outside developers can register OAuth apps.",
    sourceUrls: [`${DOCS}/oauth`],
    alternative: null as string | null,
  },
  documentation: [{ title: "Scopes", url: `${DOCS}/scopes` }],
};

export const FINDINGS = {
  capabilities: [
    {
      label: "Read notes",
      scopes: [{ id: "notes:read", heldBy: "user" }],
      composioAction: null,
      providerEndpoint: null,
      restrictions: [],
      managedApp: { coverage: "covered", reason: "Listed." },
      sourceUrls: [`${DOCS}/scopes`],
    },
  ],
  findings: [],
  gaps: [],
};

export const createAnswer = () => ({
  outcome: "guide",
  explanation: "OAuth is documented.",
  guide: createSampleGuide({
    name: "Sample Notes",
    domain: "notes.example",
    slug: "SAMPLE_NOTES",
    hasManagedOAuth: true,
  }),
});

export function geminiAnswer(value: unknown, finishReason = "STOP"): Response {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return Response.json({
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason }],
    usageMetadata: {
      promptTokenCount: 1000,
      candidatesTokenCount: 400,
      thoughtsTokenCount: 100,
      totalTokenCount: 1500,
    },
    modelVersion: "gemini-3.6-flash",
  });
}

/**
 * `gemini` holds one answer per attempt. Every search returns the same results
 * and every page can be read, unless a test replaces `search` or `extract`.
 */
export function createProviders({
  gemini = [DISCOVERY, FINDINGS, createAnswer()] as unknown[],
  search = (): Response => Response.json({ results: RESULTS, usage: { credits: 1 } }),
  extract = (urls: string[]): Response =>
    Response.json({
      results: urls.map((url) => ({ url, raw_content: PAGE })),
      failed_results: [],
      usage: { credits: 1 },
    }),
} = {}) {
  const sent: Sent[] = [];
  const answers = [...gemini];
  const send: typeof fetch = async (input, init) => {
    const { host, pathname } = new URL(String(input));
    if (host === "docs.composio.dev") return loadComposioPage(pathname);
    const body: Json = init?.body ? JSON.parse(String(init.body)) : {};
    sent.push({ host, path: pathname, headers: new Headers(init?.headers), body });
    if (host === "api.tavily.com") {
      return pathname === "/search" ? search() : extract(body.urls as string[]);
    }
    if (host !== "generativelanguage.googleapis.com") {
      throw new Error(`Unexpected request to ${host}`);
    }
    const next = answers.shift();
    if (next === undefined) throw new Error("The mock has no more answers");
    return next instanceof Response ? next : geminiAnswer(next);
  };
  const count = (host: string) => sent.filter((item) => item.host.includes(host)).length;
  return { send, sent, count };
}

function loadComposioPage(path: string): Response {
  if (path === "/toolkits.md") {
    return new Response(
      "| [Sample Notes](/toolkits/sample_notes.md) | `SAMPLE_NOTES` | 3 | 0 | OAUTH2 | Yes |",
    );
  }
  const tools = ["LIST_NOTES", "CREATE_NOTE", "LIST_MEMBERS"].map(
    (tool) => `### ${tool}\n\n**Slug:** \`SAMPLE_NOTES_${tool}\`\n`,
  );
  return new Response(
    `- **Composio-managed OAuth available?** Yes\n\n## Frequently Asked Questions\n\nComposio's own app requests notes:read, notes:write and members:read.\n\n## Tools\n\n${tools.join("\n")}`,
  );
}
