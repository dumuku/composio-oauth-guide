"use client";

import { useSearchParams } from "next/navigation";
import {
  startTransition,
  useEffect,
  useOptimistic,
  useRef,
  useState,
} from "react";
import { recommendRoute } from "@/lib/route";
import type { Guide, Route } from "@/lib/schema";
import {
  guideLink,
  parseSelection,
  parseTab,
  parseView,
  type Selection,
  type Tab,
} from "@/lib/selection";
import { Configure, type Draft } from "./configure";
import { GuideProvider } from "./guide-context";
import { GuideView } from "./guide-view";

/**
 * Shows the questions or the guide, depending on the address. The address is
 * the only place that holds the selection, so every state can be shared and
 * the browser's Back button works. Changing it here sends no request.
 */
export function GuideWorkspace({ guide }: { guide: Guide }) {
  const address = useSearchParams().toString();
  // The router reports a new address with a delay. A choice must show at once,
  // or a quick second click would start from the old selection and undo it.
  const [query, showQuery] = useOptimistic(address);
  const searchParams = new URLSearchParams(query);
  const params = Object.fromEntries(
    [...searchParams.keys()].map((key) => {
      const values = searchParams.getAll(key);
      return [key, values.length > 1 ? values : values[0]];
    }),
  );
  const parsed = parseSelection(params, guide);
  const view = parseView(params, guide);
  const tab = parseTab(params);

  /** Fills in the questions again when somebody goes back to them. */
  const [last, setLast] = useState<Selection | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const hasJustAnswered = useRef(false);

  useEffect(() => {
    if (parsed.status !== "ready" || !hasJustAnswered.current) return;
    hasJustAnswered.current = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    headingRef.current?.focus({ preventScroll: true });
  }, [parsed.status]);

  function go(
    how: "pushState" | "replaceState",
    selection: Selection,
    route: Route | null = null,
    nextTab: Tab = "overview",
  ) {
    setLast(selection);
    startTransition(() => {
      const link = guideLink(guide, selection, route, nextTab);
      showQuery(link.slice(link.indexOf("?")));
      window.history[how](null, "", link);
    });
  }

  if (parsed.status === "needs-input") {
    const hasAnswers =
      parsed.capabilities.length > 0 || parsed.audience !== null;
    const initial: Draft = hasAnswers
      ? parsed
      : (last ?? { capabilities: [], audience: null });
    return (
      <GuideProvider guide={guide}>
        <Configure
          key={query}
          initial={initial}
          problems={parsed.problems}
          onReady={(selection) => {
            hasJustAnswered.current = true;
            go("pushState", selection);
          }}
        />
      </GuideProvider>
    );
  }

  const { selection } = parsed;
  return (
    <GuideProvider guide={guide}>
      <GuideView
        selection={selection}
        requestedView={view}
        tab={tab}
        headingRef={headingRef}
        onSelectionChange={(next) => {
          // Another answer opens the recommended route again.
          const isSameAdvice =
            recommendRoute(guide, next).recommended ===
            recommendRoute(guide, selection).recommended;
          go("replaceState", next, isSameAdvice ? view : null, tab);
        }}
        onViewChange={(route) => go("replaceState", selection, route, tab)}
        onTabChange={(next) => go("pushState", selection, view, next)}
      />
    </GuideProvider>
  );
}
