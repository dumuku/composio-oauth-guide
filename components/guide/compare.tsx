"use client";

import { useRef } from "react";
import type { Assessment } from "@/lib/assessment";
import type { Recommendation } from "@/lib/route";
import type { Route } from "@/lib/schema";
import {
  type Approval,
  describeReach,
  getApprovals,
  getCapabilityGap,
  getMetrics,
  listReasons,
  nameBlocker,
  ROUTE_LABELS,
} from "@/lib/summary";
import { CompareIcon, CrossIcon } from "../icons";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

/** Both routes next to each other, on demand. */
export function CompareRoutes({
  assessments,
  recommendation,
  view,
  onViewChange,
}: {
  assessments: Assessment[];
  recommendation: Recommendation;
  view: Route;
  onViewChange: (route: Route) => void;
}) {
  const reasons = useGuide().composio.ownAppReasons;
  const dialogRef = useRef<HTMLDialogElement>(null);
  if (assessments.length < 2) return null;
  const close = () => dialogRef.current?.close();

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        className="my-1 flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 text-sm font-medium text-ink hover:border-accent hover:text-accent"
      >
        <CompareIcon />
        Compare routes
      </button>
      <dialog
        ref={dialogRef}
        aria-label="Compare routes"
        // A click on the backdrop lands on the dialog itself.
        onClick={(event) => event.target === event.currentTarget && close()}
        className="m-auto w-[min(54rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-body shadow-2xl backdrop:bg-ink/50"
      >
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold tracking-tight">
              Compare routes
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="rounded-md p-2 text-muted hover:bg-paper hover:text-ink"
            >
              <CrossIcon />
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {assessments.map((assessment) => (
              <RouteFacts
                key={assessment.route}
                assessment={assessment}
                isRecommended={assessment.route === recommendation.recommended}
                isInView={assessment.route === view}
                onOpen={() => {
                  close();
                  onViewChange(assessment.route);
                }}
              />
            ))}
          </div>
          <p className="mt-4 text-sm">
            {reasons && (
              <>
                <span className="font-medium text-ink">
                  Use your own app for
                </span>{" "}
                {listReasons(reasons)}.{" "}
              </>
            )}
            If you change the route later, everyone has to connect once more.
          </p>
        </div>
      </dialog>
    </>
  );
}

function RouteFacts({
  assessment,
  isRecommended,
  isInView,
  onOpen,
}: {
  assessment: Assessment;
  isRecommended: boolean;
  isInView: boolean;
  onOpen: () => void;
}) {
  const guide = useGuide();
  const { coverage, facts, route } = assessment;
  const { difficulty, effort, approval, ready } = getMetrics(guide, assessment);
  const { internal, external } = getApprovals(guide, assessment);
  const isPossible = coverage.status !== "none";
  const state = {
    none: "None",
    conditional: "Maybe",
    required: "Required",
    unconfirmed: "Not confirmed",
  };
  const when = ({ condition }: Approval) =>
    condition ? `If ${condition}` : undefined;
  type Row = [name: string, value: string, note?: string];
  const approvals: Row[] =
    approval.state === "none"
      ? [["Approval", "None"]]
      : [
          [`${internal.who} approval`, state[internal.state], when(internal)],
          [`${external.who} review`, state[external.state], when(external)],
        ];
  const rows: Row[] = [
    ["Your selection", describeReach(guide, coverage)],
    ...(isPossible
      ? ([
          [
            "Difficulty",
            difficulty?.value ?? "Not rated",
            difficulty?.note,
          ],
          ["Your effort", effort.value, effort.note],
          ...approvals,
          [
            "Ready to use",
            ready.value,
            ready.notes.join(". "),
          ],
          [
            "Main blocker",
            getCapabilityGap(guide, coverage)?.label ??
              (facts.primaryBlocker
                ? nameBlocker(facts.primaryBlocker)
                : "None known"),
          ],
        ] satisfies Row[])
      : ([
          ["Why not", coverage.items[0]?.reason ?? "Not available"],
        ] satisfies Row[])),
  ];
  return (
    <section
      className={`flex flex-col rounded-xl border p-4 ${isRecommended ? "border-accent-line bg-accent-soft" : "border-line bg-white"}`}
    >
      <p className="flex min-h-5 gap-3 text-[13px] font-medium">
        {isRecommended && <span className="text-accent">Recommended</span>}
        {isInView && <span className="text-muted">Selected</span>}
      </p>
      <h3 className="text-lg font-semibold tracking-tight">
        {ROUTE_LABELS[route]}
      </h3>
      <dl className="mt-3 mb-4 divide-y divide-ink/8 text-sm">
        {rows.map(([term, value, note]) => (
          <div key={term} className="flex justify-between gap-4 py-2">
            <dt className="shrink-0 max-w-[45%]">{term}</dt>
            <dd className="text-right">
              <span className="font-semibold text-ink">
                <Prose>{value}</Prose>
              </span>
              {note && <span className="block text-muted">{note}</span>}
            </dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        disabled={isInView}
        onClick={onOpen}
        className="mt-auto h-10 rounded-lg border border-line-strong bg-white text-sm font-medium text-ink enabled:hover:border-ink disabled:border-transparent disabled:bg-transparent disabled:text-muted"
      >
        {isInView ? "In view now" : "View this route"}
      </button>
    </section>
  );
}
