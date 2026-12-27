import { z } from "zod";
import { reviewProblems } from "../reliability";
import { decideGate, type Discovery, type GateDecision } from "../gate";
import type { GuideDraft } from "../schema";
import {
  findContradictions,
  findMissingInstructions,
  findUnseenSources,
  listSeenUrls,
  normalizeUrl,
} from "./check";
import { type ComposioFacts, selectFacts } from "./composio";
import { describeTypes } from "./format";
import { readOutput, researchOutputSchema } from "./output";
import { applyPatch, findFailedParts, patchSchema } from "./patch";
import { type Known, repairAnswer } from "./repair";
import {
  writeConsolidatePrompt,
  writeCorrectionPrompt,
  writeIdentifyPrompt,
  writeInvestigatePrompt,
  writePatchPrompt,
  type WebAccess,
} from "./prompts";
import {
  type Answer,
  type Failure,
  type Gather,
  type GatherRequest,
  GUIDE_LIMITS,
  type Page,
  type Question,
  type RequestLimits,
} from "./researcher";

// The staged research workflow: identify the app, collect the facts, write the
// guide. This file decides what runs next. The model only answers each request.

const text = z.string().trim().min(1);

const discoverySchema = z.strictObject({
  identity: z.strictObject({
    status: z.enum(["confirmed", "ambiguous", "unresolved"]),
    name: text.nullable(),
    domain: text.nullable(),
    candidates: z.array(z.strictObject({ name: text, domain: text })),
  }),
  oauth: z.strictObject({
    status: z.enum(["supported", "unsupported", "uncertain"]),
    explanation: text,
    sourceUrls: z.array(z.string()),
    alternative: text.nullable(),
  }),
  documentation: z.array(z.strictObject({ title: text, url: z.string() })),
});

const findingsSchema = z.strictObject({
  capabilities: z
    .array(
      z.strictObject({
        label: text,
        scopes: z.array(
          z.strictObject({ id: text, heldBy: z.enum(["user", "bot", "app"]) }),
        ),
        composioAction: text.nullable(),
        providerEndpoint: text.nullable(),
        restrictions: z.array(text),
        managedApp: z.strictObject({
          coverage: z.enum(["covered", "not-covered", "uncertain"]),
          reason: text,
        }),
        sourceUrls: z.array(z.string()),
      }),
    )
    .min(1),
  findings: z.array(
    z.strictObject({
      topic: z.enum([
        "registration",
        "prerequisites",
        "approval",
        "waiting-time",
        "managed-route",
        "validation",
        "blocker",
      ]),
      audiences: z.array(z.enum(["personal", "internal", "external"])),
      statement: text,
      certainty: z.enum(["documented", "uncertain"]),
      sourceUrls: z.array(z.string()),
    }),
  ),
  gaps: z.array(text),
});

export const STAGES = ["identify", "investigate", "consolidate"] as const;
export type Stage = (typeof STAGES)[number];

export type Progress =
  | import("./researcher").Activity
  | { type: "stage"; stage: Stage }
  | { type: "page"; page: Page }
  | { type: "identified"; name: string; domain: string }
  /** The gate let the investigation continue. */
  | {
      type: "confirmed";
      maySkipRegistration: boolean;
      composioLimitation: Extract<
        GateDecision,
        { action: "continue" }
      >["composioLimitation"];
      /** Pages that confirm OAuth, for a visitor whose guide cannot be finished. */
      sourceUrls: string[];
    }
  /** What the second execution found, before a guide exists. */
  | {
      type: "notes";
      capabilities: { label: string; scopes: string[] }[];
      gaps: string[];
    }
  | { type: "retry"; stage: Stage };

export type StopDecision = Exclude<
  GateDecision,
  { action: "continue" | "retry" }
>;

export type Investigation<Reply extends Answer = Answer> = {
  replies: Reply[];
  /** The answer in the frozen output format, as the evaluation grades it. */
  answer: string | null;
  result:
    | {
        outcome: "guide";
        draft: GuideDraft;
        /** What the one correction could not solve. */
        problems: string[];
        pages: Page[];
        facts: ComposioFacts;
      }
    | { outcome: "stopped"; decision: StopDecision; explanation: string }
    /** We already have a guide for the app that the input turned out to be. */
    | { outcome: "existing"; id: string }
    | { outcome: "failed"; reason: Failure | "unusable" };
};

