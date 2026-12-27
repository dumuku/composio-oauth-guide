import { createFreeResearcher } from "@/lib/research/free";
import type { LiveConfig } from "@/lib/live";
import { createResearcher } from "@/lib/research/claude";
import { readComposioFacts } from "@/lib/research/composio";
import { createMemoryStore } from "@/lib/store/memory";
import type { Store } from "@/lib/store/store";
import { createSampleGuide } from "./guide";
import { type MockMessage, toEventStream } from "./stream";

// Live research with made-up apps and made-up answers. Everything between the
// two edges is the real code: gate, retry, budget, checks and storage. Only
// Claude's answers and Composio's pages come from this file.
//
// Local work: npm run dev:simulated. A production build leaves this folder out.

type SampleApp = {
  name: string;
  domain: string;
  slug: string;
  managed: "Yes" | "No" | null;
  shows: string;
};

/** Domains under .example are reserved, so none of these can be real. */
export const SAMPLE_APPS: SampleApp[] = [
  {
    name: "Sample Notes",
    domain: "notes.example",
    slug: "SAMPLE_NOTES",
    managed: "Yes",
    shows: "a complete guide",
  },
  {
    name: "Sample CRM",
    domain: "crm.example",
    slug: "SAMPLE_CRM",
    managed: "No",
    shows: "a guide without managed OAuth",
  },
  {
    name: "Sample Drafts",
    domain: "drafts.example",
    slug: "SAMPLE_DRAFTS",
    managed: "Yes",
    shows: "a guide with gaps",
  },
  {
    name: "Sample Duo",
    domain: "duo.example",
    slug: "SAMPLE_DUO",
    managed: null,
    shows: "a name that fits two apps",
  },
  {
    name: "Sample Vault",
    domain: "vault.example",
    slug: "SAMPLE_VAULT",
    managed: null,
    shows: "an app without OAuth",
  },
  {
    name: "Sample Fog",
    domain: "fog.example",
    slug: "SAMPLE_FOG",
    managed: null,
    shows: "an app whose OAuth stays unclear",
  },
  {
    name: "Sample Outage",
    domain: "outage.example",
    slug: "SAMPLE_OUTAGE",
    managed: "Yes",
    shows: "a failing service",
  },
  {
    name: "Sample Timeout",
    domain: "timeout.example",
    slug: "SAMPLE_TIMEOUT",
    managed: "Yes",
    shows: "Gemini unavailable then timeout",
  },
  {
    name: "Sample Costly",
    domain: "costly.example",
    slug: "SAMPLE_COSTLY",
    managed: "Yes",
    shows: "a budget that runs out",
  },
];

const wait = (milliseconds: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });

function findSample(text: string): SampleApp | undefined {
  const wanted = text.toLowerCase();
  return SAMPLE_APPS.find(
    ({ name, domain }) => wanted === name.toLowerCase() || wanted === domain,
  );
}

/** Stands in for Composio's public documentation. */
const loadComposioPage: typeof fetch = async (input) => {
  const listed = SAMPLE_APPS.filter(({ managed }) => managed !== null);
  const url = String(input);
  if (url.endsWith("/toolkits.md")) {
    const rows = listed.map(
      ({ name, slug, managed }) =>
        `| [${name}](/toolkits/${slug.toLowerCase()}.md) | \`${slug}\` | 3 | 0 | OAUTH2 | ${managed} |`,
    );
    return new Response(rows.join("\n"));
  }
  const app = listed.find(({ slug }) => url.endsWith(`/${slug.toLowerCase()}.md`));
  if (!app) return new Response("", { status: 404 });
  const tools = ["LIST_NOTES", "CREATE_NOTE", "LIST_MEMBERS"].map(
    (tool) => `### ${tool.toLowerCase()}\n\n**Slug:** \`${app.slug}_${tool}\`\n`,
  );
  return new Response(
    `- **Composio-managed OAuth available?** ${app.managed}\n\n## Frequently Asked Questions\n\nComposio's own app requests notes:read, notes:write and members:read.\n\n## Tools\n\n${tools.join("\n")}`,
  );
};

type Request = { messages: { content: string }[] };

function answer(request: Request): MockMessage {
  const prompt = request.messages[0].content;
  const asked = /<app>(.*?)<\/app>/.exec(prompt)?.[1];
  if (asked !== undefined) return identify(asked, prompt.includes("<first_attempt>"));

  const domain = /\(([a-z0-9.-]+\.example)\)/.exec(prompt)?.[1] ?? "";
  const app = findSample(domain) ?? SAMPLE_APPS[0];
  if (prompt.startsWith("Collect the facts")) return collect(app);
  return consolidate(app);
}

