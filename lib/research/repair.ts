import type { z } from "zod";
import { normalizeUrl } from "./check";
import type { ComposioFacts } from "./composio";
import { researchOutputSchema } from "./output";

// Repairs an answer in code before anybody spends a request on a correction.
// It fixes slips in the format, fills in what the application already knows and
// lowers what is not supported. It never adds a claim about a provider.
//
// Labels for hands-on attempts are left alone on purpose. They still block.

export type Known = {
  name: string;
  domain: string;
  facts: ComposioFacts;
  /** The opened pages that confirmed OAuth in the first execution. */
  oauthSourceUrls: string[];
  capabilities: {
    label: string;
    scopes: { id: string; heldBy: string }[];
    composioAction: string | null;
    managedApp: { coverage: string };
    sourceUrls: string[];
  }[];
  /** Addresses of all pages that were opened. */
  openedUrls: string[];
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const words = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
const simplify = (value: unknown) =>
  String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const isHttps = (value: unknown): value is string =>
  typeof value === "string" && URL.canParse(value) && value.startsWith("https://");

/** Nobody has tried anything during research, so such a label must block. */
const ATTEMPTS = ["tested", "observed", "inferred"];
const claimsAttempt = (evidence: unknown) =>
  isObject(evidence) && ATTEMPTS.includes(String(evidence.label));

const OPEN = ["unknown", "uncertain"];
const NEVER_EMPTY = ["scopes", "conflicts", "exceptions", "capabilities"];

/** Returns the text unchanged if it holds no JSON object. */
export function repairAnswer(text: string, known: Known): string {
  const answer = readObject(text);
  if (!answer) return text;
  const guide = answer.guide;
  if (isObject(guide)) {
    restoreScopes(guide, known);
    repairShape(guide);
    fillKnown(guide, known);
    lowerDecisions(guide, known);
  }
  completeFields(answer, researchOutputSchema);
  return JSON.stringify(answer);
}

function readObject(text: string): Json | null {
  const inner = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  for (const part of [text, inner, quoteNames(inner)]) {
    try {
      const value: unknown = JSON.parse(part);
      if (isObject(value)) return value;
    } catch {}
  }
  return null;
}

/** Adds a quote that is missing around the name of a field: {name":1} or {name:1}. */
function quoteNames(json: string): string {
  // A complete string is matched first, so nothing inside of it is changed.
  return json.replace(
    /"(?:[^"\\]|\\.)*"|([{,]\s*)([A-Za-z_]\w*)"?(?=\s*:)/g,
    (match, before?: string, name?: string) => (name ? `${before}"${name}"` : match),
  );
}

function toId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || value;
}

/** The notes and the guide use different words for the same thing. */
function restoreScopes(guide: Json, { capabilities }: Known) {
  for (const item of list(guide.capabilities)) {
    // Without a list, "no permission needed" would be a guess.
    if (!Array.isArray(item.scopes)) item.scopes = findNote(capabilities, item)?.scopes;
    if (!Array.isArray(item.scopes)) continue;
    item.scopes = item.scopes.map((scope) =>
      isObject(scope) && "heldBy" in scope
        ? { id: scope.id, identity: scope.identity ?? scope.heldBy }
        : scope,
    );
  }
}

const CONNECTS = /\bconnect|\bconsent|\bauthori[sz]e/i;
const DECIDED_BY_ADMIN = /\b(?:admin\w*|owner|manager)\b/i;
const SUBMITS = /\b(?:submi\w+|review|apply|verif\w+)\b/i;

