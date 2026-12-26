import type { Estimate, GuideDraft } from "@/lib/schema";

// A fictional app. Tests must not depend on real guides or benchmark answers.

const documented = { label: "documented" as const, refs: ["acme-docs"] };
const claim = (text: string) => ({ text, evidence: documented });

export function days(min: number, max: number | null): Estimate {
  return {
    min,
    max,
    label: "documented",
    basis: "Stated in the documentation.",
    refs: ["acme-docs"],
  };
}

export const unknownTime: Estimate = {
  min: 0,
  max: null,
  label: "unknown",
  basis: "The provider publishes no time.",
  refs: [],
};

const everywhere = {
  routes: ["managed" as const, "own-app" as const],
  audiences: [
    "personal" as const,
    "internal" as const,
    "external" as const,
  ],
  capabilities: [],
};

const eligible = {
  status: "eligible" as const,
  reason: claim("Available to this audience."),
  nextStep: null,
};

function managedScenario(
  audience: "personal" | "internal" | "external",
): GuideDraft["scenarios"][number] {
  return {
    route: "managed",
    audience,
    eligibility: eligible,
    facts: {
      technical: "managed-consent",
      approval: "ordinary-consent",
      activeWorkMinutes: days(5, 10),
      internalWaitDays: days(0, 0),
      externalWaitDays: days(0, 0),
      primaryBlocker: null,
    },
    exceptions: [],
    waitsRunInParallel: false,
    assumptions: [],
  };
}

function ownAppScenario(
  audience: "personal" | "internal" | "external",
): GuideDraft["scenarios"][number] {
  return {
    ...managedScenario(audience),
    route: "own-app",
    facts: {
      technical: "custom-registration",
      approval: "ordinary-consent",
      activeWorkMinutes: days(30, 60),
      internalWaitDays: days(0, 0),
      externalWaitDays: days(0, 0),
      primaryBlocker: null,
    },
  };
}

/**
 * Returns a fresh copy, so a test can change it freely. Copied through JSON
 * because structuredClone would keep the claims above linked to each other.
 */
export function exampleDraft(): GuideDraft {
  const draft: GuideDraft = {
    app: {
      id: "acme",
      name: "Acme Notes",
      aliases: ["Acme"],
      domains: ["acme.com"],
      developerLinks: [
        { label: "Developer portal", url: "https://developers.acme.com" },
      ],
      oauth: claim("Acme Notes supports OAuth 2.0."),
      alternatives: [],
    },
    composio: {
      toolkit: { status: "available", slug: "ACME", evidence: documented },
      managedOAuth: { status: "available", evidence: documented },
      constraints: [],
    },
    capabilities: [
      {
        id: "read-notes",
        label: "Read notes",
        scopes: [
          { id: "notes:read", identity: "user" },
          { id: "profile", identity: "user" },
        ],
        action: {
          kind: "native",
          tool: "ACME_READ_NOTES",
          evidence: documented,
        },
        coverage: [
          {
            route: "managed",
            status: "covered",
            cause: null,
            reason: claim("The managed app requests this scope."),
            nextStep: null,
          },
          {
            route: "own-app",
            status: "covered",
            cause: null,
            reason: claim("Your app can request this scope."),
            nextStep: null,
          },
        ],
        prerequisites: [],
      },
      {
        id: "export-team",
        label: "Export team data",
        scopes: [
          { id: "team:export", identity: "bot" },
          { id: "profile", identity: "user" },
          { id: "profile", identity: "bot" },
        ],
        action: {
          kind: "native",
          tool: "ACME_EXPORT_TEAM",
          evidence: documented,
        },
        coverage: [
          {
            route: "managed",
            status: "not-covered",
            cause: "permission",
            reason: claim("The managed app does not request team:export."),
            nextStep: "Use your own app and request team:export.",
          },
          {
            route: "own-app",
            status: "covered",
            cause: null,
            reason: claim("Your app can request this scope."),
            nextStep: null,
          },
        ],
        prerequisites: [],
      },
    ],
    conflicts: [],
    scenarios: [
      managedScenario("personal"),
      managedScenario("internal"),
      managedScenario("external"),
      ownAppScenario("personal"),
      ownAppScenario("internal"),
      {
        ...ownAppScenario("external"),
        exceptions: [
          {
            capabilities: ["export-team"],
            reason: claim("Acme reviews apps that export team data."),
            facts: {
              approval: "standard-provider-review",
              externalWaitDays: days(3, 5),
              primaryBlocker: {
                category: "external-approval",
                summary: "Acme must review the app.",
                timeImpact: { ...days(3, 5), unit: "business-days" },
                resolvedBy: "provider",
                nextStep: "Submit the review form.",
                evidence: documented,
              },
            },
          },
        ],
      },
    ],
    prerequisites: [],
    steps: [
      {
        id: "create-app",
        phase: "setup",
        title: "Create the app",
        owner: "you",
        performer: "you",
        agentPrepares: "The list of scopes to request.",
        location: {
          label: "Developer portal",
          url: "https://developers.acme.com",
        },
        action: "Create an app and paste the redirect URI from Composio.",
        expectedResult: "The portal shows a client ID.",
        check: null,
        ifItFails: "Check that your account can create apps.",
        approval: null,
        appliesTo: { ...everywhere, routes: ["own-app"] },
        evidence: documented,
      },
      {
        id: "submit-review",
        phase: "approval",
        title: "Submit the app for review",
        owner: "you",
        performer: "provider",
        agentPrepares: "A draft explaining why each scope is needed.",
        location: { label: "Review form", url: null },
        action: "Submit the form and wait for a decision.",
        expectedResult: "Acme approves the app.",
        check: null,
        ifItFails: "Address the comments and submit again.",
        approval: {
          kind: "provider-review",
          reviewer: "Acme",
          materials: ["Demo video"],
          meanwhile: "Keep testing with your own account.",
        },
        appliesTo: {
          routes: ["own-app"],
          audiences: ["external"],
          capabilities: ["export-team"],
        },
        evidence: documented,
      },
    ],
    blockers: [],
    sources: [
      {
        id: "acme-docs",
        title: "Acme OAuth documentation",
        url: "https://developers.acme.com/oauth",
        publisher: "provider",
        accessed: "2026-12-24",
      },
    ],
    attempts: [],
    corrections: [],
    notVerified: [],
    metadata: {
      origin: "generated",
      verification: "unverified",
      quality: "complete",
      warnings: [],
      lastResearched: "2026-12-24",
      lastVerified: null,
    },
  };
  return JSON.parse(JSON.stringify(draft));
}