type Dependencies<Reply extends Answer> = {
  /** Only the live product uses this index. No excerpts enter the run record. */
  evidence?: Map<string,string>;
  ask: (question: Question, onPage: (page: Page) => void) => Promise<Reply>;
  /**
   * Searches before a question, for a model without web access. Then only the
   * pages that were really opened count as evidence, at every point.
   */
  gather?: Gather;
  readFacts: (names: string[]) => Promise<ComposioFacts>;
  /**
   * What still keeps a draft from being published, after everything that code
   * can repair. Only these problems are worth a correction. Without it, every
   * flaw counts, as the evaluation needs it.
   */
  review?: (draft: {
    draft: GuideDraft;
    app: { name: string; domain: string };
    pages: Page[];
    facts: ComposioFacts;
  }) => string[];
  findExisting?: (app: { name: string; domain: string }) => string | null;
  onProgress?: (progress: Progress) => void;
  today: string;
};

/** Shares of the limits for a whole guide. The rest goes to execution 2. */
export const IDENTIFY_LIMITS: RequestLimits = {
  maxSearches: 3,
  maxPageReads: 3,
  maxOutputTokens: 16_000,
};

export async function investigate<Reply extends Answer>(
  app: string,
  {
    ask,
    gather,
    evidence: index,
    readFacts,
    review,
    findExisting,
    onProgress = () => {},
    today,
  }: Dependencies<Reply>,
): Promise<Investigation<Reply>> {
  const replies: Reply[] = [];
  const pages: Page[] = [];
  /** One correction for everything. Once spent, it stays spent. */
  let canRetry = true;

  const finish = (
    result: Investigation["result"],
    answer: string | null = null,
  ): Investigation<Reply> => ({ replies, answer, result });

  const onPage = (page: Page) => onProgress({ type: "page", page });

  const send = async (prompt: string, format: z.ZodType, limits: RequestLimits) => {
    const reply = await ask({ prompt, format, limits }, onPage);
    replies.push(reply);
    pages.push(...reply.pages);
    return reply;
  };

  /** Hosts from the search, to check an address that the model gives. */
  const hosts = new Set<string>();
  let missedEvidence = false;
  /** How the model gets at the web: with its own tools, or with our evidence. */
  const openWeb = async (
    request: GatherRequest,
    tools: RequestLimits,
  ): Promise<WebAccess | { failure: Failure }> => {
    if (!gather) return tools;
    const { evidence, pages: found, failure, excerpts, isIncomplete = false } = await gather(request, onPage);
    missedEvidence = isIncomplete;
    if (failure) return { failure };
    if(index && excerpts)for(const [url,text] of excerpts)index.set(url,text);
    pages.push(...found.filter(({ via }) => via === "read"));
    for (const { url } of found) hosts.add(new URL(url).hostname);
    return { evidence };
  };

  /** What is left of a limit for the whole guide. */
  const getRemaining = () => ({
    maxSearches: Math.max(0, GUIDE_LIMITS.maxSearches - sum("searches")),
    maxPageReads: Math.max(0, GUIDE_LIMITS.maxPageReads - sum("pageReads")),
  });
  const sum = (key: "searches" | "pageReads") =>
    replies.reduce((total, { usage }) => total + usage[key], 0);

  /**
   * Asks once, and once more if the answer cannot be used and the correction
   * is still available. `read` returns the problems that it finds.
   */
  const askChecked = async <Value>(
    stage: Stage,
    prompt: string,
    format: z.ZodType,
    limits: RequestLimits,
    read: (text: string) => { value: Value | null; problems: string[] },
    /** Corrects parts of the answer. Null if only a new answer can help. */
    patch?: (text: string, problems: string[]) => {
      prompt: string;
      apply: (patch: string) => string | null;
    } | null,
  ) => {
    const first = await send(prompt, format, limits);
    const checked = first.text === null ? null : read(first.text);
    if (checked?.value && checked.problems.length === 0) {
      return { ...checked, reply: first };
    }
    const isUsable = !first.failure || canRepeat(first.failure);
    if (!canRetry || !isUsable) {
      return { value: null, problems: [], ...checked, reply: first };
    }
    canRetry = false;
    onProgress({ type: "retry", stage });
    // An answer with problems is corrected without searching again. If there
    // is no answer at all, the same request runs with what the limits allow.
    const partial =
      first.text !== null && checked ? patch?.(first.text, checked.problems) : null;
    if (partial) {
      const reply = await send(partial.prompt, patchSchema, {
        ...limits,
        maxOutputTokens: Math.min(limits.maxOutputTokens, 12_000),
        maxSearches: 0,
        maxPageReads: 0,
      });
      const text = reply.text && partial.apply(reply.text);
      const rechecked = text ? read(text) : null;
      return rechecked?.value &&
        (!checked?.value || rechecked.problems.length <= checked.problems.length)
        ? { ...rechecked, reply: { ...reply, text } }
        : checked?.value
          ? { ...checked, reply: first }
          : { value: null, problems: rechecked?.problems ?? [], reply };
    }
    const second =
      first.text === null || !checked
        ? await send(prompt, format, {
            maxOutputTokens: limits.maxOutputTokens,
            maxSearches: Math.min(limits.maxSearches, getRemaining().maxSearches),
            maxPageReads: Math.min(
              limits.maxPageReads,
              getRemaining().maxPageReads,
            ),
          })
        : await send(
            writeCorrectionPrompt(prompt, first.text, checked.problems),
            format,
            { ...limits, maxSearches: 0, maxPageReads: 0 },
          );
    const rechecked = second.text === null ? null : read(second.text);
    // A correction that made things worse does not replace the first answer.
    return rechecked?.value && (!checked?.value || rechecked.problems.length<=checked.problems.length)
      ? { ...rechecked, reply: second }
      : checked?.value
        ? { ...checked, reply: first }
        : { value: null, problems: rechecked?.problems ?? [], reply: second };
  };

  /** The evaluation compares workflows on the same facts, so it gets all of them. */
  const describeFacts = (from: ComposioFacts, include: Parameters<typeof selectFacts>[1]) =>
    review ? selectFacts(from, include) : from.text;

  // Execution 1: identify the app, then apply the gate.
  onProgress({ type: "stage", stage: "identify" });
  let facts = await readFacts([app, getFirstLabel(app)]);
  let earlier: string | null = null;
  let found: z.infer<typeof discoverySchema>;
  let discovery: Discovery;
  let decision: GateDecision;
  while (true) {
    const limits = IDENTIFY_LIMITS;
    const web = await openWeb(
      { stage: "identify", app, isRepeated: earlier !== null },
      limits,
    );
    if ("failure" in web) return finish({ outcome: "failed", reason: web.failure });
    const { value, reply } = await askChecked(
      "identify",
      writeIdentifyPrompt(
        { app, facts: describeFacts(facts, { actions: "none", notes: false }), earlier },
        web,
      ),
      discoverySchema,
      limits,
      (json) => readJson(json, discoverySchema),
    );
    if (!value) return finish(explainFailure(reply));
    found = value;
    if (gather) dropUnprovenIdentity(found, app, hosts);

    const { name, domain, status } = found.identity;
    if (status === "confirmed" && name && domain) {
      const official = cleanDomain(domain);
      const existing = findExisting?.({ name, domain: official });
      if (existing) return finish({ outcome: "existing", id: existing });
      onProgress({ type: "identified", name, domain: official });
      // The first reading already found the toolkit with exactly this name.
      const isSame =
        facts.slug !== null && toKey(facts.slug) === toKey(name) && facts.toolkit === "available";
      if (!isSame) facts = await readFacts([name, app, getFirstLabel(official)]);
    }
    discovery = toDiscovery(found, facts, pages, gather !== undefined);
    // The page that proves OAuth could be the one that did not open.
    if (missedEvidence && discovery.oauth.status === "unsupported") discovery.oauth.status = "uncertain";
    decision = decideGate(discovery, canRetry);
    if (decision.action !== "retry") break;
    canRetry = false;
    onProgress({ type: "retry", stage: "identify" });
    earlier = JSON.stringify(found);
  }

  if (decision.action !== "continue") {
    const { explanation } = found.oauth;
    return finish(
      { outcome: "stopped", decision, explanation },
      JSON.stringify({
        outcome: OUTCOMES[
          decision.action === "stop" ? decision.reason : "choose-app"
        ],
        explanation,
        guide: null,
      }),
    );
  }
  onProgress({
    type: "confirmed",
    maySkipRegistration: decision.maySkipRegistration,
    composioLimitation: decision.composioLimitation,
    sourceUrls: discovery.oauth.sourceUrls,
  });

  const identity = {
    // The gate only continues with a confirmed identity.
    app: found.identity.name ?? app,
    domain: cleanDomain(found.identity.domain ?? ""),
    discovery: JSON.stringify(found),
    facts: describeFacts(facts, { actions: "all", notes: true }),
  };

  // Execution 2: capabilities, setup and approvals for all three audiences.
  onProgress({ type: "stage", stage: "investigate" });
  const remaining = {
    ...getRemaining(),
    maxOutputTokens: GUIDE_LIMITS.maxOutputTokens,
  };
  const web = await openWeb(
    {
      stage: "investigate",
      name: identity.app,
      domain: identity.domain,
      suggestedUrls: [
        ...found.documentation.map(({ url }) => url),
        ...found.oauth.sourceUrls,
      ],
    },
    remaining,
  );
  if ("failure" in web) return finish({ outcome: "failed", reason: web.failure });
  const { value: notes, reply: notesReply } = await askChecked(
    "investigate",
    writeInvestigatePrompt(identity, web),
    findingsSchema,
    remaining,
    (json) => readJson(json, findingsSchema),
  );
  if (!notes) return finish(explainFailure(notesReply));
  onProgress({
    type: "notes",
    capabilities: notes.capabilities
      .slice(0, 3)
      .map(({ label, scopes }) => ({ label, scopes: scopes.map(({ id }) => id) })),
    gaps: notes.gaps.slice(0, 5),
  });

  // Execution 3: write the guide from the notes, without any web access.
  onProgress({ type: "stage", stage: "consolidate" });
  const seen = listSeenUrls(pages, facts);
  const findings = JSON.stringify(notes);
  const chosenFacts = describeFacts(facts, {
    actions: notes.capabilities.flatMap(({ composioAction }) => composioAction ?? []),
    notes: true,
  });
  const known: Known = {
    name: identity.app,
    domain: identity.domain,
    facts,
    oauthSourceUrls: discovery.oauth.sourceUrls,
    capabilities: notes.capabilities,
    openedUrls: pages.filter(({ via }) => via === "read").map(({ url }) => url),
  };
  const repair = (json: string) => (review ? repairAnswer(json, known) : json);
  const { value: draft, problems, reply } = await askChecked(
    "consolidate",
    writeConsolidatePrompt({
      ...identity,
      facts: chosenFacts,
      findings,
      pages: listPages(pages, facts),
    }),
    researchOutputSchema,
    {
      maxSearches: 0,
      maxPageReads: 0,
      maxOutputTokens: GUIDE_LIMITS.maxOutputTokens,
    },
    (json) => {
      const output = readOutput(repair(json), today);
      if (output.outcome === "invalid") {
        return { value: null, problems: output.problems };
      }
      if (output.outcome === "stopped") {
        return {
          value: null,
          problems: [
            'outcome: OAuth is already confirmed, so return "guide" and describe any gaps in it',
          ],
        };
      }
      if (review) {
        const app = { name: known.name, domain: known.domain };
        const { draft } = output;
        return { value: draft, problems: review({ draft, app, pages, facts }) };
      }
      return {
        value: output.draft,
        problems: [
          ...output.problems,
          ...findContradictions(output.draft, facts),
          ...findMissingInstructions(output.draft),
          ...(index ? reviewProblems(output.draft,index) : []),
          ...findUnseenSources(output.draft, seen).map(
            ({ url }) => `sources: ${url} is not in the list of pages`,
          ),
        ],
      };
    },
    review &&
      ((json, found) => {
        const answer = repair(json);
        const parts = findFailedParts(answer, found);
        if (!parts) return null;
        const { capabilities, sources } = JSON.parse(answer).guide;
        const listIds = (items: { id: string }[]) => (items ?? []).map(({ id }) => id);
        return {
          prompt: writePatchPrompt({
            app: identity.app,
            findings,
            facts: chosenFacts,
            parts,
            problems: found.slice(0, 20),
            capabilities: listIds(capabilities),
            sources: listIds(sources),
            // The answer to this prompt has a format of its own.
            types: describeTypes(researchOutputSchema).replace("type Answer =", "type GuideAnswer ="),
          }),
          apply: (patch) => applyPatch(answer, patch),
        };
      }),
  );
  if (!draft) return finish(explainFailure(reply), reply.text);
  return finish(
    { outcome: "guide", draft, problems, pages, facts },
    reply.text,
  );
}

