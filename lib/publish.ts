import { finalizeGuide } from "./assessment";
import { reviewGenerated, unsafeInstruction, type EvidenceIndex } from "./reliability";
import {
  findContradictions,
  findMissingInstructions,
  findUnseenSources,
  listProvenance,
  normalizeUrl,
} from "./research/check";
import type { Page } from "./research/researcher";
import type { ComposioFacts } from "./research/composio";
import {
  type Audience,
  type Guide,
  type GuideDraft,
  guideDraftSchema,
  type Step,
} from "./schema";

// Decides whether a researched draft may be saved. It never adds a fact: it
// lowers what is not supported, marks what is missing, and blocks the rest.

type Input = {
  evidence?: EvidenceIndex;
  draft: GuideDraft;
  app: { id: string; name: string; domain: string };
  pages: Page[];
  facts: ComposioFacts;
};

export type PublishResult =
  | { isUsable: true; guide: Guide }
  | { isUsable: false; problems: string[] };

export function prepareGuide({ draft: original, app, pages, facts, evidence }: Input): PublishResult {
  const draft = structuredClone(original);
  // Identity decides where the guide is found, so the application sets it.
  draft.app.id = app.id;
  draft.app.name = app.name;
  draft.app.domains = [
    app.domain,
    ...draft.app.domains.filter((domain) => domain.endsWith(`.${app.domain}`)),
  ];

  const provenance = listProvenance(pages, facts);
  const unseen = findUnseenSources(draft, new Set(provenance.keys()));
  draft.sources = draft.sources.map((source) => ({
    ...source,
    via: provenance.get(normalizeUrl(source.url)),
  }));
  const open = openUnsupportedDecisions(draft, facts);
  const lowered = lowerUnsupportedClaims(draft, unseen.map(({ id }) => id));
  removeUnknownLinks(draft, unseen.map(({ url }) => url));
  replaceRedirectUris(draft, facts);
  // Checked first, so a step from the application never hides a missing one.
  const hasRegistration = !findMissingInstructions(draft).some((problem) =>
    problem.includes("setup step for own-app"),
  );
  addConnectionSteps(draft, facts);
  openProxyWithoutToolkit(draft, facts);
  if (evidence) raiseLimitsOnAi(draft, evidence);
  remindToCheckAccess(draft);

  const missing = findMissingInstructions(draft);
  const warnings = [
    ...draft.metadata.warnings,
    ...(lowered > 0
      ? [
          `${lowered} ${lowered === 1 ? "statement names" : "statements name"} no source, or a page that was never opened. We marked ${lowered === 1 ? "it" : "them"} as uncertain.`,
        ]
      : []),
    ...(open > 0
      ? [
          `${open === 1 ? "One permission, eligibility or approval statement has" : `${open} permission, eligibility or approval statements have`} no page behind ${open === 1 ? "it" : "them"} that was opened, so the guide shows ${open === 1 ? "it" : "them"} as not confirmed.`,
        ]
      : []),
    ...(missing.length > 0
      ? [
          "Some steps are missing for one of the routes. Check the provider's documentation before you rely on them.",
        ]
      : []),
  ];
  draft.metadata = {
    ...draft.metadata,
    // Nobody has reviewed it, whatever the draft says.
    origin: "generated",
    verification: "unverified",
    lastVerified: null,
    warnings,
    quality: warnings.length > 0 ? "partial" : "complete",
  };

  reviewGenerated(draft,evidence ?? new Map());
  const checked = guideDraftSchema.safeParse(draft);
  // Steps and sources were added or left out above. The correction works on the
  // original, so a problem has to name the place there.
  const locate = (path: PropertyKey[]) => {
    const [field, at, ...rest] = path;
    if ((field !== "steps" && field !== "sources") || typeof at !== "number") {
      return path.join(".");
    }
    const id = draft[field][at]?.id;
    const index = original[field].findIndex((item) => item.id === id);
    return [field, ...(index < 0 ? [] : [index, ...rest])].join(".");
  };
  const problems = [
    ...(checked.success
      ? []
      : checked.error.issues.map(
          ({ path, message }) => `${locate(path)}: ${message}`,
        )),
    ...findContradictions(draft, facts),
    // Without instructions for an own app, the guide misses its purpose.
    ...(hasRegistration ? [] : ["steps: at least one setup step for own-app is missing"]),
    ...(hasSecret(original) || hasSecret(draft) ? ["The guide contains something like a secret"] : []),
    ...(unsafeInstruction(draft) ? ["Unsafe credential delegation"] : []),
  ];
  return problems.length > 0
    ? { isUsable: false, problems }
    : { isUsable: true, guide: finalizeGuide(draft) };
}

