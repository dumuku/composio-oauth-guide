import type { ReactNode } from "react";
import { ChevronIcon } from "../icons";

/** Details that a reader can open when they matter. */
export function Disclosure({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="group/disclosure">
      <summary className="flex items-center justify-between gap-4 rounded py-3.5 font-medium text-ink hover:text-accent">
        {title}
        <ChevronIcon className="shrink-0 text-muted transition-transform group-open/disclosure:rotate-180" />
      </summary>
      <div className="pt-1 pb-5">{children}</div>
    </details>
  );
}