const OUTCOMES = {
  "choose-app": "ambiguous",
  "app-not-found": "not-found",
  "oauth-unsupported": "oauth-unsupported",
  "oauth-unknown": "oauth-unknown",
} as const;

/** Repeating helps against a bad answer, not against a missing connection. */
function canRepeat(failure: Failure): boolean {
  return failure === "schema-not-met" || failure === "cut-short";
}

function explainFailure(reply: Answer): Investigation["result"] {
  return { outcome: "failed", reason: reply.failure ?? "unusable" };
}

function readJson<Output>(json: string, schema: z.ZodType<Output>) {
  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch {
    return { value: null, problems: ["The answer is not valid JSON"] };
  }
  const parsed = schema.safeParse(input);
  return parsed.success
    ? { value: parsed.data, problems: [] }
    : {
        value: null,
        problems: parsed.error.issues.map(
          ({ path, message }) => `${path.join(".")}: ${message}`,
        ),
      };
}

/**
 * A model without web access may know an app from memory. Its address only
 * counts if the search found it too, or if the developer typed it.
 */
function dropUnprovenIdentity(
  { identity }: z.infer<typeof discoverySchema>,
  app: string,
  hosts: Set<string>,
) {
  const isFound = (value: string | null) => {
    const domain = cleanDomain(value ?? "");
    return (
      domain !== "" &&
      [app, ...hosts].some((host) => host === domain || host.endsWith(`.${domain}`))
    );
  };
  if (identity.status === "confirmed" && !isFound(identity.domain)) {
    identity.status = "unresolved";
  }
  identity.candidates = identity.candidates.filter(({ domain }) => isFound(domain));
}

