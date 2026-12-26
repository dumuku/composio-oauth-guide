// Prints a curated guide as Markdown, so that all of its text can be reviewed
// in one place: npm run --silent guide:print slack

import { assess } from "@/lib/assessment";
import { curatedGuides } from "@/lib/guides";
import { recommendRoute } from "@/lib/route";
import {
  AUDIENCES,
  type AppliesTo,
  type Evidence,
  type Guide,
  type Route,
  type Step,
} from "@/lib/schema";
import {
  AUDIENCE_NAMES,
  capitalize,
  describeCompletion,
  describeDifficulty,
  describePerformer,
  formatWait,
  formatWork,
  nameRoute,
  ROUTE_NAMES,
  STAGE_NAMES,
  lowerFirst,
} from "@/lib/wording";

const ROUTE_LINKS: Record<Route, string> = {
  "own-app": "#steps-with-your-own-app",
  managed: "#steps-with-composios-managed-app",
};
/** Your own app comes first, because it needs more explanation. */
const ROUTE_ORDER = ["own-app", "managed"] as const;
const PHASES = ["setup", "approval", "validation"] as const;

function printGuide(guide: Guide): string {
  const { app, composio, capabilities, metadata } = guide;
  const everything = capabilities.map((capability) => capability.id);
  const lines: string[] = [];
  const add = (...items: string[]) => lines.push(...items, "");
  const table = (header: string[], rows: string[][]) =>
    add(
      `| ${header.join(" | ")} |`,
      `|${header.map(() => "---").join("|")}|`,
      ...rows.map((row) => `| ${row.join(" | ")} |`),
    );

  const labels = (ids: string[]) =>
    capabilities
      .filter((capability) => ids.includes(capability.id))
      .map((capability) => capability.label)
      .join(", ");

  /** Says for whom an item is meant, if it is not meant for everyone. */
  const limits = ({ audiences, capabilities: ids }: AppliesTo) => {
    const parts = [
      ...(audiences.length < AUDIENCES.length
        ? [
            audiences
              .map((item) => AUDIENCE_NAMES[item].toLowerCase())
              .join(" and "),
          ]
        : []),
      ...(ids.length > 0 ? [`"${labels(ids)}"`] : []),
    ];
    return parts.length > 0 ? ` (only for ${parts.join(", ")})` : "";
  };

  /** The label of a claim. An inference also shows its reasoning. */
  const mark = (evidence: Evidence) =>
    evidence.label === "inferred"
      ? `*(Inferred: ${evidence.reasoning})*`
      : `*(${capitalize(evidence.label)})*`;

  const cite = ({ label, refs }: Evidence) => {
    const links = guide.sources
      .filter((source) => refs.includes(source.id))
      .map((source) => `[${source.title}](${source.url})`);
    const run = label === "tested" ? ["our run"] : [];
    return `${capitalize(label)}: ${[...run, ...links].join(", ")}`;
  };

  const printStep = (step: Step, number: number) => {
    const { location, approval } = step;
    const place = location.url
      ? `[${location.label}](${location.url})`
      : location.label;
    add(`#### ${number}. ${step.title}${limits(step.appliesTo)}`);
    add(
      `- **Who:** ${describePerformer(guide, step)}`,
      ...(step.onlyIf ? [`- **When:** Only if ${step.onlyIf}`] : []),
      `- **Where:** ${place}`,
      `- **Do this:** ${step.action}`,
      `- **You should see:** ${step.expectedResult}`,
      ...(step.check ? [`- **Good to know:** ${step.check}`] : []),
      `- **If it fails:** ${step.ifItFails}`,
      ...(step.agentPrepares
        ? [`- **An agent can prepare:** ${step.agentPrepares}`]
        : []),
      ...(approval
        ? [`- **Who approves:** ${capitalize(approval.reviewer)}`]
        : []),
      ...(approval && approval.materials.length > 0
        ? [`- **Have ready:** ${approval.materials.join("; ")}`]
        : []),
      ...(approval?.meanwhile
        ? [`- **In the meantime:** ${approval.meanwhile}`]
        : []),
      `- *${cite(step.evidence)}*`,
    );
  };

  add(`# ${app.name}: set up OAuth and get it approved`);
  add(
    `**Status:** ${capitalize(metadata.verification)}. Last researched on ${metadata.lastResearched}.`,
  );

  add("## Do you need your own app?");
  const recommendations = [...capabilities.map(({ id }) => [id]), everything].map(
    (selected) => ({
      selected,
      ...recommendRoute(guide, { capabilities: selected, audience: "internal" }),
    }),
  );
  add(
    `This guide covers ${everything.length} actions: ${capabilities.map(({ label }) => lowerFirst(label)).join(", ")}. Who connects does not change the answer:`,
  );
  table(
    ["Your agent should", "Need your own app?", "Start here"],
    recommendations.map(({ selected, needOwnApp, recommended }) => [
      selected.length > 1 ? "Do all of this" : labels(selected),
      capitalize(needOwnApp),
      recommended
        ? `[${ROUTE_NAMES[recommended]}, step 1](${ROUTE_LINKS[recommended]})`
        : "Neither route is confirmed",
    ]),
  );
  add("### Before you choose");
  add(
    ...composio.constraints.map((item) => `- ${item.text} ${mark(item.evidence)}`),
  );

  add("## Words used in this guide");
  add(
    `- **${app.name} app:** the registration that ${app.name} shows when it asks for consent. It belongs to you or to Composio.`,
    "- **Auth config:** Composio's record of which app and which scopes to use.",
    "- **Connected account:** one person's consent, stored in Composio.",
    "- **Scope:** one permission that a person grants to an app.",
    "- **Tool:** one action that your agent can run through Composio.",
    "- **Session:** Composio's link between one user, their connected accounts and the tools.",
    `- **Tested:** we did it ourselves. **Documented:** ${app.name} or Composio says so. **Inferred:** our conclusion, with the reasoning. **Uncertain:** the sources are missing or disagree.`,
  );

  add("## Scopes for each capability");
  table(
    [
      "Capability",
      "Scope",
      "Composio tool",
      ...ROUTE_ORDER.map((route) => ROUTE_NAMES[route]),
    ],
    capabilities.map((capability) => [
      capability.label,
      capability.scopes
        .map((scope) => `\`${scope.id}\` (${scope.identity})`)
        .join(", "),
      capability.action.kind === "native"
        ? `\`${capability.action.tool}\``
        : capability.action.kind,
      ...ROUTE_ORDER.map((route) => {
        const entry = capability.coverage.find((item) => item.route === route);
        return entry
          ? `${capitalize(entry.status.replace("-", " "))}. ${entry.reason.text} ${mark(entry.reason.evidence)}`
          : "Not available";
      }),
    ]),
  );
  add(
    ...capabilities.flatMap((capability) =>
      capability.prerequisites.map(
        (item) => `- ${capability.label}: ${item.text} ${mark(item.evidence)}`,
      ),
    ),
  );

  add("## Difficulty, time and approval");
  for (const audience of AUDIENCES) {
    const routes = ROUTE_ORDER.flatMap((route) => {
      const scenario = guide.scenarios.find(
        (item) => item.route === route && item.audience === audience,
      );
      const assessment = assess(guide, route, {
        capabilities: everything,
        audience,
      });
      return scenario && assessment ? [{ route, scenario, assessment }] : [];
    });
    add(`### ${AUDIENCE_NAMES[audience]}`);
    const row = (
      name: string,
      value: (item: (typeof routes)[number]) => string,
    ) => [name, ...routes.map(value)];
    table(
      ["", ...routes.map((item) => ROUTE_NAMES[item.route])],
      [
        row("Can you use it?", ({ scenario }) => scenario.eligibility.reason.text),
        row("Overall difficulty", ({ assessment }) =>
          describeDifficulty(guide, assessment),
        ),
        row(
          "Your work (estimate)",
          ({ assessment: { facts } }) =>
            `**${formatWork(facts.activeWorkMinutes)}.** ${facts.activeWorkMinutes.basis}`,
        ),
        row(
          "Wait for an owner or admin",
          ({ assessment: { facts } }) =>
            `**${formatWait(facts.internalWaitDays)}.** ${facts.internalWaitDays.basis}`,
        ),
        row(
          `Wait for ${app.name}`,
          ({ assessment: { facts } }) =>
            `**${formatWait(facts.externalWaitDays)}.** ${facts.externalWaitDays.basis}`,
        ),
        row("Estimated completion time", ({ assessment }) =>
          describeCompletion(guide, assessment),
        ),
        row(
          "Primary blocker",
          ({ scenario }) =>
            scenario.facts.primaryBlocker?.summary ?? "None known",
        ),
        row(
          "What to do about it",
          ({ scenario }) =>
            scenario.facts.primaryBlocker?.nextStep ?? "Nothing. Start with step 1.",
        ),
        row("We assume", ({ scenario }) => scenario.assumptions.join(" ")),
      ],
    );
    for (const { route, scenario } of routes) {
      for (const exception of scenario.exceptions) {
        add(
          `**${ROUTE_NAMES[route]}, with "${labels(exception.capabilities)}":** ${exception.reason.text} ${exception.facts.primaryBlocker?.nextStep ?? ""}`,
        );
      }
    }
  }

  // Each route is printed in full, so that nobody has to read the other one.
  for (const route of ROUTE_ORDER) {
    if (route === "managed" && composio.managedOAuth.status === "unavailable") {
      continue;
    }
    const isForRoute = (item: { appliesTo: AppliesTo }) =>
      item.appliesTo.routes.includes(route);
    add(`## Steps with ${nameRoute(route)}`);
    add("### Before you start");
    add(
      ...guide.prerequisites
        .filter(isForRoute)
        .map(
          (item) =>
            `- ${item.requirement.text}${limits(item.appliesTo)} ${mark(item.requirement.evidence)}`,
        ),
    );
    let number = 0;
    for (const phase of PHASES) {
      add(`### ${STAGE_NAMES[phase]}`);
      for (const step of guide.steps.filter(isForRoute)) {
        if (step.phase !== phase) continue;
        number += 1;
        printStep(step, number);
      }
    }
    add("### If something goes wrong");
    add(
      ...guide.blockers
        .filter(isForRoute)
        .map(
          (item) =>
            `- **${item.summary}**${limits(item.appliesTo)} ${item.nextStep} ${mark(item.evidence)}`,
        ),
    );
  }

  add("## What an agent can do");
  const byAgent = (isAgent: boolean) =>
    [
      ...new Set(
        guide.steps
          .filter((step) => (step.performer === "agent") === isAgent)
          .map((step) => step.title),
      ),
    ].join("; ");
  add(`**An agent can carry out:** ${byAgent(true)}.`);
  add(`**A person must do:** ${byAgent(false)}.`);

  add("## What we tested");
  for (const attempt of guide.attempts) {
    add(`**${attempt.date}.** ${attempt.summary} ${attempt.outcome}`);
    add(
      `- The agent: ${attempt.agentDid.join("; ")}.`,
      `- A person: ${attempt.humanDid.join("; ")}.`,
    );
  }
  add("### Corrected after checking the documentation");
  add(
    ...guide.corrections.map(
      (item) => `- We first noted: ${item.before} Correct is: ${item.after}`,
    ),
  );
  add("### Not verified");
  add(...guide.notVerified.map((item) => `- ${item}`));

  add("## Sources");
  add(
    ...guide.sources.map(
      (source) =>
        `- [${source.title}](${source.url}), read on ${source.accessed}`,
    ),
  );
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

const id = process.argv[2];
const guide = curatedGuides.find((item) => item.app.id === id);
if (guide) {
  console.log(printGuide(guide));
} else {
  const known = curatedGuides.map((item) => item.app.id).join(", ");
  console.error(`Usage: npm run guide:print <app>. Known apps: ${known}`);
  process.exitCode = 1;
}