/** Counts the claims that have no source or lost it, and marks them uncertain. */
function lowerUnsupportedClaims(draft: GuideDraft, unseenIds: string[]): number {
  const unseen = new Set(unseenIds);
  let count = 0;
  const visit = (value: unknown) => {
    if (value === null || typeof value !== "object") return;
    if ("refs" in value && "label" in value) {
      const claim = value as { refs: string[]; label: string };
      claim.refs = claim.refs.filter((ref) => !unseen.has(ref));
      if (claim.label === "documented" && claim.refs.length === 0) {
        count += 1;
        if ("basis" in claim) {
          Object.assign(claim, {
            min: 0,
            max: null,
            label: "unknown",
            basis: "We could not check the page that was given as the source.",
          });
        } else {
          claim.label = "uncertain";
        }
      }
    }
    Object.values(value).forEach(visit);
  };
  visit(draft);
  draft.sources = draft.sources.filter(({ id }) => !unseen.has(id));
  return count;
}

const UNCONFIRMED_TIME = {
  min: 0,
  max: null,
  label: "unknown" as const,
  basis: "No page that was opened confirms this.",
};

/**
 * Composio's page has to name every permission. A model easily concludes that
 * an app which exists also covers what is needed.
 */
function isNamedByComposio(scopes: { id: string }[], { parts }: ComposioFacts): boolean {
  // Facts without parts come from older records and from tests.
  if (!parts) return true;
  const notes = (parts.notes ?? "").toLowerCase();
  return scopes.length > 0 && scopes.every(({ id }) => hasWord(notes, id.toLowerCase()));
}

function hasWord(text: string, word: string): boolean {
  const isPart = (character: string) => /[a-z0-9_:.-]/.test(character);
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    const after = text.slice(at + word.length, at + word.length + 2);
    if (!isPart(text.charAt(at - 1)) && !/^(?:[a-z0-9_:-]|\.[a-z0-9])/.test(after)) return true;
  }
  return false;
}

/** A default list says what an app asks for, not what it may use. */
const RESTS_ON_DEFAULT = /\bdefaults?\b/i;

/**
 * Permissions, eligibility and approvals decide which route a developer takes.
 * They need a page that was opened: a search result alone settles nothing, and
 * neither does a claim that lost its source. This changes the status itself, so
 * the assessment, the recommendation and the stored guide all follow it.
 * Everything else in the guide stays. Returns how many decisions it opened.
 */
