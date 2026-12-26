"use client";

import type { Estimate, Evidence } from "@/lib/schema";
import { formatDate, TIME_LABELS } from "@/lib/wording";
import { EVIDENCE_LABELS } from "../evidence-labels";
import {
  ChevronIcon,
  DocumentedIcon,
  EstimateIcon,
  ExternalIcon,
  TestedIcon,
  UncertainIcon,
} from "../icons";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

/** Only for generated guides. A search result alone settles nothing. */
const VISITS = {
  read: "opened",
  application: "read by this app",
  search: "only in search results",
};

/** Links to the sources behind a claim. Attempts are described, not linked. */
export function SourceLinks({ refs }: { refs: string[] }) {
  const { sources } = useGuide();
  const cited = sources.filter((source) => refs.includes(source.id));
  if (cited.length === 0) return null;
  return (
    <ul className="space-y-1">
      {cited.map((source) => (
        <li key={source.id}>
          <a
            href={source.url}
            target="_blank"
            rel="noreferrer"
            className="rounded text-accent underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
          >
            {source.title}
            <ExternalIcon className="ml-1.5 inline size-3.5 align-[-2px]" />
          </a>
          {source.via && (
            <span className="ml-1.5 text-muted">{VISITS[source.via]}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A label that opens the test, the source or the reasoning behind a claim. */
export function EvidenceNote({ evidence }: { evidence: Evidence }) {
  const { attempts } = useGuide();
  const { name, Icon, color } = EVIDENCE_LABELS[evidence.label];
  const cited = attempts.filter((attempt) => evidence.refs.includes(attempt.id));

  return (
    <details className="group/evidence text-sm">
      <summary
        className={`-ml-1.5 inline-flex items-center gap-1.5 rounded px-1.5 py-1 hover:bg-ink/5 ${color}`}
      >
        <Icon className="shrink-0" />
        {name}
        <ChevronIcon className="size-3.5 text-muted transition-transform group-open/evidence:rotate-180" />
      </summary>
      <div className="mt-1 mb-2 space-y-2 border-l-2 border-line-strong pl-3.5">
        {evidence.label === "inferred" && (
          <p>
            <Prose>{evidence.reasoning}</Prose>
          </p>
        )}
        {evidence.label === "uncertain" && (
          <p>
            The sources we found do not settle this. The text next to this label
            says how to check it.
          </p>
        )}
        {evidence.label === "tested" &&
          cited.map((attempt) => (
            <p key={attempt.id}>
              <Prose>{`${attempt.summary} ${attempt.outcome}`}</Prose>{" "}
              <span className="text-muted">
                (Notes dated {formatDate(attempt.date)})
              </span>
            </p>
          ))}
        <SourceLinks refs={evidence.refs} />
      </div>
    </details>
  );
}

const TIME_ICONS: Record<Estimate["label"], typeof EstimateIcon> = {
  observed: TestedIcon,
  documented: DocumentedIcon,
  estimated: EstimateIcon,
  unknown: UncertainIcon,
};

/** Says whether a time was measured, documented or estimated, and why. */
export function TimeNote({ estimate }: { estimate: Estimate }) {
  const Icon = TIME_ICONS[estimate.label];
  return (
    <details className="group/evidence text-sm">
      <summary className="-ml-1.5 inline-flex items-center gap-1.5 rounded px-1.5 py-1 text-muted hover:bg-ink/5 hover:text-ink">
        <Icon className="shrink-0" />
        {TIME_LABELS[estimate.label]}
        <ChevronIcon className="size-3.5 transition-transform group-open/evidence:rotate-180" />
      </summary>
      <div className="mt-1 mb-1 space-y-2">
        <p>
          <Prose>{estimate.basis}</Prose>
        </p>
        <SourceLinks refs={estimate.refs} />
      </div>
    </details>
  );
}
