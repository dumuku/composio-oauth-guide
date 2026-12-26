"use client";

import { type ReactNode, useId } from "react";
import type { Assessment } from "@/lib/assessment";
import type { Recommendation } from "@/lib/route";
import type { Route } from "@/lib/schema";
import type { Selection } from "@/lib/selection";
import {
  describeReach,
  describeRoute,
  describeTesting,
  getAdvice,
  ROUTE_ACTIONS,
  ROUTE_LABELS,
  shortenWork,
} from "@/lib/summary";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  UncertainIcon,
} from "../icons";
import { useGuide } from "./guide-context";

type Props = {
  selection: Selection;
  assessments: Assessment[];
  recommendation: Recommendation;
  view: Route;
  /** Only names and key facts, above the pages that go into detail. */
  isCompact: boolean;
  /** Opens the comparison. On a phone, it belongs next to the cards. */
  compare: ReactNode;
  onViewChange: (route: Route) => void;
  onStart: () => void;
};

/** Both routes next to each other. The one in view decides what follows. */
export function RouteCards({ assessments, compare, ...props }: Props) {
  const name = useId();
  // With one route there is nothing to switch, only the answer to show.
  if (props.isCompact && assessments.length < 2) return null;

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Route</legend>
      <div
        className={`grid gap-2.5 sm:gap-3 ${assessments.length > 1 ? (props.isCompact ? "sm:grid-cols-2" : "md:grid-cols-2") : ""}`}
      >
        {assessments.map((assessment) => (
          <RouteCard
            key={assessment.route}
            {...props}
            name={name}
            assessment={assessment}
            isOnly={assessments.length < 2}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-end sm:hidden">{compare}</div>
    </fieldset>
  );
}

function RouteCard({
  name,
  selection,
  assessment,
  recommendation,
  isOnly,
  view,
  isCompact,
  onViewChange,
  onStart,
}: Omit<Props, "assessments" | "compare"> & {
  name: string;
  assessment: Assessment;
  isOnly: boolean;
}) {
  const guide = useGuide();
  const id = useId();
  const { route, coverage, facts } = assessment;
  const { isConfirmed } = getAdvice(guide, recommendation);
  const isInView = route === view;
  const isRecommended = route === recommendation.recommended;
  const isPossible = coverage.status !== "none";
  const isFull = coverage.status === "full";
  const testing = describeTesting(guide, coverage, selection);
  // On a phone, the other route shrinks to a switch below the one in view.
  const onlyLarge = isInView ? "" : "max-sm:hidden";

  return (
    <div
      className={`relative flex flex-col rounded-xl border transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${isCompact ? "px-3 py-2.5 sm:px-4" : isInView ? "p-4 sm:px-5" : "p-4 max-sm:px-4 max-sm:py-3 sm:px-5"} ${isInView ? "border-accent bg-accent-soft inset-ring inset-ring-accent max-sm:order-first" : "border-line-strong bg-white hover:border-accent"}`}
    >
      {!isOnly && (
        // The whole card is the target. The button below lies on top of it.
        <label className="absolute inset-0 rounded-xl">
          <input
            type="radio"
            name={name}
            className="sr-only"
            aria-labelledby={`${id}-name`}
            aria-describedby={`${id}-facts`}
            checked={isInView}
            onChange={() => onViewChange(route)}
          />
        </label>
      )}
      <div className="flex items-center gap-x-2.5">
        {!isOnly && (
          <span
            className={`flex size-4.5 shrink-0 items-center justify-center rounded-full border-2 ${isInView ? "border-accent" : "border-line-strong"}`}
          >
            {isInView && <span className="size-2 rounded-full bg-accent" />}
          </span>
        )}
        <span
          id={`${id}-name`}
          className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 leading-snug font-semibold tracking-tight text-ink ${isCompact || !isInView ? "text-[15px]" : "text-lg"} ${isCompact ? "" : "sm:text-lg"}`}
        >
          {ROUTE_LABELS[route]}
          {isRecommended && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[13px] leading-snug font-medium tracking-normal text-white ${isConfirmed ? "bg-accent" : "bg-caution"}`}
            >
              {isConfirmed ? "Recommended" : "Check first"}
            </span>
          )}
        </span>
        {!isOnly && (
          <span
            aria-hidden="true"
            className={`shrink-0 text-sm font-medium ${isInView ? "text-accent" : `text-accent ${isCompact ? "" : "sm:hidden"}`}`}
          >
            {isInView ? "Selected" : "Switch"}
          </span>
        )}
      </div>
      {/* A gap already has its own line below, so it is not said twice. */}
      {!isCompact && (isFull || isRecommended) && (
        <p className={`mt-1.5 mb-3 text-[15px] leading-snug ${onlyLarge}`}>
          {describeRoute(guide, recommendation, route)}
        </p>
      )}
      <div
        className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-3 ${isCompact ? "mt-1" : isFull || isRecommended ? "mt-auto" : "mt-2"}`}
      >
        <ul
          id={`${id}-facts`}
          className={`flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm ${isInView || isCompact ? "" : "max-sm:mt-1"}`}
        >
          <li className="flex items-center gap-1.5 font-medium text-ink">
            {isFull ? (
              <CheckIcon
                className="shrink-0 text-good"
                strokeWidth={2.2}
              />
            ) : (
              <AlertIcon className="shrink-0 text-caution" />
            )}
            {describeReach(guide, coverage)}
          </li>
          {isFull && (
            <li className={`flex items-center gap-1.5 ${onlyLarge}`}>
              <ClockIcon className="text-muted" />
              {shortenWork(facts.activeWorkMinutes)} of work
            </li>
          )}
          {!isCompact && isPossible && (
            <li className={`flex items-center gap-1.5 ${onlyLarge}`}>
              {testing.isComplete ? (
                <CheckIcon className="text-good" strokeWidth={2.2} />
              ) : (
                <UncertainIcon className="text-muted" />
              )}
              {testing.text}
            </li>
          )}
        </ul>
        {!isCompact &&
          (isInView ? (
            // A route with gaps has its own way out, right below the cards.
            isFull && (
              <button
                type="button"
                onClick={onStart}
                className="relative flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[15px] font-medium text-white shadow-card transition-colors hover:bg-accent-dark max-sm:w-full"
              >
                {ROUTE_ACTIONS[route]}
                <ArrowRightIcon />
              </button>
            )
          ) : (
            <span
              aria-hidden="true"
              className="flex h-10 items-center text-[15px] font-medium text-accent max-sm:hidden"
            >
              View this route
            </span>
          ))}
      </div>
    </div>
  );
}