function openUnsupportedDecisions(
  draft: GuideDraft,
  facts: ComposioFacts,
): number {
  const opened = new Set(
    draft.sources
      .filter(({ via }) => via === "read" || via === "application")
      .map(({ id }) => id),
  );
  const composio = new Set(
    draft.sources
      .filter(({ url }) => `.${new URL(url).hostname}`.endsWith(".composio.dev"))
      .map(({ id }) => id),
  );
  const isSupported = ({ label, refs }: { label: string; refs: string[] }) =>
    label !== "uncertain" && label !== "unknown" && refs.some((ref) => opened.has(ref));
  let count = 0;

  for (const { label, scopes, action, coverage } of draft.capabilities) {
    const isActionKnown =
      action.kind !== "unknown" &&
      (isSupported(action.evidence) ||
        (action.kind === "native" && facts.tools.includes(action.tool)));
    for (const entry of coverage) {
      if (entry.status === "uncertain") continue;
      const isManaged = entry.route === "managed";
      const { refs } = entry.reason.evidence;
      const isConfirmed =
        isSupported(entry.reason.evidence) &&
        // Only Composio can say what its own app asks for.
        !(
          isManaged &&
          entry.status === "covered" &&
          !(refs.some((ref) => composio.has(ref)) && isNamedByComposio(scopes, facts))
        ) &&
        (entry.status !== "covered" || isActionKnown) &&
        !(isManaged && RESTS_ON_DEFAULT.test(entry.reason.text));
      if (isConfirmed) continue;
      count += 1;
      const names = scopes.map(({ id }) => id).join(", ") || "the permissions";
      Object.assign(entry, {
        status: "uncertain",
        cause: isActionKnown ? "permission" : "missing-action",
        nextStep: !isActionKnown
          ? `Check in Composio's documentation which tool can do this: ${label}.`
          : isManaged
            ? `Connect a test account through Composio's app, and check whether the access that was granted includes ${names}. You can also ask Composio's support.`
            : `Check in the provider's documentation whether an app of your own can ask for ${names}. Then try it with a test account.`,
      });
      if (isManaged && isActionKnown) {
        entry.reason.text =
          "Composio's documentation does not confirm that its own app requests every permission that this needs.";
      }
      entry.reason.evidence = {
        label: "uncertain",
        refs: entry.reason.evidence.refs,
      };
    }
  }

  for (const scenario of draft.scenarios) {
    const { route, audience, eligibility, facts: base, exceptions } = scenario;
    if (
      eligibility.status !== "uncertain" &&
      !isSupported(eligibility.reason.evidence)
    ) {
      count += 1;
      eligibility.status = "uncertain";
      eligibility.nextStep ??=
        route === "managed"
          ? "Ask Composio's support whether its app is open to your audience, or connect a test account first."
          : "Check in the provider's documentation who may register an app for your audience.";
      eligibility.reason.evidence = {
        label: "uncertain",
        refs: eligibility.reason.evidence.refs,
      };
    }
    for (const part of [base, ...exceptions.map((item) => item.facts)]) {
      for (const key of ["internalWaitDays", "externalWaitDays"] as const) {
        const wait = part[key];
        if (!wait || wait.label === "unknown" || isSupported(wait)) continue;
        // An own account has no administrator. That is our assumption.
        const isAssumed =
          key === "internalWaitDays" && audience === "personal" && wait.max === 0;
        if (isAssumed) {
          if (wait.label === "documented" && wait.refs.length === 0) {
            wait.label = "estimated";
            wait.basis = "This assumes an account of your own, so nobody else has to approve.";
          }
          continue;
        }
        count += 1;
        // "No approval" needs a source just as much as a waiting time.
        if (wait.max === 0) part.approval = "unknown";
        part[key] = { ...UNCONFIRMED_TIME, refs: wait.refs };
      }
      const blocker = part.primaryBlocker;
      if (
        blocker?.category.endsWith("-approval") &&
        blocker.timeImpact.label !== "unknown" &&
        !isSupported(blocker.timeImpact)
      ) {
        Object.assign(blocker.timeImpact, UNCONFIRMED_TIME);
      }
    }
  }
  return count;
}

/**
 * A page that the agent read could try to place a link of its own. Steps may
 * only lead to the app's own site, to Composio or to a source we list.
 */