/** Everything that has one obvious meaning although the format is not met. */
function repairShape(guide: Json) {
  const visit = (value: unknown, field = "") => {
    if (Array.isArray(value)) return value.forEach((item) => visit(item, field));
    if (!isObject(value)) return;
    // The ID of a scope is the provider's own name for it.
    if (typeof value.id === "string" && field !== "scopes") value.id = toId(value.id);
    for (const key of ["refs", "capabilities"]) {
      const items = value[key];
      if (Array.isArray(items) && items.every((item) => typeof item === "string")) {
        value[key] = [...new Set(items.map(toId))];
      }
    }
    if ("basis" in value && "min" in value) repairTime(value);
    for (const [key, child] of Object.entries(value)) visit(child, key);
  };
  visit(guide);

  guide.sources = list(guide.sources).filter(({ url }) => isHttps(url));
  if (isObject(guide.app)) {
    guide.app.developerLinks = list(guide.app.developerLinks).filter(({ url }) => isHttps(url));
  }
  for (const step of list(guide.steps)) {
    if (!isObject(step.location)) step.location = { label: null, url: null };
    const location = step.location as Json;
    if (!isHttps(location.url)) location.url = null;
    if (typeof location.label !== "string" || !location.label.trim()) {
      location.label = step.title;
    }
    const text = `${step.title} ${step.action}`;
    if (isObject(step.approval) && step.phase !== "approval") {
      // Only the user's own consent is no approval by somebody else.
      const isConsent = step.approval.kind === "workspace-consent" && !DECIDED_BY_ADMIN.test(`${text} ${step.approval.reviewer}`);
      if (!isConsent || SUBMITS.test(text) || /\bapprov/i.test(text)) step.phase = "approval";
      else step.approval = null;
    } else if (step.phase === "approval" && !isObject(step.approval) && CONNECTS.test(text) && !SUBMITS.test(text) && !DECIDED_BY_ADMIN.test(text)) {
      // Giving consent needs no reviewer. Any other approval has to name one.
      step.phase = "setup";
      step.approval = null;
    }
  }
}

function repairTime(time: Json) {
  const { min, max, label } = time;
  const isReversed = typeof min === "number" && typeof max === "number" && max < min;
  if (label === "unknown" || label === "uncertain" || isReversed || typeof min !== "number") {
    Object.assign(time, { min: 0, max: null, label: "unknown" });
  }
}

