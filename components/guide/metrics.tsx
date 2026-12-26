"use client";

import type { ReactNode, SVGProps } from "react";
import type { Assessment } from "@/lib/assessment";
import { getApprovals, getMetrics, type Approval } from "@/lib/summary";
import { ClockIcon, FlagIcon, ShieldIcon } from "../icons";
import { useGuide } from "./guide-context";

const TONES = {
  good: { box: "border-good-line bg-good-soft", text: "text-good" },
  caution: { box: "border-caution-line bg-caution-soft", text: "text-caution" },
  risk: { box: "border-risk-line bg-risk-soft", text: "text-risk" },
  neutral: { box: "border-line bg-white", text: "text-muted" },
};

/** The four answers that every developer looks for first. */
export function MetricTiles({ assessment }: { assessment: Assessment }) {
  const guide = useGuide();
  const { difficulty, effort, approval, ready } = getMetrics(
    guide,
    assessment,
  );
  const { internal, external } = getApprovals(guide, assessment);
  const deciders = [external, internal].filter((item) => item.state !== "none");

  return (
    <dl className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
      <Tile
        name="Difficulty"
        tone={
          difficulty === null
            ? "neutral"
            : ({ 1: "good", 2: "caution", 3: "risk" } as const)[difficulty.low]
        }
        icon={
          <Signal low={difficulty?.low ?? 0} high={difficulty?.high ?? 0} />
        }
        value={difficulty?.value ?? "Not rated"}
      >
        <p>{difficulty?.note ?? "It can't do everything you chose"}</p>
      </Tile>
      <Tile
        name="Your effort"
        tone="neutral"
        icon={<ClockIcon className="size-4.5 text-accent" />}
        value={effort.value}
      >
        <p>{effort.note}</p>
      </Tile>
      <Tile
        name="Approval"
        tone={approval.state === "none" ? "good" : "caution"}
        icon={<ShieldIcon className="size-4.5" />}
        value={approval.value}
      >
        {deciders.length === 0 ? (
          <p>Nobody else has to agree</p>
        ) : (
          deciders.map((item) => (
            <ApprovalLine
              key={item.kind}
              approval={item}
              isMixed={approval.state === "required"}
            />
          ))
        )}
      </Tile>
      <Tile
        name="Ready to use"
        tone={ready.isOpen ? "caution" : "neutral"}
        icon={
          <FlagIcon
            className={`size-4.5 ${ready.isOpen ? "" : "text-accent"}`}
          />
        }
        value={ready.value}
      >
        {ready.notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </Tile>
    </dl>
  );
}

/** Who decides. The condition is on the card that names everyone's part. */
function ApprovalLine({
  approval,
  isMixed,
}: {
  approval: Approval;
  isMixed: boolean;
}) {
  return (
    <p>
      {approval.who}
      {isMixed && (approval.state === "required" ? "" : ", in some cases")}
    </p>
  );
}

function Tile({
  name,
  tone,
  icon,
  value,
  children,
}: {
  name: string;
  tone: keyof typeof TONES;
  icon: ReactNode;
  value: string;
  children: ReactNode;
}) {
  const { box, text } = TONES[tone];
  return (
    <div className={`rounded-xl border p-3 shadow-card sm:p-4 ${box}`}>
      <dt className="flex items-center justify-between gap-2 text-sm font-medium text-ink">
        {name}
        <span
          className={`flex size-7 items-center justify-center rounded-lg sm:size-8 ${tone === "neutral" ? "bg-accent-soft" : "bg-white"} ${text}`}
        >
          {icon}
        </span>
      </dt>
      <dd>
        <p className="mt-0.5 text-lg leading-tight font-semibold tracking-tight text-ink sm:text-2xl">
          {value}
        </p>
        <div className="mt-1.5 text-sm leading-snug">{children}</div>
      </dd>
    </div>
  );
}

/** One bar for easy, two for moderate, three for high. Pale bars are possible. */
function Signal({
  low,
  high,
  ...props
}: { low: number; high: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width="19" height="18" viewBox="0 0 22 20" aria-hidden="true" {...props}>
      {[1, 2, 3].map((bar) => (
        <rect
          key={bar}
          x={(bar - 1) * 8}
          y={20 - bar * 6}
          width="6"
          height={bar * 6}
          rx="1.5"
          fill="currentColor"
          opacity={bar <= low ? 1 : bar <= high ? 0.3 : 0.14}
        />
      ))}
    </svg>
  );
}
