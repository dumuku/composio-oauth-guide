"use client";

import type { Assessment } from "@/lib/assessment";
import type { RouteCoverage } from "@/lib/route";
import { personalize, type Selection } from "@/lib/selection";
import { getApprovals } from "@/lib/summary";
import {
  countCovered,
  describeDrivers,
  findAdminApproval,
  formatWait,
  formatWork,
  SCOPE_NAMES,
  getProvider,
} from "@/lib/wording";
import { CopyButton } from "../copy-button";
import { Card } from "./card";
import { CoverageList } from "./coverage";
import { Disclosure } from "./disclosure";
import { EvidenceNote, TimeNote } from "./evidence";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

/** The depth behind the dashboard: permissions, needs, approvals and times. */
export function RequirementsPage({
  coverage,
  assessment,
  selection,
}: {
  coverage: RouteCoverage;
  assessment: Assessment | null;
  selection: Selection;
}) {
  const guide = useGuide();
  const constraints = guide.composio.constraints.filter(
    ({ routes }) => !routes || routes.includes(coverage.route),
  );
  return (
    <div className="space-y-4">
      <Card
        title="What it covers"
        aside={
          <span className="text-sm font-medium text-ink">
            {countCovered(coverage)} of {coverage.items.length}
          </span>
        }
      >
        <CoverageList coverage={coverage} />
      </Card>
      {assessment && coverage.status !== "none" && (
        <>
          <Permissions coverage={coverage} />
          <Prerequisites assessment={assessment} selection={selection} />
          <Times assessment={assessment} />
        </>
      )}
      {(constraints.length > 0 || assessment) && (
        <div className="divide-y divide-line rounded-xl border border-line bg-white px-4 shadow-card sm:px-5">
          {(constraints.length > 0 || coverage.route === "managed") && (
            <Disclosure
              title={
                coverage.route === "managed"
                  ? "When to use your own app instead, and other notes"
                  : "More about this route"
              }
            >
              <ul className="space-y-4 text-sm">
                {coverage.route === "managed" && (
                  <li className="max-w-prose font-medium text-ink">
                    If you move to your own app later, everyone has to connect
                    once more.
                  </li>
                )}
                {constraints.map(({ text, evidence }) => (
                  <li key={text} className="max-w-prose">
                    <Prose>{text}</Prose>
                    <EvidenceNote evidence={evidence} />
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {assessment && (
            <Disclosure title="How the parts fit together">
              <Parts assessment={assessment} />
            </Disclosure>
          )}
        </div>
      )}
    </div>
  );
}

function Permissions({ coverage }: { coverage: RouteCoverage }) {
  const guide = useGuide();
  const { scopes, items, route } = coverage;
  if (scopes.length === 0) return null;
  const { defaultScopes } = guide.composio;
  /** Needed, but no source confirms that this route may use it. */
  const isOpen = ({ id, identity }: (typeof scopes)[number]) =>
    !guide.capabilities.some(
      (capability) =>
        capability.scopes.some(
          (scope) => scope.id === id && scope.identity === identity,
        ) &&
        items.some(
          (item) =>
            item.capabilityId === capability.id && item.status === "covered",
        ),
    );
  return (
    <Card
      title="Permissions your selection needs"
      aside={
        <CopyButton
          label="Copy all"
          getValue={() =>
            [...new Set(scopes.map((scope) => scope.id))].join(",")
          }
        />
      }
    >
      <ul className="-my-2 divide-y divide-line text-sm">
        {scopes.map(({ id, identity }) => (
          <li
            key={`${identity} ${id}`}
            className="grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-[14rem_1fr]"
          >
            <span className="flex items-center gap-1">
              <code className="font-mono break-all text-ink">{id}</code>
              <CopyButton
                variant="icon"
                label={`Copy ${id}`}
                getValue={() => id}
              />
            </span>
            <span>
              <span className="font-medium text-ink">
                {guide.capabilities
                  .filter(
                    (capability) =>
                      items.some((item) => item.capabilityId === capability.id) &&
                      capability.scopes.some(
                        (scope) =>
                          scope.id === id && scope.identity === identity,
                      ),
                  )
                  .map((capability) => capability.label)
                  .join(", ")}
              </span>
              <span className="block text-muted">{SCOPE_NAMES[identity]}</span>
              {isOpen({ id, identity }) && (
                <span className="block font-medium text-caution">
                  Not confirmed on this route
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {route === "managed" && defaultScopes && (
        <div className="mt-4 rounded-lg bg-paper p-3.5 text-sm">
          <p className="font-medium text-ink">
            What Composio&apos;s app asks for by default
          </p>
          <p>
            This can be more than your selection needs. It is a request, not
            proof of what the provider approved or a person granted.
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {defaultScopes.ids.map((id) => (
              <li
                key={id}
                className="max-w-full rounded border border-line bg-white px-1.5 py-0.5 font-mono text-[13px] wrap-anywhere text-ink"
              >
                {id}
              </li>
            ))}
          </ul>
          <EvidenceNote evidence={defaultScopes.evidence} />
        </div>
      )}
    </Card>
  );
}

function Prerequisites({
  assessment,
  selection,
}: {
  assessment: Assessment;
  selection: Selection;
}) {
  const guide = useGuide();
  const { prerequisites } = personalize(guide, assessment.route, selection);
  if (prerequisites.length === 0) return null;
  const owners = {
    you: { name: "You", look: "bg-accent-soft text-accent" },
    admin: { name: "Admin", look: "bg-caution-soft text-caution" },
    provider: { name: getProvider(guide), look: "bg-caution-soft text-caution" },
  };
  return (
    <Card title="Before you start">
      <ul className="-my-2 divide-y divide-line text-sm">
        {prerequisites.map(({ neededFrom, label, requirement }) => (
          <li
            key={requirement.text}
            className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[14rem_1fr]"
          >
            <span>
              {label && (
                <span className="mr-2 font-medium text-ink">{label}</span>
              )}
              <span
                className={`inline-block rounded-full px-2 text-[13px] font-medium ${owners[neededFrom].look}`}
              >
                {owners[neededFrom].name}
              </span>
            </span>
            <div className="max-w-prose">
              <Prose>{requirement.text}</Prose>
              <EvidenceNote evidence={requirement.evidence} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Every time with its basis, so the numbers on the dashboard can be checked. */
function Times({ assessment }: { assessment: Assessment }) {
  const guide = useGuide();
  const { assumptions, facts, route, audience } = assessment;
  const { internal, external } = getApprovals(guide, assessment);
  const hasBothWaits = internal.state !== "none" && external.state !== "none";
  const runInParallel = guide.scenarios.find(
    (item) => item.route === route && item.audience === audience,
  )?.waitsRunInParallel;
  const rows = [
    {
      name: "Your effort",
      value: formatWork(facts.activeWorkMinutes),
      estimate: facts.activeWorkMinutes,
    },
    // Without an administrator, there is no approval to explain.
    ...(findAdminApproval(guide, assessment)
      ? [internal, external]
      : [external]
    ).map((approval) => ({
      name: `${approval.who} ${approval.kind === "internal" ? "approval" : "review"}`,
      value: formatWait(approval.wait),
      condition: approval.condition,
      estimate: approval.wait,
    })),
  ];
  return (
    <Card title="Approvals and time">
      <div className="grid gap-3 md:auto-cols-fr md:grid-flow-col">
        {rows.map(({ name, value, estimate, ...row }) => (
          <div
            key={name}
            className={`rounded-lg border p-3.5 text-sm ${name === "Your effort" ? "border-line bg-paper" : estimate.max === 0 ? "border-good-line bg-good-soft" : "border-caution-line bg-caution-soft"}`}
          >
            <p className="font-medium">{name}</p>
            <p className="text-lg leading-snug font-semibold tracking-tight text-ink">
              {value}
            </p>
            {"typical" in estimate && estimate.typical && (
              <p>{estimate.typical}</p>
            )}
            {"condition" in row && row.condition && (
              <p>Only if {row.condition}</p>
            )}
            <TimeNote estimate={estimate} />
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm">
        <span className="font-medium text-ink">Hardest part: </span>
        {describeDrivers(assessment) ?? "None known"}.
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
        {assumptions.map((assumption) => (
          <li key={assumption}>
            <Prose>{assumption}</Prose>
          </li>
        ))}
        {hasBothWaits && (
          <li>
            {runInParallel
              ? "The two approvals run at the same time."
              : "The two approvals run one after the other."}
          </li>
        )}
      </ul>
    </Card>
  );
}

function Parts({ assessment }: { assessment: Assessment }) {
  const guide = useGuide();
  const parts = [
    [
      `${getProvider(guide)} app`,
      assessment.route === "managed"
        ? "Composio owns it. People see it when they consent."
        : "You own it. People see it when they consent.",
    ],
    ["Auth config", "In Composio. Sets the app and its permissions."],
    ["Connected account", "One person's consent. Everyone needs their own."],
  ];
  return (
    <ol className="grid gap-3 text-sm sm:grid-cols-3">
      {parts.map(([name, text], index) => (
        <li key={name} className="rounded-lg bg-paper p-3.5">
          <p className="font-medium text-ink">
            {index + 1}. {name}
          </p>
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}
