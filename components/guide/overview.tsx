"use client";

import type { ReactNode } from "react";
import type { Assessment } from "@/lib/assessment";
import type { Blocker, Evidence, Route } from "@/lib/schema";
import type { Selection } from "@/lib/selection";
import {
  type Approval,
  getApprovals,
  getCapabilityGap,
  getLimits,
  getRequirements,
  getResponsibilities,
  type Limit,
  nameBlocker,
  splitSentences,
  type Task,
} from "@/lib/summary";
import {
  describeResolver,
  explainBlocker,
  formatImpact,
  nameScope,
} from "@/lib/wording";
import {
  AgentIcon,
  AlertIcon,
  CheckIcon,
  ChevronIcon,
  ShieldIcon,
  UserIcon,
} from "../icons";
import { Card } from "./card";
import { EvidenceNote } from "./evidence";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

const LONGEST_LIST = 4;
/** How many limits show at once. The rest is one click away. */
const FIRST_LIMITS = 2;

/** What is needed, what could go wrong and who does what, side by side. */
export function OverviewDetails({
  assessment,
  view,
  selection,
  onOpenRequirements,
  onOpenStep,
}: {
  assessment: Assessment;
  view: Route;
  selection: Selection;
  onOpenRequirements: () => void;
  onOpenStep: (id: string | null) => void;
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[5fr_7fr]">
      <Requirements
        assessment={assessment}
        selection={selection}
        onOpenRequirements={onOpenRequirements}
      />
      <Responsibilities
        assessment={assessment}
        view={view}
        selection={selection}
        onOpenStep={onOpenStep}
      />
    </div>
  );
}