function removeUnknownLinks(draft: GuideDraft, unseenUrls: string[]) {
  const hosts = [
    ...draft.app.domains,
    "composio.dev",
    ...draft.sources
      .filter(({ publisher }) => publisher === "provider")
      .map(({ url }) => new URL(url).hostname),
  ];
  const isKnown = (url: string) => {
    const { hostname } = new URL(url);
    return (
      !unseenUrls.includes(url) &&
      hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`))
    );
  };
  for (const { location } of draft.steps) {
    if (location.url && !isKnown(location.url)) location.url = null;
  }
  draft.app.developerLinks = draft.app.developerLinks.filter(({ url }) =>
    isKnown(url),
  );
}

const COMPOSIO_CALLBACK = /(?:(?:the |your )?(?:exact )?(?:authorized )?(?:redirect|callback) ur[il]s?(?: exactly as| as|:)? )?`?https:\/\/[a-z.]*composio\.dev\/api\/[^\s`"')]*?`?(?=[.,;)]*(?:\s|$))/gi;

const OWN_REDIRECT_URI = "the exact redirect URI from your own Composio configuration";
/** The name of a field alone does not say where the address comes from. */
const NAMES_OWN_REDIRECT = /\b(?:redirect|callback)\b[^.]*\bcomposio\b|\bcomposio\b[^.]*\b(?:redirect|callback)\b/i;
const LOCAL_ADDRESS = "`?https?:\\/\\/(?:localhost|127\\.0\\.0\\.1)(?::\\d+)?(?:\\/[^\\s`\"'),;]*)?`?";
const LOCAL_REDIRECT = new RegExp(`${LOCAL_ADDRESS}(?:(?:,| or| and|, or) ${LOCAL_ADDRESS})*`, "gi");
const REGISTERS = /\b(?:regist|creat|add|new)\w*\b[\s\S]{0,60}\b(?:apps?|applications?|integrations?|clients?)\b/i;

/** An address in the documentation can differ from the developer's own one. */
function replaceRedirectUris(draft: GuideDraft, facts: ComposioFacts) {
  const usesComposio = facts.toolkit === "available";
  for (const step of draft.steps) {
    // Tutorials register a local address. Composio could never receive the answer there.
    if (usesComposio && step.phase !== "validation" && step.appliesTo.routes.includes("own-app")) {
      step.action = step.action.replace(LOCAL_REDIRECT, OWN_REDIRECT_URI);
      step.check = step.check?.replace(LOCAL_REDIRECT, OWN_REDIRECT_URI) ?? null;
      step.expectedResult = step.expectedResult.replace(LOCAL_REDIRECT, OWN_REDIRECT_URI);
    }
    for (const key of ["action", "expectedResult", "ifItFails", "check", "agentPrepares"] as const) {
      const text = step[key];
      if (text) {
        step[key] = text.replace(COMPOSIO_CALLBACK, OWN_REDIRECT_URI);
      }
    }
  }
  if (!usesComposio) return;
  const setup = draft.steps.filter(
    ({ phase, appliesTo }) => phase === "setup" && appliesTo.routes.includes("own-app"),
  );
  const registration = setup.find(({ title, action }) => REGISTERS.test(`${title} ${action}`));
  if (registration && !setup.some(({ action }) => NAMES_OWN_REDIRECT.test(action))) {
    registration.action += ` For the redirect or callback address, copy ${OWN_REDIRECT_URI}.`;
  }
}

/**
 * The proxy sends requests through an account that is connected with a toolkit.
 * Without a toolkit, nothing that we read shows that this route works.
 */
function openProxyWithoutToolkit(draft: GuideDraft, facts: ComposioFacts) {
  if (facts.toolkit !== "missing") return;
  for (const { action, coverage } of draft.capabilities) {
    if (action.kind === "native") continue;
    for (const entry of coverage) {
      if (entry.status !== "covered") continue;
      Object.assign(entry, {
        status: "uncertain",
        cause: "missing-action",
        nextStep:
          "Ask Composio whether you can connect this app without a listed toolkit. If not, call the provider's API with your own OAuth client.",
      });
      entry.reason.text =
        "Composio lists no toolkit for this app, and its proxy works through a connected toolkit.";
      entry.reason.evidence = { label: "uncertain", refs: draft.composio.toolkit.evidence.refs };
    }
  }
}

const FORBIDS = /\b(?:prohibit\w*|forbid\w*|may not|must not|(?:is|are) not (?:permitted|allowed)|(?:will not|won['’]t|cannot|can not) be approved)\b/i;
const USES_AI = /\b(?:artificial intelligence|AI|machine[- ]learning)\b/;
const ABOUT_API = /\bAPIs?\b/;

/**
 * Everyone here builds an agent. A rule of the provider against using its API
 * with AI can end the project, so it is quoted as a blocker of its own.
 */
function raiseLimitsOnAi(draft: GuideDraft, evidence: EvidenceIndex) {
  const { name, domains } = draft.app;
  for (const { id, url, via } of draft.sources) {
    const isOwn = `.${new URL(url).hostname}`.endsWith(`.${domains[0]}`);
    const text = isOwn && via !== "search" ? evidence.get(normalizeUrl(url)) : undefined;
    const quote = text
      ?.replace(/[*_#>]+/g, "")
      .split(/(?<=[.!?])\s+|\n+/)
      .map((sentence) => sentence.replace(/^[-\s]+/, "").trim())
      .find(
        (sentence) =>
          sentence.length < 400 && FORBIDS.test(sentence) && USES_AI.test(sentence) && ABOUT_API.test(sentence),
      );
    if (!quote) continue;
    // The first line of the page. The blocker itself is further down.
    draft.metadata.warnings.unshift(
      `${name} limits the use of its API with AI. Ask ${name} whether your agent is allowed before you build. See the blockers.`,
    );
    draft.blockers.push({
      category: "hard-blocker",
      id: draft.blockers.some((item) => item.id === "limits-ai") ? "limits-ai-use" : "limits-ai",
      summary: `${name} limits the use of its API with AI: “${quote}”`,
      timeImpact: { ...UNCONFIRMED_TIME, basis: "Nobody has decided about your use yet.", unit: "business-days", refs: [] },
      resolvedBy: "provider",
      nextStep: `Read the current API terms and ask ${name} whether your agent, and a platform such as Composio in between, are allowed. Do this before you build.`,
      evidence: { label: "documented", refs: [id] },
      appliesTo: { routes: ["managed", "own-app"], audiences: ["personal", "internal", "external"], capabilities: [] },
    });
    return;
  }
}

const CREATES_CONFIG = /\bauth(?:entication|orization)? config/i;
const CONSENT_SCREEN = /\bconsent (?:screen|page|form)\b/gi;
const CONNECTS = /\bconnect(?:ion|ing)?\b[\s\S]*\b(?:account|link|consent)|\bconsent|\bauthorize\b/i;

/**
 * How Composio connects an account is the same for every provider. If a draft
 * leaves that out, the application adds it, so nobody tests without access.
 */
function addConnectionSteps(draft: GuideDraft, facts: ComposioFacts) {
  if (facts.toolkit !== "available") return;
  // One step for both routes leaves the reader to guess. Each route gets its own below.
  draft.steps = draft.steps.filter(({ phase, title, action, appliesTo }) => {
    const text = `${title} ${action}`;
    const isMixed = /\bmanaged\b/i.test(text) && /\b(?:own|client id)\b/i.test(text);
    return !(phase === "setup" && appliesTo.routes.length > 1 && CREATES_CONFIG.test(text) && isMixed);
  });
  const { name } = draft.app;
  const refs = draft.composio.toolkit.evidence.refs;
  for (const route of ["managed", "own-app"] as const) {
    const audiences = draft.scenarios
      .filter((item) => item.route === route && item.eligibility.status !== "not-eligible")
      .map(({ audience }) => audience);
    const covers = (pattern: RegExp, phases: string[]) =>
      audiences.filter(
        (audience) =>
          !draft.steps.some(
            ({ phase, title, action, appliesTo }) =>
              phases.includes(phase) &&
              appliesTo.routes.includes(route) &&
              appliesTo.audiences.includes(audience) &&
              // Designing the consent screen is not the same as giving consent.
              pattern.test(`${title} ${action}`.replace(CONSENT_SCREEN, "")),
          ),
      );
    const add = (step: Pick<Step, "id" | "title" | "action" | "expectedResult" | "ifItFails">, forWhom: Audience[], at?: number) => {
      if (forWhom.length === 0) return;
      const firstTest = draft.steps.findIndex(({ phase }) => phase === "validation");
      let { id } = step;
      while (draft.steps.some((item) => item.id === id)) id += "-added";
      draft.steps.splice(at ?? (firstTest < 0 ? draft.steps.length : firstTest), 0, {
        ...step,
        id,
        phase: "setup",
        owner: "you",
        performer: "you",
        agentPrepares: null,
        location: { label: "Composio dashboard", url: null },
        check: null,
        approval: null,
        appliesTo: { routes: [route], audiences: forWhom, capabilities: [] },
        evidence: { label: "uncertain", refs },
      });
    };
    add(
      {
        id: `connect-account-${route}`,
        title: "Connect a test account",
        action:
          "Create a connection link in Composio from your auth configuration. Open it as the user who owns the account, check the account and the requested permissions, then consent.",
        expectedResult: "Composio lists the connection for the intended account.",
        ifItFails:
          "Check that you signed in with the intended account and that its administrator allows the app. Then create a new link.",
      },
      covers(CONNECTS, ["setup", "approval"]),
    );
    if (route === "own-app") {
      const connects = draft.steps.findIndex(
        ({ title, appliesTo, phase }) =>
          phase === "validation" ||
          (appliesTo.routes.includes("own-app") && CONNECTS.test(title)),
      );
      add(
        {
          id: "own-auth-config",
          title: `Add your ${name} app to Composio`,
          action: `In Composio, create an auth configuration for ${name} and choose to use your own OAuth app. Check that the redirect URI shown there is the one that you registered. Enter the client ID and the client secret yourself, and select the same permissions as in your app.`,
          expectedResult: "The auth configuration is saved and uses your own client ID.",
          ifItFails:
            "Compare the redirect URI and the permissions with your app's settings. Both must match exactly.",
        },
        covers(CREATES_CONFIG, ["setup"]),
        connects < 0 ? draft.steps.length : connects,
      );
    }
    if (route === "managed") {
      add(
        {
          id: "managed-auth-config",
          title: `Create a managed auth configuration for ${name}`,
          action: `In Composio, create an auth configuration for ${name} and keep Composio's own OAuth app selected. Compare the permissions it lists with your selected actions.`,
          expectedResult: "The auth configuration is saved, and no client ID of your own was needed.",
          ifItFails:
            "If Composio asks for a client ID, its own app is not available for this toolkit. Use the route with your own app.",
        },
        covers(CREATES_CONFIG, ["setup"]),
        0,
      );
    }
  }
}

const MENTIONS_ACCESS =
  /\b(?:granted|permissions?|scopes?|denied|refused|forbidden)\b/i;

/**
 * Some success signals mislead: we saw a green badge, a success status and a
 * count of zero although the provider had refused access. A guide that does not
 * say where to look gets this reminder. The research prompts leave it out on
 * purpose, because it comes from our own attempts.
 */
export const ACCESS_REMINDER =
  "Also check which permissions were granted, and read the whole response for errors. A connected badge, a success status or an empty result alone is no proof.";

function remindToCheckAccess(draft: GuideDraft) {
  const validation = draft.steps.filter((step) => step.phase === "validation");
  for (const step of validation) {
    const { action, expectedResult, check } = step;
    if (!MENTIONS_ACCESS.test(`${action} ${expectedResult} ${check ?? ""}`)) {
      step.check = [check, ACCESS_REMINDER].filter(Boolean).join(" ");
    }
  }
}

/** Long random strings and well-known prefixes of keys and tokens. */
function hasSecret(draft: GuideDraft): boolean {
  return /\b(?:sk|pk|ghp|gho|xox[abp]|shpat|ya29|AIza)[-_.][A-Za-z0-9_-]{16,}|\bBearer [A-Za-z0-9._-]{24,}/.test(
    JSON.stringify(draft),
  );
}

/** "Example Notes" becomes "example-notes". */
export function createAppId(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
