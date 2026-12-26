"use client";

import { type MouseEvent, type RefObject, useEffect, useRef, useState } from "react";
import { type Assessment, assess } from "@/lib/assessment";
import { getFirstView, recommendRoute, REQUEST_BOARDS } from "@/lib/route";
import { type Route, ROUTES } from "@/lib/schema";
import {
  guideLink,
  personalize,
  type Selection,
  type Tab,
  TABS,
} from "@/lib/selection";
import {
  getAdvice,
  getMetrics,
  getRouteWarning,
  ROUTE_LABELS,
} from "@/lib/summary";
import { AlertIcon, ExternalIcon } from "../icons";
import { CompareRoutes } from "./compare";
import { useGuide } from "./guide-context";
import { GuideHeader } from "./guide-header";
import { MetricTiles } from "./metrics";
import { OverviewDetails } from "./overview";
import { RequirementsPage } from "./requirements";
import { RouteCards } from "./route-cards";
import { RouteNotice } from "./route-notice";
import { NO_PROGRESS, SetupGuide } from "./setup";
import { SourcesPage } from "./sources";
import { Troubleshooting } from "./troubleshooting";

/** Shorter names, so that all pages fit next to each other on a phone. */
const SHORT_TAB_NAMES: Record<Tab, string> = {
  overview: "Overview",
  setup: "Setup",
  requirements: "Needs",
  troubleshooting: "Fixes",
  sources: "Sources",
};

const TAB_NAMES: Record<Tab, string> = {
  overview: "Overview",
  setup: "Setup guide",
  requirements: "Requirements",
  troubleshooting: "Troubleshooting",
  sources: "Sources",
};