/** What code has read itself is not a question for a model. */
function fillKnown(
  guide: Json,
  { name, domain, facts, oauthSourceUrls, capabilities, openedUrls }: Known,
) {
  const sources = guide.sources as Json[];
  const findSource = (url: string, title: string) => {
    const { hostname } = new URL(url);
    const publisher = isOnDomain(url, domain)
      ? "provider"
      : `.${hostname}`.endsWith(".composio.dev")
        ? "composio"
        : "other";
    const found = sources.find((item) => normalizeUrl(String(item.url)) === normalizeUrl(url));
    if (found) return String(found.id);
    let id = toId(title);
    while (sources.some((item) => item.id === id)) id += "-page";
    sources.push({ id, title, url, publisher });
    return id;
  };

  if (isObject(guide.app)) {
    const domains = words(guide.app.domains).filter((item) => item.endsWith(`.${domain}`));
    Object.assign(guide.app, { name, domains: [domain, ...domains] });
    const { oauth } = guide.app;
    // Doubts from the later research stay. Only a missing source is filled in.
    if (
      isObject(oauth) &&
      isObject(oauth.evidence) &&
      oauth.evidence.label === "documented" &&
      oauthSourceUrls.length > 0
    ) {
      // The gate has confirmed this with a page that was opened.
      oauth.evidence = {
        label: "documented",
        refs: oauthSourceUrls
          .slice(0, 2)
          .map((url, index) => findSource(url, `oauth-documentation-${index + 1}`)),
      };
    }
  }

  if (isObject(guide.composio)) {
    const refs = facts.sourceUrls
      .slice(-1)
      .map((url) => findSource(url, "composio-toolkit"));
    const evidence = (status: string) => ({
      label: status === "uncertain" || refs.length === 0 ? "uncertain" : "documented",
      refs,
    });
    const { toolkit, managedOAuth } = guide.composio;
    if (!isObject(toolkit) || !claimsAttempt(toolkit.evidence)) {
      guide.composio.toolkit = {
        status: facts.toolkit,
        slug: facts.slug,
        evidence: evidence(facts.toolkit),
      };
    }
    if (!isObject(managedOAuth) || !claimsAttempt(managedOAuth.evidence)) {
      guide.composio.managedOAuth = {
        status: facts.managedOAuth,
        evidence: evidence(facts.managedOAuth),
      };
    }
  }

  // The notes named the pages behind the permissions. A guide that forgets them
  // would lose the permission, although its evidence was opened.
  const opened = new Set(openedUrls.map(normalizeUrl));
  for (const item of list(guide.capabilities)) {
    const note = findNote(capabilities, item);
    const own = list(item.coverage).find(({ route }) => route === "own-app");
    if (!note || !isObject(own?.reason) || !isObject(own.reason.evidence)) continue;
    const { evidence } = own.reason;
    const added = note.sourceUrls
      .filter((url) => opened.has(normalizeUrl(url)) && isOnDomain(url, domain))
      .slice(0, 2)
      .map((url) => findSource(url, `${name} permissions`));
    evidence.refs = [...new Set([...words(evidence.refs), ...added])];
  }

  if (facts.managedOAuth === "unavailable") {
    const isOther = ({ route }: Json) => route !== "managed";
    guide.scenarios = list(guide.scenarios).filter(isOther);
    guide.conflicts = list(guide.conflicts).filter(isOther);
    for (const capability of list(guide.capabilities)) {
      capability.coverage = list(capability.coverage).filter(isOther);
    }
    for (const key of ["steps", "prerequisites", "blockers"]) {
      guide[key] = list(guide[key]).filter(({ appliesTo }) => {
        if (!isObject(appliesTo)) return true;
        appliesTo.routes = words(appliesTo.routes).filter((route) => route !== "managed");
        return (appliesTo.routes as string[]).length > 0;
      });
    }
  }

  // A claim that loses its only source is marked as uncertain when publishing.
  const ids = new Set(sources.map(({ id }) => id));
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isObject(value)) return;
    if (Array.isArray(value.refs)) value.refs = value.refs.filter((ref) => ids.has(ref));
    Object.values(value).forEach(visit);
  };
  visit(guide);
}

function isOnDomain(url: string, domain: string): boolean {
  return `.${new URL(url).hostname}`.endsWith(`.${domain}`);
}

/** The notes on a capability of the guide: the same tool, or the same name. */
function findNote(notes: Known["capabilities"], { action, label }: Json) {
  const tool = isObject(action) ? action.tool : null;
  return notes.find(
    (note) =>
      (tool && note.composioAction === tool) || simplify(note.label) === simplify(label),
  );
}

const ASK_PROVIDER =
  "Check in the provider's documentation who may register an app for your audience.";
const ASK_COMPOSIO =
  "Ask Composio's support whether its app is open to your audience, or try it with a test account first.";