/**
 * The gate gets OAuth sources that were really seen, and Composio's facts. If
 * the evidence came from us, "unsupported" also needs a page of the provider.
 */
function toDiscovery(
  { identity, oauth }: z.infer<typeof discoverySchema>,
  facts: ComposioFacts,
  pages: Page[],
  isGathered: boolean,
): Discovery {
  const seen = listSeenUrls(pages, facts);
  const { name, domain, candidates } = identity;
  const official = cleanDomain(domain ?? "");
  const choices = candidates
    .map((item) => ({ name: item.name, domain: cleanDomain(item.domain) }))
    .filter((item) => item.domain !== "");
  const isOfficial = (url: string) =>
    URL.canParse(url) && `.${new URL(url).hostname}`.endsWith(`.${official}`);
  return {
    identity:
      identity.status === "confirmed" && name && official
        ? { status: "confirmed", name, domain: official }
        : identity.status === "ambiguous" && choices.length > 1
          ? { status: "ambiguous", candidates: choices.slice(0, 5) }
          : { status: "unresolved" },
    oauth: {
      status: oauth.status,
      sourceUrls: oauth.sourceUrls.filter(
        (url) =>
          seen.has(normalizeUrl(url)) &&
          (!isGathered || oauth.status !== "unsupported" || isOfficial(url)),
      ),
      alternative: oauth.alternative,
    },
    toolkit: facts.toolkit,
    managedOAuth: facts.managedOAuth,
  };
}

/** "https://www.example.com/x" becomes "example.com". Empty if unusable. */
function cleanDomain(value: string): string {
  const address = value.includes("://") ? value : `https://${value}`;
  if (!URL.canParse(address)) return "";
  const host = new URL(address).hostname.replace(/^www\./, "");
  return /^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(host) ? host : "";
}

const toKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The part of a website that is most often the name of the app. */
function getFirstLabel(app: string): string {
  return app.replace(/^www\./, "").split(".")[0];
}

function listPages(pages: Page[], facts: ComposioFacts): string {
  const titles = new Map(pages.map(({ url, title }) => [url, title]));
  for (const url of facts.sourceUrls) titles.set(url, "Composio documentation");
  return [...titles].map(([url, title]) => `- ${url} (${title})`).join("\n");
}