/** The guide for one selection. Everything is computed here, without requests. */
export function GuideView({
  selection,
  requestedView,
  tab,
  headingRef,
  onSelectionChange,
  onViewChange,
  onTabChange,
}: {
  selection: Selection;
  /** The route that the link names, if any. */
  requestedView: Route | null;
  tab: Tab;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onSelectionChange: (selection: Selection) => void;
  onViewChange: (route: Route) => void;
  onTabChange: (tab: Tab) => void;
}) {
  const guide = useGuide();
  const { metadata } = guide;
  const [progress, setProgress] = useState(NO_PROGRESS);
  const [isEditing, setIsEditing] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const lastTab = useRef(tab);

  const recommendation = recommendRoute(guide, selection);
  const { requestBoard } = recommendation;
  const view = requestedView ?? getFirstView(recommendation);
  const coverage =
    view === "managed" ? recommendation.managed : recommendation.ownApp;
  const assessments = ROUTES.map((route) =>
    assess(guide, route, selection),
  ).filter((item): item is Assessment => item !== null);
  const assessment = assessments.find((item) => item.route === view) ?? null;
  const { stages, troubleshooting } = personalize(guide, view, selection);
  const isPossible = assessment !== null && coverage.status !== "none";
  const warning = getRouteWarning(guide, recommendation, view);

  // A new page starts at its top, also for people who use a screen reader.
  useEffect(() => {
    if (lastTab.current === tab) return;
    lastTab.current = tab;
    window.scrollTo({ top: 0, behavior: "instant" });
    pageRef.current?.focus({ preventScroll: true });
  }, [tab]);

  function openStep(id: string | null) {
    if (id) setProgress({ ...progress, openId: id });
    onTabChange("setup");
  }

  const compare = (
    <CompareRoutes
      assessments={assessments}
      recommendation={recommendation}
      view={view}
      onViewChange={onViewChange}
    />
  );
  const notice = warning && (
    <RouteNotice
      key={view}
      warning={warning}
      coverage={coverage}
      hasSteps={tab === "setup" && isPossible}
      onSwitch={onViewChange}
      onEdit={() => {
        setIsEditing(true);
        window.scrollTo({ top: 0, behavior: "instant" });
      }}
    />
  );

  return (
    <div>
      <div className="border-b border-line bg-white">
        <div className="mx-auto max-w-[76rem] px-4 pt-3.5 sm:px-8">
          <GuideHeader
            selection={selection}
            headingRef={headingRef}
            isEditing={isEditing}
            onEditingChange={setIsEditing}
            getLink={() =>
              window.location.origin + guideLink(guide, selection, view, tab)
            }
            onSelectionChange={onSelectionChange}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6">
            <nav
              aria-label="Guide"
              className="max-sm:w-full"
            >
              <ul className="flex gap-5 max-sm:justify-between max-sm:gap-1">
                {TABS.map((item) => (
                  <li key={item}>
                    <a
                      href={guideLink(guide, selection, requestedView, item)}
                      aria-current={item === tab ? "page" : undefined}
                      onClick={(event) => openTab(event, item)}
                      className={`flex h-11 items-center border-b-2 text-sm whitespace-nowrap max-sm:px-1 sm:h-12 transition-colors focus-visible:-outline-offset-2 ${item === tab ? "border-accent font-semibold text-ink" : "border-transparent font-medium text-muted hover:text-ink"}`}
                    >
                      <span className="sm:hidden">{SHORT_TAB_NAMES[item]}</span>
                      <span className="max-sm:hidden">{TAB_NAMES[item]}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="max-sm:hidden">{compare}</div>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {describeResult()}
      </p>

      <div
        ref={pageRef}
        tabIndex={-1}
        role="region"
        aria-label={TAB_NAMES[tab]}
        className="mx-auto max-w-[76rem] space-y-3 px-4 pt-3 pb-14 outline-none sm:space-y-4 sm:px-8 sm:pt-4"
      >
        {metadata.warnings.length > 0 && (
          <div className="flex gap-3 rounded-xl border border-caution-line bg-caution-soft p-4 text-sm">
            <AlertIcon className="mt-0.5 shrink-0 text-caution" />
            <div>
              <p className="font-medium text-ink">This guide has gaps</p>
              {metadata.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
          </div>
        )}
        {tab !== "sources" && (
          <RouteCards
            selection={selection}
            assessments={assessments}
            recommendation={recommendation}
            view={view}
            isCompact={tab !== "overview"}
            compare={compare}
            onViewChange={onViewChange}
            onStart={() => openStep(null)}
          />
        )}
        {renderPage()}
      </div>
    </div>
  );

  function renderPage() {
    switch (tab) {
      case "overview":
        return (
          <>
            {notice}
            {isPossible && <MetricTiles assessment={assessment} />}
            {requestBoard && <RequestLink board={requestBoard} />}
            {isPossible && (
              <OverviewDetails
                assessment={assessment}
                view={view}
                selection={selection}
                onOpenRequirements={() => onTabChange("requirements")}
                onOpenStep={openStep}
              />
            )}
          </>
        );
      case "setup":
        return (
          <>
            {notice}
            {isPossible && (
              <SetupGuide
                stages={stages}
                assessment={assessment}
                progress={progress}
                onProgress={setProgress}
              />
            )}
          </>
        );
      case "requirements":
        return (
          <RequirementsPage
            coverage={coverage}
            assessment={assessment}
            selection={selection}
          />
        );
      case "troubleshooting":
        return assessment ? (
          <Troubleshooting problems={troubleshooting} assessment={assessment} />
        ) : (
          notice
        );
      case "sources":
        return <SourcesPage />;
    }
  }

  function openTab(event: MouseEvent, next: Tab) {
    // Opening a page in a new browser tab should keep working.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (next !== tab) onTabChange(next);
  }

  /** What a screen reader announces after a change. */
  function describeResult(): string {
    const { title } = getAdvice(guide, recommendation);
    const difficulty =
      isPossible && getMetrics(guide, assessment).difficulty;
    return `${title}. ${difficulty ? `Difficulty: ${difficulty.value}, ${difficulty.note}. ` : ""}Showing: ${ROUTE_LABELS[view]}.`;
  }
}

function RequestLink({ board }: { board: keyof typeof REQUEST_BOARDS }) {
  return (
    <p className="text-sm">
      Composio has no ready-made {board === "toolkit" ? "toolkit" : "tool"} for
      this.{" "}
      <a
        href={REQUEST_BOARDS[board]}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 rounded font-medium text-accent underline underline-offset-2"
      >
        Request it
        <ExternalIcon className="size-3.5" />
      </a>{" "}
      Check existing requests first. A request is no promise.
    </p>
  );
}