/** Moves a decision towards "uncertain" where its own rules are not met. */
function lowerDecisions(guide: Json, { facts, capabilities }: Known) {
  const lower = (entry: Json, cause: string, nextStep: string) => {
    entry.status = "uncertain";
    entry.cause = cause;
    entry.nextStep ??= nextStep;
  };

  for (const item of list(guide.capabilities)) {
    const action = isObject(item.action) ? item.action : {};
    if (action.kind === "native" && facts.tools.length > 0) {
      const tool = facts.tools.find(
        (name) =>
          simplify(name) === simplify(action.tool) ||
          simplify(name) === simplify(`${facts.slug}${action.tool}`),
      );
      if (tool) action.tool = tool;
      else item.action = { kind: "unknown" };
    }
    const { kind, endpoint } = item.action as Json;
    const isKnown = kind === "native" || (kind === "proxy" && Boolean(endpoint));
    const note = findNote(capabilities, item);
    const name = String(item.label);

    const coverage = list(item.coverage);
    if (facts.managedOAuth !== "unavailable" && !coverage.some((c) => c.route === "managed")) {
      coverage.push({
        route: "managed",
        status: "uncertain",
        cause: "permission",
        reason: {
          text: "The research did not find out whether Composio's own app covers this.",
          evidence: { label: "uncertain", refs: [] },
        },
        nextStep: ASK_COMPOSIO,
      });
    }
    item.coverage = coverage;
    for (const entry of coverage) {
      if (entry.status === "covered" && !isKnown) {
        lower(entry, "missing-action", `Check in Composio's documentation which tool can do this: ${name}.`);
      }
      // The guide must not sound more certain than the notes it rests on.
      if (
        entry.route === "managed" &&
        entry.status === "covered" &&
        note?.managedApp.coverage !== "covered"
      ) {
        lower(
          entry,
          "permission",
          `Sign in with a test account on the managed route, and compare the access that was granted with what this needs: ${name}.`,
        );
        if (isObject(entry.reason) && isObject(entry.reason.evidence)) {
          entry.reason.text =
            "No page that was opened says that Composio's own app requests this permission.";
          entry.reason.evidence.label = "uncertain";
        }
      }
      if (entry.status === "not-covered" && (!entry.cause || entry.cause === "missing-action")) {
        lower(
          entry,
          "missing-action",
          `Look for the provider's endpoint for this action, and call it through Composio's proxy: ${name}.`,
        );
      }
      if (entry.status !== "covered") {
        entry.nextStep ??= `Check in the provider's documentation what this needs: ${name}.`;
      }
    }
  }

  for (const { route, eligibility } of list(guide.scenarios)) {
    if (!isObject(eligibility)) continue;
    const isManaged = route === "managed";
    if (isManaged && facts.managedOAuth === "uncertain" && eligibility.status === "eligible") {
      eligibility.status = "uncertain";
    }
    if (eligibility.status !== "eligible") {
      eligibility.nextStep ??= isManaged ? ASK_COMPOSIO : ASK_PROVIDER;
    }
  }

  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!isObject(value)) return;
    const { category, timeImpact } = value;
    if (
      String(category).endsWith("-approval") &&
      isObject(timeImpact) &&
      timeImpact.label === "estimated"
    ) {
      Object.assign(timeImpact, { min: 0, max: null, label: "unknown" });
    }
    Object.values(value).forEach(visit);
  };
  visit(guide);
}

/**
 * Removes unknown fields, and adds missing ones as null or an empty list if the
 * format allows that. A missing statement stays missing, so it is still found.
 */
function completeFields(answer: Json, schema: z.ZodType) {
  for (let round = 0; round < 4; round += 1) {
    const checked = schema.safeParse(answer);
    if (checked.success) return;
    let hasChanged = false;
    for (const issue of checked.error.issues) {
      const path = issue.path as (string | number)[];
      const parent = path.slice(0, -1).reduce<unknown>(
        (value, key) => (value as Json | undefined)?.[key],
        answer,
      );
      if (issue.code === "unrecognized_keys") {
        const target = path.reduce<unknown>((value, key) => (value as Json)?.[key], answer);
        if (!isObject(target)) continue;
        for (const key of issue.keys) delete target[key];
        hasChanged = true;
        continue;
      }
      const key = path.at(-1);
      if (key === undefined || !isObject(parent)) continue;
      const value = parent[key];
      // An empty list of these would be a statement: nothing is needed, nothing
      // is disputed, or it applies to everything.
      if (NEVER_EMPTY.includes(String(key)) && !Array.isArray(value)) continue;
      // A word outside the format may only become the least certain one.
      const open = issue.code === "invalid_value" && OPEN.find((word) => issue.values.includes(word));
      if (open && typeof value === "string" && !ATTEMPTS.includes(value)) {
        parent[key] = open;
        hasChanged = true;
        continue;
      }
      if (value === undefined || value === "") {
        parent[key] = issue.code === "invalid_type" && issue.expected === "array" ? [] : null;
        hasChanged = true;
      } else if (value === null && issue.code === "invalid_type" && issue.expected === "array") {
        parent[key] = [];
        hasChanged = true;
      }
    }
    if (!hasChanged) return;
  }
}