const reply = (value: unknown, pages: Record<string, unknown>[] = []): MockMessage => ({
  content: [...pages, { type: "text", text: JSON.stringify(value), citations: null }],
  usage: {
    input_tokens: 30_000,
    output_tokens: 4_000,
    server_tool_use: {
      web_search_requests: pages.filter(({ type }) => type === "web_search_tool_result")
        .length,
      web_fetch_requests: pages.filter(({ type }) => type === "web_fetch_tool_result")
        .length,
    },
  },
});

const found = (id: string, items: [url: string, title: string][]) => ({
  type: "web_search_tool_result",
  tool_use_id: `srvtoolu_${id}`,
  content: items.map(([url, title]) => ({
    type: "web_search_result",
    url,
    title,
    encrypted_content: "",
    page_age: null,
  })),
});

const opened = (id: string, url: string, title: string) => ({
  type: "web_fetch_tool_result",
  tool_use_id: `srvtoolu_${id}`,
  content: {
    type: "web_fetch_result",
    url,
    retrieved_at: null,
    content: { type: "document", title },
  },
});

function identify(asked: string, isSecondAttempt: boolean): MockMessage {
  const app = findSample(asked);
  const isDuo = app?.slug === "SAMPLE_DUO";
  const { name, domain } = app ?? { name: asked, domain: "" };
  const docs = `https://developers.${domain}/oauth`;
  const pages = app
    ? [
        found("a", [[docs, `${name}: OAuth for developers`]]),
        ...(isDuo ? [] : [opened("b", docs, `${name}: OAuth for developers`)]),
      ]
    : [found("a", [])];
  const oauth =
    app?.slug === "SAMPLE_VAULT"
      ? {
          status: "unsupported",
          explanation: `${name}'s documentation says that every request needs an API key, and that OAuth is not planned.`,
          alternative:
            "Create an API key in the account settings, and add it to Composio with the API key type.",
        }
      : app?.slug === "SAMPLE_FOG" || !app || isDuo
        ? {
            status: "uncertain",
            explanation: isSecondAttempt
              ? "Two searches found no page that confirms or rules out OAuth for outside developers."
              : "No page confirms OAuth for outside developers.",
            alternative: null,
          }
        : {
            status: "supported",
            explanation: `${name} lets outside developers register OAuth apps.`,
            alternative: null,
          };
  return reply(
    {
      identity: {
        status: isDuo ? "ambiguous" : app ? "confirmed" : "unresolved",
        name: isDuo || !app ? null : name,
        domain: isDuo || !app ? null : domain,
        candidates: isDuo
          ? [
              { name: "Sample Notes", domain: "notes.example" },
              { name: "Sample CRM", domain: "crm.example" },
            ]
          : [],
      },
      oauth: { ...oauth, sourceUrls: app ? [docs] : [] },
      documentation: app ? [{ title: `${name}: OAuth for developers`, url: docs }] : [],
    },
    pages,
  );
}

function collect({ name, domain }: SampleApp): MockMessage {
  const page = (path: string) => `https://developers.${domain}/${path}`;
  return reply(
    {
      capabilities: [
        {
          label: "Read notes",
          scopes: [{ id: "notes:read", heldBy: "user" }],
          composioAction: null,
          providerEndpoint: null,
          restrictions: [],
          managedApp: { coverage: "covered", reason: "Listed as a default scope." },
          sourceUrls: [page("scopes")],
        },
      ],
      findings: [],
      gaps: [],
    },
    [
      found("c", [
        [page("scopes"), `${name}: Scopes`],
        [page("review"), `${name}: App review`],
      ]),
      opened("d", page("scopes"), `${name}: Scopes`),
      opened("e", page("review"), `${name}: App review`),
    ],
  );
}

