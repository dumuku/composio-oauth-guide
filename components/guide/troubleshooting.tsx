"use client";

import type { Assessment } from "@/lib/assessment";
import type { Blocker, Guide } from "@/lib/schema";
import { nameBlocker } from "@/lib/summary";
import { describeResolver } from "@/lib/wording";
import { AlertIcon, ChevronIcon } from "../icons";
import { EvidenceNote } from "./evidence";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

/** Known problems: open the one that matches. */
export function Troubleshooting({
  problems,
  assessment,
}: {
  problems: Guide["blockers"];
  assessment: Assessment;
}) {
  const guide = useGuide();
  // What could hold up this configuration comes before what can break.
  const known: Blocker[] = [
    ...assessment.otherBlockers,
    ...problems.filter(
      (problem) =>
        ![assessment.facts.primaryBlocker, ...assessment.otherBlockers].some(
          (blocker) => blocker?.summary === problem.summary,
        ),
    ),
  ];
  if (known.length === 0) {
    return <p className="text-sm">No known problems for this route.</p>;
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white shadow-card">
      {known.map((problem) => (
        <li key={problem.summary}>
          <details className="group/problem">
            <summary className="flex items-start gap-3 px-4 py-3.5 font-medium text-ink hover:bg-paper focus-visible:-outline-offset-2 sm:px-5">
              <AlertIcon className="mt-1 shrink-0 text-caution" />
              <span className="min-w-0 flex-1">
                <Prose>{nameBlocker(problem)}</Prose>
              </span>
              <ChevronIcon className="mt-1 shrink-0 text-muted transition-transform group-open/problem:rotate-180" />
            </summary>
            <div className="max-w-prose space-y-1.5 px-4 pb-4 pl-11 text-sm sm:pl-12">
              {problem.label && (
                <p>
                  <Prose>{problem.summary}</Prose>
                </p>
              )}
              <p className="text-ink">
                <Prose>{problem.nextStep}</Prose>
              </p>
              <p className="text-muted">
                Who can resolve it:{" "}
                {describeResolver(guide, assessment, problem)}
              </p>
              <EvidenceNote evidence={problem.evidence} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
