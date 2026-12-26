import type { GuideDraft } from "@/lib/schema";

// A made-up guide for a made-up app. It shows what a complete answer looks
// like, and none of it is true for any real provider.

type Draft = Omit<GuideDraft, "attempts" | "corrections" | "metadata" | "sources"> & {
  sources: Omit<GuideDraft["sources"][number], "accessed">[];
  warnings: string[];
};

type Scenario = GuideDraft["scenarios"][number];
type Audience = Scenario["audience"];

const AUDIENCES: Audience[] = ["personal", "internal", "external"];

export function createSampleGuide({
  name,
  domain,
  slug,
  hasManagedOAuth,
}: {
  name: string;
  domain: string;
  slug: string;
  hasManagedOAuth: boolean;
}): Draft {
  const documented = (...refs: string[]) => ({
    label: "documented" as const,
    refs: refs.length > 0 ? refs : ["oauth-docs"],
  });
  const claim = (text: string, ...refs: string[]) => ({
    text,
    evidence: documented(...refs),
  });
  const time = (min: number, max: number | null, basis: string) => ({
    min,
    max,
    label: "estimated" as const,
    basis,
    refs: [],
  });
  const none = {
    min: 0,
    max: 0,
    label: "documented" as const,
    basis: "Nobody has to approve anything.",
    refs: ["review-docs"],
  };
  const unknown = {
    min: 0,
    max: null,
    label: "unknown" as const,
    basis: `${name} publishes no time.`,
    refs: [],
  };

  const reviewBlocker = {
    category: "external-approval" as const,
    summary: `${name} must review the app before customers can use it.`,
    timeImpact: {
      ...unknown,
      refs: ["review-docs"],
      unit: "business-days" as const,
    },
    resolvedBy: "provider" as const,
    nextStep: "Prepare a demo video and a privacy policy, then submit the app.",
    evidence: documented("review-docs"),
  };
  const adminBlocker = {
    category: "internal-approval" as const,
    summary: "A workspace admin must approve the app once.",
    timeImpact: { ...unknown, basis: "It depends on your admin.", unit: "business-days" as const },
    resolvedBy: "admin" as const,
    nextStep: "Send your admin the list of permissions.",
    evidence: documented("review-docs"),
  };

  const scenario = (
    route: Scenario["route"],
    audience: Audience,
  ): Scenario => {
    const isManaged = route === "managed";
    const needsReview = !isManaged && audience === "external";
    const needsAdmin = audience === "internal";
    return {
      route,
      audience,
      eligibility: {
        status: "eligible",
        reason: claim(
          isManaged
            ? `Composio's app for ${name} is open to every account.`
            : `Every ${name} account can register an app.`,
          isManaged ? "composio-toolkit" : "oauth-docs",
        ),
        nextStep: null,
      },
      facts: {
        technical: isManaged ? "managed-consent" : "custom-registration",
        approval: needsReview
          ? "detailed-evidence-or-demo"
          : needsAdmin
            ? "simple-admin-approval"
            : "ordinary-consent",
        activeWorkMinutes: needsReview
          ? time(180, 360, "Registration, a demo video and the review form.")
          : isManaged
            ? time(5, 15, "One auth config and one sign-in.")
            : time(25, 50, "Registration, one auth config and one sign-in."),
        internalWaitDays: needsAdmin
          ? { ...unknown, basis: "It depends on your admin." }
          : none,
        externalWaitDays: needsReview
          ? {
              ...unknown,
              refs: ["review-docs"],
            }
          : none,
        primaryBlocker: needsReview
          ? reviewBlocker
          : needsAdmin
            ? adminBlocker
            : null,
      },
      exceptions: [],
      waitsRunInParallel: false,
      assumptions: [],
    };
  };

  const routes: Scenario["route"][] = hasManagedOAuth
    ? ["managed", "own-app"]
    : ["own-app"];
  const everywhere = { routes, audiences: AUDIENCES, capabilities: [] };
  const ownApp = { ...everywhere, routes: ["own-app" as const] };

  const coverage = (scope: string, isManagedToo: boolean) =>
    routes.map((route) =>
      route === "managed" && !isManagedToo
        ? {
            route,
            status: "not-covered" as const,
            cause: "permission" as const,
            reason: claim(
              `Composio's app does not request ${scope}.`,
              "composio-toolkit",
            ),
            nextStep: `Register your own app and request ${scope}.`,
          }
        : {
            route,
            status: "covered" as const,
            cause: null,
            reason: claim(
              route === "managed"
                ? `Composio's app requests ${scope}.`
                : `Your own app can request ${scope}.`,
              route === "managed" ? "composio-toolkit" : "scope-docs",
            ),
            nextStep: null,
          },
    );

  return {
    app: {
      id: "sample",
      name,
      aliases: [],
      domains: [domain],
      developerLinks: [
        { label: "Developer portal", url: `https://developers.${domain}/apps` },
      ],
      oauth: claim(`${name} offers OAuth 2.0 to outside developers.`),
      alternatives: [],
    },
    composio: {
      toolkit: {
        status: "available",
        slug,
        evidence: documented("composio-toolkit"),
      },
      managedOAuth: {
        status: hasManagedOAuth ? "available" : "unavailable",
        evidence: documented("composio-toolkit"),
      },
      constraints: [],
    },
    capabilities: [
      {
        id: "read-notes",
        label: "Read notes",
        scopes: [{ id: "notes:read", identity: "user" }],
        action: {
          kind: "native",
          tool: `${slug}_LIST_NOTES`,
          evidence: documented("composio-toolkit"),
        },
        coverage: coverage("notes:read", true),
        prerequisites: [
          claim(
            "Archived notes are left out. Your agent sees only the active ones.",
            "scope-docs",
          ),
        ],
      },
      {
        id: "edit-notes",
        label: "Create notes",
        scopes: [{ id: "notes:write", identity: "user" }],
        action: {
          kind: "native",
          tool: `${slug}_CREATE_NOTE`,
          evidence: documented("composio-toolkit"),
        },
        coverage: coverage("notes:write", true),
        prerequisites: [
          claim(
            "Write access includes deleting. There is no scope that only allows edits.",
            "scope-docs",
          ),
        ],
      },
      {
        id: "list-members",
        label: "List workspace members",
        scopes: [{ id: "members:read", identity: "user" }],
        action: {
          kind: "native",
          tool: `${slug}_LIST_MEMBERS`,
          evidence: documented("composio-toolkit"),
        },
        coverage: coverage("members:read", false),
        prerequisites: [],
      },
    ],
    conflicts: [],
    scenarios: routes.flatMap((route) =>
      AUDIENCES.map((audience) => scenario(route, audience)),
    ),
    prerequisites: [
      {
        neededFrom: "you",
        requirement: claim(`A ${name} account with a confirmed email address.`),
        appliesTo: everywhere,
      },
      {
        neededFrom: "you",
        requirement: claim("A Composio project and its API key.", "composio-toolkit"),
        appliesTo: everywhere,
      },
    ],
    steps: [
      ...(hasManagedOAuth
        ? [
            {
              id: "create-managed-config",
              phase: "setup" as const,
              title: `Create an auth config for ${name}`,
              owner: "you" as const,
              performer: "agent" as const,
              agentPrepares: null,
              location: {
                label: "Composio dashboard, Auth Configs",
                url: "https://platform.composio.dev",
              },
              action: `Create an auth config. Choose ${name}. Keep Composio's managed app selected.`,
              expectedResult: "The auth config has an ID.",
              check: null,
              ifItFails: "Check that you opened the right Composio project.",
              approval: null,
              appliesTo: { ...everywhere, routes: ["managed" as const] },
              evidence: documented("composio-toolkit"),
            },
          ]
        : []),
      {
        id: "register-app",
        phase: "setup",
        title: `Register an app at ${name}`,
        owner: "you",
        performer: "agent",
        agentPrepares: null,
        location: {
          label: "Developer portal, New app",
          url: `https://developers.${domain}/apps`,
        },
        action:
          "Create an app. Paste the redirect URI exactly as your own Composio auth config shows it.",
        expectedResult: "The page of the app shows a client ID.",
        check: null,
        ifItFails: "Compare the redirect URI character by character.",
        approval: null,
        appliesTo: ownApp,
        evidence: documented(),
      },
      {
        id: "enter-credentials",
        phase: "setup",
        title: "Enter the client ID and secret yourself",
        owner: "you",
        performer: "you",
        agentPrepares: "Every field of the form except the secret",
        location: {
          label: "Composio dashboard, Auth Configs",
          url: "https://platform.composio.dev",
        },
        action:
          "Paste the client ID and the client secret into the auth config. Never share the secret with an agent.",
        expectedResult: "The auth config is saved.",
        check: null,
        ifItFails: "Create a new secret at the provider and paste it again.",
        approval: null,
        appliesTo: ownApp,
        evidence: documented("composio-toolkit"),
      },
      {
        id: "ask-admin",
        phase: "approval",
        title: "Get the app approved in your workspace",
        owner: "admin",
        performer: "admin",
        agentPrepares: "A message with the list of permissions",
        location: { label: `${name}, workspace settings`, url: null },
        action: "Ask your admin to approve the app once for the workspace.",
        expectedResult: "The app is listed as approved.",
        check: null,
        ifItFails: "Ask which permission worries your admin, and leave it out.",
        approval: {
          kind: "installation",
          reviewer: "your workspace admin",
          materials: ["The list of permissions"],
          meanwhile: "Test with a workspace of your own.",
        },
        appliesTo: { ...everywhere, audiences: ["internal"] },
        evidence: documented("review-docs"),
      },
      {
        id: "submit-review",
        phase: "approval",
        title: `Submit the app to ${name} for review`,
        owner: "you",
        performer: "you",
        agentPrepares: "Drafts of the description and the privacy policy",
        location: {
          label: "Developer portal, Review",
          url: `https://developers.${domain}/apps`,
        },
        action: "Add a demo video and your privacy policy. Then submit the app.",
        expectedResult: "The app shows the status In review.",
        check: null,
        ifItFails: "Read the message from the reviewer and correct the app.",
        approval: {
          kind: "provider-review",
          reviewer: name,
          materials: ["A demo video", "A privacy policy"],
          meanwhile: "Up to 10 test users can connect.",
        },
        appliesTo: { ...ownApp, audiences: ["external"] },
        evidence: documented("review-docs"),
      },
      {
        id: "connect-account",
        phase: "approval",
        title: "Connect your own account",
        owner: "you",
        performer: "you",
        agentPrepares: "The link that starts the connection",
        location: { label: "The link from Composio", url: null },
        action: "Open the link, sign in and read the list of permissions. Then agree.",
        expectedResult: "Composio lists the account as active.",
        check: null,
        ifItFails: "Start again with a new link. A link works only once.",
        approval: {
          kind: "workspace-consent",
          reviewer: "you, as the person who connects",
          materials: [],
          meanwhile: null,
        },
        appliesTo: everywhere,
        evidence: documented("composio-toolkit"),
      },
      {
        id: "create-test-note",
        phase: "validation",
        title: "Check note creation",
        owner: "you",
        performer: "you",
        agentPrepares: null,
        location: { label: "Test workspace", url: null },
        action: `Run ${slug}_CREATE_NOTE in an isolated workspace with a unique test title.`,
        expectedResult: "The resulting ID and title match the new note in that workspace.",
        check: "Confirm the granted permissions and the account that owns the test note.",
        ifItFails: "Check the test workspace and account.",
        approval: null,
        appliesTo: { ...everywhere, capabilities: ["edit-notes"] },
        evidence: documented("scope-docs"),
      },
      {
        id: "list-test-members",
        phase: "validation",
        title: "Check workspace membership",
        owner: "you",
        performer: "you",
        agentPrepares: null,
        location: { label: "Test workspace", url: null },
        action: `Run ${slug}_LIST_MEMBERS for the test workspace and compare a known member ID.`,
        expectedResult: "The known member appears in this workspace.",
        check: "Confirm the workspace ID.",
        ifItFails: "Check the workspace and account.",
        approval: null,
        appliesTo: { ...everywhere, capabilities: ["list-members"] },
        evidence: documented("scope-docs"),
      },
      {
        id: "list-notes",
        phase: "validation",
        title: "List a few notes",
        owner: "you",
        performer: "agent",
        agentPrepares: null,
        location: { label: "Your code or Composio's playground", url: null },
        action: `Run ${slug}_LIST_NOTES with a limit of 3. It only reads.`,
        expectedResult: "You see the titles of notes that you know.",
        check: "Open the account settings and compare the permissions listed there.",
        ifItFails: "Disconnect the account, add the missing scope and connect again.",
        approval: null,
        appliesTo: everywhere,
        evidence: documented("scope-docs"),
      },
    ],
    blockers: [
      {
        id: "wrong-redirect",
        category: "technical-prerequisite",
        summary: "The sign-in ends with a redirect error.",
        timeImpact: {
          ...time(5, 10, "Correcting one field."),
          unit: "working-minutes",
        },
        resolvedBy: "you",
        nextStep: "Copy the redirect URI from your auth config again.",
        evidence: documented(),
        appliesTo: ownApp,
      },
    ],
    sources: [
      {
        id: "oauth-docs",
        title: `${name}: OAuth for developers`,
        url: `https://developers.${domain}/oauth`,
        publisher: "provider",
      },
      {
        id: "scope-docs",
        title: `${name}: Scopes`,
        url: `https://developers.${domain}/scopes`,
        publisher: "provider",
      },
      {
        id: "review-docs",
        title: `${name}: App review`,
        url: `https://developers.${domain}/review`,
        publisher: "provider",
      },
      {
        id: "composio-toolkit",
        title: `Composio: ${name} toolkit`,
        url: `https://docs.composio.dev/toolkits/${slug.toLowerCase()}`,
        publisher: "composio",
      },
    ],
    notVerified: ["Whether the review takes longer for write access."],
    warnings: [],
  };
}