function consolidate(app: SampleApp): MockMessage {
  const guide = createSampleGuide({ ...app, hasManagedOAuth: app.managed === "Yes" });
  if (app.slug === "SAMPLE_DRAFTS") {
    guide.warnings.push("No page says how long the review takes for write access.");
    const [, , members] = guide.capabilities;
    for (const entry of members.coverage) {
      entry.status = "uncertain";
      entry.cause = "permission";
      entry.reason = {
        text: "No page names the scope that lists members.",
        evidence: { label: "uncertain", refs: [] },
      };
      entry.nextStep =
        "Add members:read to a test app and check whether the provider accepts it.";
    }
  }
  if (app.slug === "SAMPLE_CRM") {
    // Several long names, to see how the pages cope with them.
    const scope = (name: string) => ({
      id: `https://api.${app.domain}/auth/${name}`,
      identity: "user" as const,
    });
    const [read, , members] = guide.capabilities;
    read.scopes = [
      scope("customer-relationships.records.readonly"),
      scope("customer-relationships.attachments-and-comments.readonly"),
      scope("sales/pipeline.readonly"),
    ];
    members.scopes = [scope("marketing/pipeline.readonly")];
  }
  return reply({
    outcome: "guide",
    explanation: `${app.name} documents OAuth for outside developers.`,
    guide,
  });
}

export function createSimulation({ delayMs = 0 } = {}): Extract<
  LiveConfig,
  { provider: "anthropic" }
> & {
  /** Every request that would have reached Claude. */
  requests: Request[];
} {
  const requests: Request[] = [];
  const mockFetch: typeof fetch = async (_, init) => {
    const request: Request = JSON.parse(String(init?.body));
    requests.push(request);
    await wait(delayMs, init?.signal);
    if (JSON.stringify(request).includes("outage")) {
      return new Response("{}", {
        status: 529,
        headers: { "retry-after-ms": String(delayMs / 4) },
      });
    }
    return new Response(toEventStream(answer(request)), {
      headers: { "content-type": "text/event-stream" },
    });
  };
  const store = createMemoryStore();

  return {
    provider: "anthropic",
    requests,
    store: { ...store, ...withEmptyBudget(store) },
    limits: { dailyUsd: 50, perRunUsd: 20 },
    timeoutMs: 60_000,
    visitorKey: "simulation",
    createResearcher: (budget) =>
      createResearcher({ apiKey: "simulation", budget, mockFetch }),
    readFacts: async (names) => {
      await wait(delayMs / 4);
      return readComposioFacts(names, loadComposioPage);
    },
  };
}

/** For one app, the budget covers the first request and then nothing. */
function withEmptyBudget(store: Store): Pick<Store, "startRun" | "getBudget"> {
  const costly = new Set<string>();
  return {
    async startRun(query, visitor, limits) {
      const run = await store.startRun(query, visitor, {
        ...limits,
        perVisitor: Infinity,
      });
      if (run.status === "started" && findSample(query)?.slug === "SAMPLE_COSTLY") {
        costly.add(run.runId);
      }
      return run;
    },
    getBudget(runId, limits) {
      const budget = store.getBudget(runId, limits);
      let count = 0;
      return {
        reserve: async (amountUsd) => {
          count += 1;
          return costly.has(runId) && count > 1
            ? { refusal: "daily-limit" }
            : budget.reserve(amountUsd);
        },
      };
    },
  };
}

/** Pages and routes are separate bundles, so they share it through `global`. */
const shared = globalThis as { simulation?: ReturnType<typeof createSimulation> };

export function getSimulation(app?: string): LiveConfig {
  shared.simulation ??= createSimulation({ delayMs: 1_600 });
  if (app && findSample(app)?.slug === "SAMPLE_TIMEOUT") {
    return {
      provider: "gemini",
      visitorKey: "simulation",
      store: shared.simulation.store,
      timeoutMs: 280_000,
      readFacts: shared.simulation.readFacts,
      createResearcher() {
        let attempts = 0;
        const mock: typeof fetch = async (input, init) => {
          const url = new URL(String(input));
          await wait(600, init?.signal);
          if (url.hostname === "api.tavily.com") {
            if (url.pathname === "/search")
              return Response.json({
                results: [
                  {
                    url: "https://developer.timeout.example/oauth",
                    title: "OAuth setup",
                  },
                  {
                    url: "https://developer.timeout.example/scopes",
                    title: "OAuth scopes",
                  },
                ],
              });
            const { urls } = JSON.parse(String(init?.body));
            return Response.json({
              results: urls.map((url: string) => ({
                url,
                raw_content: "Public OAuth documentation for the simulated app. ".repeat(
                  8,
                ),
              })),
            });
          }
          if (++attempts === 1) return new Response("", { status: 503 });
          await wait(45_000, init?.signal);
          return new Response("", { status: 503 });
        };
        return createFreeResearcher({ gemini: "mock", tavily: "mock" }, mock);
      },
    };
  }
  return shared.simulation;
}