function Requirements({
  assessment,
  selection,
  onOpenRequirements,
}: {
  assessment: Assessment;
  selection: Selection;
  onOpenRequirements: () => void;
}) {
  const guide = useGuide();
  const requirements = getRequirements(guide, assessment);
  const clear = requirements.filter((item) => item.state === "clear");
  const open = requirements.filter((item) => item.state !== "clear");

  return (
    <Card
      title="Requirements and blockers"
      aside={<TextButton onClick={onOpenRequirements}>Details</TextButton>}
    >
      <PrimaryBlocker assessment={assessment} />
      <Limits limits={getLimits(guide, assessment.route, selection)} />
      <p className="mt-3 text-[13px] font-medium text-muted">
        What you need
      </p>
      <ul className="text-sm">
        {open.map(({ state, label, note, scopes }) => (
          <li key={label} className="flex gap-2.5 py-1">
            {state === "maybe" ? (
              <AlertIcon className="mt-0.5 shrink-0 text-caution" />
            ) : (
              <Bullet className="text-muted" />
            )}
            <span className="min-w-0">
              <span className="font-medium text-ink">{label}</span>
              {note && <span className="text-caution"> · {note}</span>}
              {scopes && (
                <span className="mt-1 flex flex-wrap gap-1">
                  {scopes.map((scope) => (
                    <code
                      key={scope}
                      title={scope}
                      className="rounded bg-ink/6 px-1.5 py-0.5 font-mono text-[13px] break-all text-ink"
                    >
                      {nameScope(guide, scope)}
                    </code>
                  ))}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {clear.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5 text-sm">
          {clear.map(({ label }) => (
            <li
              key={label}
              className="flex items-center gap-1.5 rounded-md bg-good-soft px-2 py-1 font-medium text-good"
            >
              <CheckIcon className="size-3.5" strokeWidth={2.4} />
              {label}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The consequences that matter most, each with its explanation and source. */
function Limits({ limits }: { limits: Limit[] }) {
  if (limits.length === 0) return null;
  const hidden = limits.slice(FIRST_LIMITS);
  return (
    <div className="mt-3">
      <p className="text-[13px] font-medium text-muted">
        Know before you start
      </p>
      <LimitList limits={limits.slice(0, FIRST_LIMITS)} />
      {hidden.length > 0 && (
        <details className="group/limits">
          <summary className="inline-flex items-center gap-1 rounded py-1 pl-6.5 text-sm font-medium text-accent hover:underline">
            {hidden.length} more
            <ChevronIcon className="size-3.5 transition-transform group-open/limits:rotate-180" />
          </summary>
          <LimitList limits={hidden} />
        </details>
      )}
    </div>
  );
}

function LimitList({ limits }: { limits: Limit[] }) {
  return (
    <ul className="text-sm">
      {limits.map(({ label, detail, evidence }) => (
        <li key={label}>
          <details className="group/limit">
            <summary className="flex gap-2.5 rounded py-1 hover:text-accent">
              <AlertIcon className="mt-0.5 shrink-0 text-caution" />
              <span className="min-w-0 flex-1 font-medium text-ink">
                <Prose>{label}</Prose>
              </span>
              <ChevronIcon className="mt-0.5 size-3.5 shrink-0 text-muted transition-transform group-open/limit:rotate-180" />
            </summary>
            <div className="pb-1.5 pl-6.5">
              {detail && (
                <p>
                  <Prose>{detail}</Prose>
                </p>
              )}
              <EvidenceNote evidence={evidence} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** Neutral on purpose: a tick would say that something is already done. */
function Bullet({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`mt-[0.4rem] flex size-2 shrink-0 rounded-full bg-current opacity-60 ${className}`}
    />
  );
}

function PrimaryBlocker({ assessment }: { assessment: Assessment }) {
  const guide = useGuide();
  const blocker = assessment.facts.primaryBlocker;
  const gap = getCapabilityGap(guide, assessment.coverage);
  if (gap) {
    return (
      <div className="space-y-2">
        <BlockerNote
          title="Main blocker"
          name={gap.label}
          summary={splitSentences(gap.nextStep ?? gap.reason)[0]}
          details={[
            ["Why", gap.reason],
            ...(gap.nextStep ? [["What to do", gap.nextStep]] : []),
          ]}
        />
        {blocker && <KnownBlocker assessment={assessment} blocker={blocker} isNext />}
      </div>
    );
  }
  if (!blocker) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-good-soft px-3 py-2.5 text-sm font-medium text-good">
        <CheckIcon strokeWidth={2.2} />
        No known blocker
      </p>
    );
  }
  return <KnownBlocker assessment={assessment} blocker={blocker} />;
}

function KnownBlocker({
  assessment,
  blocker,
  isNext = false,
}: {
  assessment: Assessment;
  blocker: Blocker;
  /** Something else has to be settled before this one. */
  isNext?: boolean;
}) {
  const guide = useGuide();
  const why = explainBlocker(guide, assessment, blocker);
  const [firstMove] = splitSentences(blocker.nextStep);
  const details = [
    ["What", blocker.summary],
    ...(why ? [[why.term, why.text]] : []),
    ["Who can resolve it", describeResolver(guide, assessment, blocker)],
    ["Effect on time", `${formatImpact(blocker)}. ${blocker.timeImpact.basis}`],
    ["What to do", blocker.nextStep],
  ];
  return (
    <BlockerNote
      title={isNext ? "After that" : "Main blocker"}
      name={nameBlocker(blocker)}
      summary={isNext ? null : firstMove}
      details={details}
      evidence={blocker.evidence}
    />
  );
}

function BlockerNote({
  title,
  name,
  summary,
  details,
  evidence,
}: {
  title: string;
  name: string;
  /** Shown while the note is closed. */
  summary: string | null;
  details: string[][];
  evidence?: Evidence;
}) {
  return (
    <details className="group/blocker rounded-lg border border-risk-line bg-risk-soft">
      <summary className="flex items-start gap-3 rounded-lg p-3">
        <AlertIcon className="mt-0.5 size-5 shrink-0 text-risk" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-risk">
            {title}
          </span>
          <span className="block leading-snug font-semibold text-ink">
            <Prose>{name}</Prose>
          </span>
          {summary && (
            <span className="mt-1 block text-sm group-open/blocker:hidden">
              <Prose>{summary}</Prose>
            </span>
          )}
        </span>
        <ChevronIcon className="mt-0.5 shrink-0 text-muted transition-transform group-open/blocker:rotate-180" />
      </summary>
      <dl className="space-y-2 px-3 pb-3 pl-11 text-sm">
        {details.map(([term, text]) => (
          <div key={term}>
            <dt className="font-medium text-ink">{term}</dt>
            <dd>
              <Prose>{text}</Prose>
            </dd>
          </div>
        ))}
        {evidence && (
          <dd>
            <EvidenceNote evidence={evidence} />
          </dd>
        )}
      </dl>
    </details>
  );
}

function Responsibilities({
  assessment,
  view,
  selection,
  onOpenStep,
}: {
  assessment: Assessment;
  view: Route;
  selection: Selection;
  onOpenStep: (id: string | null) => void;
}) {
  const guide = useGuide();
  const { agentDoes, agentPrepares, youDo } = getResponsibilities(
    guide,
    view,
    selection,
  );
  const { internal, external } = getApprovals(guide, assessment);
  const others = [internal, external].filter((item) => item.state !== "none");

  return (
    <Card title="Who does what">
      <div className="grid gap-3 sm:grid-cols-2">
        <Column
          title="What your agent can do"
          hint="With access that you give it"
          icon={<AgentIcon className="size-5" />}
          look="border-agent-line bg-agent-soft"
          color="text-agent"
        >
          <Tasks tasks={agentDoes} color="text-agent" onOpen={onOpenStep} />
          {agentPrepares.length > 0 && (
            <details className="group/prepare mt-2">
              <summary className="flex items-center gap-1 rounded py-1 text-sm font-medium text-agent hover:underline">
                It can also prepare {agentPrepares.length}{" "}
                {agentPrepares.length === 1 ? "thing" : "things"} for you
                <ChevronIcon className="size-3.5 transition-transform group-open/prepare:rotate-180" />
              </summary>
              <Tasks
                tasks={agentPrepares}
                color="text-agent"
                limit={agentPrepares.length}
                onOpen={onOpenStep}
              />
            </details>
          )}
        </Column>
        <div className="flex flex-col gap-3">
          <Column
            // Without an approval below, it ends level with the agent's part.
            className="grow"
            title="What you need to do"
            hint="Your accounts, secrets and consent"
            icon={<UserIcon className="size-5" />}
            look="border-accent-line bg-accent-soft"
            color="text-accent"
          >
            <Tasks
              tasks={youDo}
              color="text-accent"
              limit={LONGEST_LIST}
              onOpen={onOpenStep}
            />
          </Column>
          {others.length > 0 && (
            <Column
              title="What requires external approval"
              hint="Outside your control"
              icon={<ShieldIcon className="size-5" />}
              look="border-caution-line bg-caution-soft"
              color="text-caution"
            >
              <ul className="space-y-1.5 text-sm">
                {others.map((approval) => (
                  <Other key={approval.kind} approval={approval} />
                ))}
              </ul>
            </Column>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Somebody outside the team who has to agree. */
function Other({ approval }: { approval: Approval }) {
  const { who, kind, condition, state } = approval;
  return (
    <li>
      <span className="font-medium text-ink">
        {who} {kind === "internal" ? "approves the app" : "reviews your app"}
      </span>
      {state === "unconfirmed" && (
        <span className="block">Not confirmed whether this applies</span>
      )}
      {condition && <span className="block">If {condition}</span>}
    </li>
  );
}

function Column({
  className = "",
  title,
  hint,
  icon,
  look,
  color,
  children,
}: {
  className?: string;
  title: string;
  hint: string;
  icon: ReactNode;
  look: string;
  color: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-lg border p-3.5 ${look} ${className}`}>
      <div className="mb-2.5 flex items-center gap-2.5">
        <span className={`rounded-md bg-white p-1.5 shadow-card ${color}`}>
          {icon}
        </span>
        <div className="leading-tight">
          <h4 className="font-semibold">{title}</h4>
          <p className="text-[13px]">{hint}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function Tasks({
  tasks,
  color,
  limit = LONGEST_LIST,
  onOpen,
}: {
  tasks: Task[];
  color: string;
  limit?: number;
  onOpen: (id: string | null) => void;
}) {
  if (tasks.length === 0) return <p className="text-sm">No step on this route.</p>;
  // Hiding a single task would save no room.
  const shown = tasks.length <= limit + 1 ? tasks : tasks.slice(0, limit);
  const hidden = tasks.length - shown.length;
  return (
    <ul className="text-sm">
      {shown.map(({ stepId, text }) => (
        <li key={stepId}>
          <button
            type="button"
            onClick={() => onOpen(stepId)}
            className="flex w-full items-start gap-2 rounded py-1 text-left text-ink hover:underline"
          >
            <Bullet className={color} />
            <span className="min-w-0">
              <Prose>{text}</Prose>
            </span>
          </button>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <button
            type="button"
            onClick={() => onOpen(tasks[limit].stepId)}
            className={`rounded py-1 pl-4 font-medium hover:underline ${color}`}
          >
            {hidden} more in the setup guide
          </button>
        </li>
      )}
    </ul>
  );
}

export function TextButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded px-1 py-0.5 text-sm font-medium text-accent hover:underline"
    >
      {children}
    </button>
  );
}
