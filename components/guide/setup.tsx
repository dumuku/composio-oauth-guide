"use client";

import type { ReactNode } from "react";
import type { Assessment } from "@/lib/assessment";
import type { Step } from "@/lib/schema";
import type { Stage } from "@/lib/selection";
import { splitSentences } from "@/lib/summary";
import {
  APPROVAL_NAMES,
  capitalize,
  describePerformer,
  isDecidedByYou,
  nameScope,
  nameStage,
} from "@/lib/wording";
import { CopyButton } from "../copy-button";
import {
  AgentIcon,
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronIcon,
  ExternalIcon,
  ShieldIcon,
  UserIcon,
} from "../icons";
import { EvidenceNote } from "./evidence";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

/** Where the reader is. It stays in memory while they look at other pages. */
export type Progress = {
  phase: Step["phase"] | null;
  /** Null when every step is closed. Undefined before the reader chose. */
  openId: string | null | undefined;
  doneIds: string[];
};

export const NO_PROGRESS: Progress = {
  phase: null,
  openId: undefined,
  doneIds: [],
};

const PERFORMERS = {
  agent: { Icon: AgentIcon, look: "bg-agent-soft text-agent" },
  you: { Icon: UserIcon, look: "bg-accent-soft text-accent" },
  admin: { Icon: ShieldIcon, look: "bg-caution-soft text-caution" },
  provider: { Icon: ShieldIcon, look: "bg-caution-soft text-caution" },
};

