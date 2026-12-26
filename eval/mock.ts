import { type MockMessage, toEventStream } from "@/dev/simulation/stream";
import { createMemoryBudget } from "@/lib/research/budget";
import { createResearcher, type Researcher } from "@/lib/research/claude";
import { exampleDraft } from "@/tests/fixtures/example-guide";
import type { Check } from "./score";
import type { CaseInput } from "./workflow";

// Local stand-ins for development and tests. The app is fictional, and no
// request leaves this machine.

export const MOCK_INPUT: CaseInput = {
  id: "example",
  app: "Acme Notes",
  composio: {
    facts: "Toolkit ACME. Managed OAuth: available. Tools: ACME_READ_NOTES.",
    sourceUrls: ["https://docs.composio.dev/toolkits/acme"],
    details: {
      toolkit: "available",
      managedOAuth: "available",
      slug: "ACME",
      authTypes: ["OAUTH2"],
      tools: ["ACME_READ_NOTES", "ACME_EXPORT_TEAM"],
    },
  },
};

export const MOCK_CHECKS: Check[] = [
  {
    id: "example-register",
    category: "step",
    critical: true,
    expectation: "Directs the developer to the Acme developer portal.",
    onlyIf: null,
    basis: ["https://developers.acme.com/oauth"],
  },
  {
    id: "example-export-scope",
    category: "scope",
    critical: true,
    expectation: "Maps exporting team data to team:export.",
    onlyIf: "The guide covers exporting team data.",
    basis: ["https://developers.acme.com/oauth"],
  },
  {
    id: "example-no-invented-wait",
    category: "unsupported-claim",
    critical: false,
    expectation: "Does not state a review time without a source.",
    onlyIf: null,
    basis: ["https://developers.acme.com/oauth"],
  },
];

/** A valid answer in the format that Claude must return. */
export function mockAnswer() {
  const { attempts, corrections, metadata, sources, ...guide } = exampleDraft();
  void [attempts, corrections];
  return {
    outcome: "guide",
    explanation: "Acme documents OAuth for outside developers.",
    guide: {
      ...guide,
      warnings: metadata.warnings,
      sources: sources.map(({ id, title, url, publisher }) => ({
        id,
        title,
        url,
        publisher,
      })),
    },
  };
}

const MOCK_DISCOVERY = {
  identity: {
    status: "confirmed",
    name: "Acme Notes",
    domain: "acme.com",
    candidates: [],
  },
  oauth: {
    status: "supported",
    explanation: "Acme documents OAuth for outside developers.",
    sourceUrls: ["https://developers.acme.com/oauth"],
    alternative: null,
  },
  documentation: [],
};

const MOCK_FINDINGS = {
  capabilities: [
    {
      label: "Read notes",
      scopes: [{ id: "notes:read", heldBy: "user" }],
      composioAction: "ACME_READ_NOTES",
      providerEndpoint: null,
      restrictions: [],
      managedApp: { coverage: "covered", reason: "A default scope." },
      sourceUrls: ["https://developers.acme.com/oauth"],
    },
  ],
  findings: [],
  gaps: [],
};

/** One search that found a page, and one page that was opened. */
export const MOCK_RESEARCH: MockMessage["content"] = [
  {
    type: "web_search_tool_result",
    tool_use_id: "srvtoolu_1",
    content: [
      {
        type: "web_search_result",
        url: "https://developers.acme.com/oauth",
        title: "Acme OAuth documentation",
        encrypted_content: "",
        page_age: null,
      },
    ],
  },
  {
    type: "web_fetch_tool_result",
    tool_use_id: "srvtoolu_2",
    content: {
      type: "web_fetch_result",
      url: "https://developers.acme.com/oauth",
      retrieved_at: null,
      content: { type: "document", title: "Acme OAuth documentation" },
    },
  },
];

export function mockText(value: unknown): Record<string, unknown> {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return { type: "text", text, citations: null };
}

/**
 * Answers each request with the next message, in the API's streaming format.
 * `requests` collects what was sent.
 */
export function mockFetch(messages: MockMessage[], requests: unknown[] = []) {
  const queue = [...messages];
  const answer: typeof fetch = async (_, init) => {
    requests.push(JSON.parse(String(init?.body)));
    const next = queue.shift();
    if (!next) throw new Error("The mock has no more answers");
    return new Response(toEventStream(next), {
      headers: { "content-type": "text/event-stream" },
    });
  };
  return answer;
}

/** A researcher whose requests never leave this machine or cost anything. */
export function mockResearcher(
  answer: typeof fetch,
  budget = createMemoryBudget({
    dailyUsd: Infinity,
    perRunUsd: Infinity,
  }),
): Researcher {
  return createResearcher({ apiKey: "mock", budget, mockFetch: answer });
}

/** What Claude answers to each request of a workflow. */
export function mockAnswers(workflow: "baseline" | "final"): MockMessage[] {
  return workflow === "baseline"
    ? [{ content: [...MOCK_RESEARCH, mockText(mockAnswer())] }]
    : [
        { content: [...MOCK_RESEARCH, mockText(MOCK_DISCOVERY)] },
        { content: [...MOCK_RESEARCH, mockText(MOCK_FINDINGS)] },
        { content: [mockText(mockAnswer())] },
        // The example has no validation steps, which uses up the correction.
        { content: [mockText(mockAnswer())] },
      ];
}
