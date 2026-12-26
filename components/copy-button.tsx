"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon, LinkIcon } from "./icons";

type State = "idle" | "copied" | "failed";

/** Copies a value that is safe to share. Never use it for credentials. */
export function CopyButton({
  getValue,
  label,
  icon = "copy",
  variant = "quiet",
}: {
  getValue: () => string;
  /** What gets copied, such as "Copy link". */
  label: string;
  icon?: "copy" | "link";
  variant?: "quiet" | "button" | "icon";
}) {
  const [state, setState] = useState<State>("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2400);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(getValue());
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  const Icon =
    state === "copied" ? CheckIcon : icon === "link" ? LinkIcon : CopyIcon;
  const text =
    state === "copied"
      ? "Copied"
      : state === "failed"
        ? "Could not copy"
        : label;
  const style = {
    quiet: "gap-1.5 rounded px-1.5 py-1 text-sm text-accent hover:bg-accent-soft",
    button:
      "h-9 gap-2 rounded-lg border border-line-strong bg-white px-3.5 text-sm font-medium text-ink hover:border-ink",
    icon: "size-7 justify-center rounded text-muted hover:bg-line hover:text-ink",
  }[variant];

  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex shrink-0 items-center whitespace-nowrap transition-colors ${style}`}
      aria-label={variant === "icon" ? text : undefined}
      title={variant === "icon" ? text : undefined}
    >
      <Icon />
      {variant !== "icon" && <span>{text}</span>}
      <span className="sr-only" aria-live="polite">
        {state === "idle" ? "" : text}
      </span>
    </button>
  );
}