/** The instructions, one phase and one step at a time. */
export function SetupGuide({
  stages,
  assessment,
  progress,
  onProgress,
}: {
  stages: Stage[];
  assessment: Assessment;
  progress: Progress;
  onProgress: (progress: Progress) => void;
}) {
  const { doneIds } = progress;
  const steps = stages.flatMap((stage) => stage.steps.map(({ step }) => step));
  const next = steps.find((step) => !doneIds.includes(step.id));
  // The open step can belong to the other route. Then the next one opens.
  const openStep =
    progress.openId === null
      ? null
      : (steps.find((step) => step.id === progress.openId) ?? next ?? null);
  const phase =
    openStep?.phase ??
    stages.find((stage) => stage.phase === progress.phase)?.phase ??
    stages[0]?.phase;
  const doneCount = steps.filter((step) => doneIds.includes(step.id)).length;

  function open(step: Step | undefined) {
    onProgress({
      doneIds,
      phase: step?.phase ?? phase,
      openId: step?.id ?? null,
    });
  }

  function finish(step: Step) {
    const nowDone = [...new Set([...doneIds, step.id])];
    const following =
      steps
        .slice(steps.indexOf(step) + 1)
        .find((item) => !nowDone.includes(item.id)) ??
      steps.find((item) => !nowDone.includes(item.id));
    onProgress({
      doneIds: nowDone,
      phase: following?.phase ?? step.phase,
      openId: following?.id ?? null,
    });
    if (following) {
      // The page has to show the next step before the focus can move there.
      requestAnimationFrame(() => {
        const summary = document.getElementById(`step-${following.id}`);
        summary?.focus({ preventScroll: true });
        summary?.scrollIntoView({ block: "center" });
      });
    }
  }

  return (
    <div>
      <ol className="grid auto-cols-fr grid-flow-col gap-2">
        {stages.map((stage, index) => {
          const done = stage.steps.filter(({ step }) =>
            doneIds.includes(step.id),
          ).length;
          const isComplete = done === stage.steps.length;
          const isCurrent = stage.phase === phase;
          return (
            <li key={stage.phase}>
              <button
                type="button"
                aria-current={isCurrent ? "step" : undefined}
                onClick={() =>
                  open(
                    (
                      stage.steps.find(
                        ({ step }) => !doneIds.includes(step.id),
                      ) ?? stage.steps[0]
                    ).step,
                  )
                }
                className={`flex h-full w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors max-sm:flex-col max-sm:items-start max-sm:gap-1.5 max-sm:px-2.5 max-sm:py-2 ${isCurrent ? "border-accent bg-white inset-ring inset-ring-accent" : "border-line bg-white hover:border-ink"}`}
              >
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold max-sm:size-6 ${isComplete ? "bg-good text-white" : isCurrent ? "bg-accent text-white" : "bg-paper text-ink"}`}
                >
                  {isComplete ? (
                    <CheckIcon strokeWidth={2.4} />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="leading-tight">
                  <span className="block font-semibold text-ink max-sm:text-sm max-sm:leading-tight">
                    {nameStage(stage.steps.map(({ step }) => step))}
                  </span>
                  <span className="text-sm text-muted max-sm:text-[13px]">
                    {done > 0 && `${done} of `}
                    {stage.steps.length}{" "}
                    {stage.steps.length === 1 ? "step" : "steps"}
                    {done > 0 && " done"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {stages.map((stage) => (
        <div key={stage.phase} hidden={stage.phase !== phase} className="mt-4">
          {stage.phase === "validation" && (
            <p className="mb-3 flex gap-2.5 rounded-lg border border-caution-line bg-caution-soft px-4 py-2.5 text-sm">
              <AlertIcon className="mt-0.5 shrink-0 text-caution" />
              An active connection, HTTP 200 or an empty result does not prove
              access. Read the response.
            </p>
          )}
          <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white shadow-card">
            {stage.steps.map(({ number, step }) => {
              const isOpen = step.id === openStep?.id;
              const isDone = doneIds.includes(step.id);
              return (
                <li key={step.id}>
                  <h3>
                    <button
                      type="button"
                      id={`step-${step.id}`}
                      aria-expanded={isOpen}
                      onClick={() => open(isOpen ? undefined : step)}
                      className="flex w-full items-center gap-3.5 px-4 py-3 text-left hover:bg-paper focus-visible:-outline-offset-2 sm:px-5"
                    >
                      <span
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${isDone ? "bg-good text-white" : isOpen ? "bg-ink text-white" : "bg-paper text-ink"}`}
                      >
                        {isDone ? (
                          <>
                            <CheckIcon strokeWidth={2.4} />
                            <span className="sr-only">Done: </span>
                          </>
                        ) : (
                          number
                        )}
                      </span>
                      <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                        <span className="block flex-1 leading-snug font-medium text-ink">
                          {step.title}
                          {step.onlyIf && (
                            <span className="block text-sm font-normal text-caution">
                              Only if {step.onlyIf}
                            </span>
                          )}
                        </span>
                        <Performer step={step} />
                      </span>
                      <ChevronIcon
                        className={`shrink-0 text-muted transition-transform ${isOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                  </h3>
                  <div hidden={!isOpen}>
                    <StepDetails
                      step={step}
                      assessment={assessment}
                      onDone={() => finish(step)}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ))}

      <p className="mt-3 text-sm text-muted" aria-live="polite">
        {doneCount > 0 &&
          `${doneCount} of ${steps.length} steps done. Your ticks are gone when you close or reload this page.`}
      </p>
    </div>
  );
}

function Performer({ step }: { step: Step }) {
  const guide = useGuide();
  const { Icon, look } = PERFORMERS[step.performer];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[13px] font-medium max-sm:mt-1 ${look}`}
    >
      <Icon className="size-3.5" />
      {describePerformer(guide, step)}
    </span>
  );
}

function StepDetails({
  step,
  assessment,
  onDone,
}: {
  step: Step;
  assessment: Assessment;
  onDone: () => void;
}) {
  const guide = useGuide();
  const { location, approval } = step;
  const everyScope = guide.capabilities.flatMap((item) => item.scopes);
  // The text of a step names the permissions of every capability. This adds
  // the ones that belong to the current selection.
  const scopes =
    step.phase === "setup" &&
    everyScope.some((scope) => step.action.includes(scope.id))
      ? [...new Set(assessment.coverage.scopes.map((scope) => scope.id))]
      : [];
  const actions = splitSentences(step.action);

  return (
    <div className="space-y-4 px-4 pb-5 sm:pr-5 sm:pl-[4.125rem]">
      {location.url ? (
        <a
          href={location.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-line-strong bg-white px-3 py-1.5 text-sm font-medium text-accent hover:border-accent"
        >
          {location.label}
          <ExternalIcon className="shrink-0" />
        </a>
      ) : (
        <p className="text-sm">
          <span className="text-muted">Where: </span>
          <span className="font-medium text-ink">{location.label}</span>
        </p>
      )}

      <ul className="max-w-prose space-y-1.5 text-ink">
        {actions.map((action) => (
          <li key={action} className="flex gap-2.5">
            {actions.length > 1 && (
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />
            )}
            <span className="min-w-0">
              <Prose>{action}</Prose>
            </span>
          </li>
        ))}
      </ul>

      {scopes.length > 0 && (
        <div className="flex w-fit flex-wrap items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-sm">
          <span className="font-medium text-ink">For your selection</span>
          {scopes.map((scope) => (
            <span
              key={scope}
              className="flex items-center gap-0.5 rounded-md bg-white pl-2 shadow-card"
            >
              <code title={scope} className="font-mono break-all text-ink">
                {nameScope(guide, scope)}
              </code>
              <CopyButton
                variant="icon"
                label={`Copy ${scope}`}
                getValue={() => scope}
              />
            </span>
          ))}
        </div>
      )}

      {/* Notes in one row end level, and a last one alone takes the whole row. */}
      <div className="grid gap-3 text-sm md:grid-cols-2 md:[&>*:last-child:nth-child(odd)]:col-span-2">
        <Note title="You should see" look="border-good-line bg-good-soft">
          <Prose>{step.expectedResult}</Prose>
        </Note>
        <Note title="If it fails" look="border-risk-line bg-risk-soft">
          <Prose>{step.ifItFails}</Prose>
        </Note>
        {step.performer !== "agent" && step.agentPrepares && (
          <Note
            title="Your agent can prepare"
            look="border-agent-line bg-agent-soft"
          >
            <Prose>{step.agentPrepares}</Prose>
          </Note>
        )}
        {approval && (
          <Note
            title={`${APPROVAL_NAMES[approval.kind]}: ${isDecidedByYou(step) ? "you decide" : "who decides"}`}
            look={
              isDecidedByYou(step)
                ? "border-accent-line bg-accent-soft"
                : "border-caution-line bg-caution-soft"
            }
          >
            {capitalize(approval.reviewer)}.
            {approval.meanwhile && (
              <>
                {" "}
                While you wait: <Prose>{approval.meanwhile}</Prose>
              </>
            )}
          </Note>
        )}
        {approval && approval.materials.length > 0 && (
          <Note title="Have ready" look="border-line bg-paper">
            <ul className="list-disc space-y-0.5 pl-4">
              {approval.materials.map((material) => (
                <li key={material}>
                  <Prose>{material}</Prose>
                </li>
              ))}
            </ul>
          </Note>
        )}
        {step.check && (
          <Note title="Good to know" look="border-line bg-paper">
            <Prose>{step.check}</Prose>
          </Note>
        )}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <EvidenceNote evidence={step.evidence} />
        <button
          type="button"
          onClick={onDone}
          className="flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-dark"
        >
          Done, next step
          <ArrowRightIcon />
        </button>
      </div>
    </div>
  );
}

function Note({
  title,
  look,
  children,
}: {
  title: string;
  look: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-lg border px-3.5 py-2.5 ${look}`}>
      <p className="font-semibold text-ink">{title}</p>
      <div>{children}</div>
    </div>
  );
}
