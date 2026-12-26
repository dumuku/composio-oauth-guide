"use client";

import type { RouteCoverage } from "@/lib/route";
import type { Route } from "@/lib/schema";
import type { RouteWarning } from "@/lib/summary";
import {
  AlertIcon,
  ArrowRightIcon,
  ChevronIcon,
  UncertainIcon,
} from "../icons";
import { CoverageList } from "./coverage";
import { Prose } from "./prose";

/** Says that a route does not do everything, and offers the way out. */
export function RouteNotice({
  warning,
  coverage,
  hasSteps = false,
  onSwitch,
  onEdit,
}: {
  warning: RouteWarning;
  coverage: RouteCoverage;
  /** The steps of this route follow, although they do not cover everything. */
  hasSteps?: boolean;
  onSwitch: (route: Route) => void;
  onEdit: () => void;
}) {
  const { kind, title, text, switchTo } = warning;
  const Icon = kind === "unconfirmed" ? UncertainIcon : AlertIcon;
  const primary =
    "flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-[15px] font-medium text-white shadow-card transition-colors hover:bg-accent-dark max-sm:w-full";
  const secondary =
    "h-10 rounded-lg border border-line-strong bg-white px-4 text-[15px] font-medium text-ink transition-colors hover:border-ink max-sm:w-full";

  return (
    <section
      aria-label="Limits of this route"
      className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-caution-line bg-caution-soft p-4"
    >
      <div className="flex min-w-0 flex-1 basis-96 gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-caution" />
        <div className="min-w-0">
          <h3 className="leading-snug font-semibold text-ink">{title}</h3>
          <p className="mt-0.5 text-sm">
            <Prose>{text}</Prose>
          </p>
          {hasSteps && (
            <p className="mt-1 text-sm">
              {kind === "unconfirmed"
                ? "The steps below may not be enough for everything you chose."
                : "The steps below cover only the part that works."}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 max-sm:w-full">
        {switchTo && (
          <button
            type="button"
            onClick={() => onSwitch(switchTo)}
            className={primary}
          >
            {switchTo === "own-app"
              ? "Switch to your own app"
              : "Switch to managed OAuth"}
            <ArrowRightIcon />
          </button>
        )}
        <button
          type="button"
          onClick={onEdit}
          className={switchTo ? secondary : primary}
        >
          Change what you chose
        </button>
      </div>
      {/* Without another route to take, the ways out are the main point. */}
      <details className="group/gaps w-full text-sm" open={switchTo === null}>
        <summary className="inline-flex items-center gap-1 rounded py-1 font-medium text-accent hover:underline">
          {kind === "unconfirmed"
            ? "What is not confirmed yet"
            : "What is not covered yet"}
          <ChevronIcon className="size-3.5 transition-transform group-open/gaps:rotate-180" />
        </summary>
        <div className="mt-2 rounded-lg border border-caution-line bg-white px-4 py-3">
          <CoverageList coverage={coverage} onlyGaps />
        </div>
      </details>
    </section>
  );
}
