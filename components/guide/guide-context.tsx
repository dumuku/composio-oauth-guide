"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { Guide } from "@/lib/schema";

const GuideContext = createContext<Guide | null>(null);

export function GuideProvider({
  guide,
  children,
}: {
  guide: Guide;
  children: ReactNode;
}) {
  return <GuideContext value={guide}>{children}</GuideContext>;
}

/** The guide on this page. Sources and app names come from it. */
export function useGuide(): Guide {
  const guide = useContext(GuideContext);
  if (!guide) throw new Error("useGuide needs a GuideProvider");
  return guide;
}
