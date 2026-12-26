"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { Audience } from "@/lib/schema";
import type { Selection, SelectionProblem } from "@/lib/selection";
import { describeLinkProblem } from "@/lib/wording";
import { AppLogo } from "../app-logo";
import { AlertIcon, ArrowLeftIcon, ArrowRightIcon } from "../icons";
import { StatusLabel } from "../status-label";
import { AudienceChoice, CapabilityChoice } from "./choices";
import { useGuide } from "./guide-context";

export type Draft = { capabilities: string[]; audience: Audience | null };

/** Asks what the agent should do and who will use it. */
export function Configure({
  initial,
  problems,
  onReady,
}: {
  initial: Draft;
  problems: SelectionProblem[];
  onReady: (selection: Selection) => void;
}) {
  const { app, metadata } = useGuide();
  const [draft, setDraft] = useState(initial);
  const [isChecked, setIsChecked] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const isMissing = {
    capabilities: draft.capabilities.length === 0,
    audience: draft.audience === null,
  };

  function submit() {
    setIsChecked(true);
    const { audience } = draft;
    if (isMissing.capabilities || audience === null) {
      const group = isMissing.capabilities ? "capabilities" : "audience";
      formRef.current
        ?.querySelector<HTMLInputElement>(`[data-group=${group}] input`)
        ?.focus();
      return;
    }
    onReady({ capabilities: draft.capabilities, audience });
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded py-1 text-sm text-muted hover:text-ink"
      >
        <ArrowLeftIcon />
        Library
      </Link>

      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="mt-3 rounded-2xl border border-line bg-white shadow-card"
      >
        <header className="flex flex-wrap items-center gap-3.5 border-b border-line px-5 py-4 sm:px-7">
          <AppLogo name={app.name} logo={app.logo} />
          <h1 className="flex-1 text-xl font-semibold tracking-tight">
            Plan your {app.name} integration
          </h1>
          <StatusLabel verification={metadata.verification} />
        </header>

        <div className="space-y-7 px-5 py-6 sm:px-7">
          {problems.length > 0 && (
            <div
              role="alert"
              className="flex gap-3 rounded-lg border border-caution-line bg-caution-soft p-3.5 text-sm"
            >
              <AlertIcon className="mt-0.5 shrink-0 text-caution" />
              <div>
                <p className="font-medium text-ink">
                  This link needs a small correction
                </p>
                {problems.map((problem) => (
                  <p key={problem}>{describeLinkProblem(problem)}</p>
                ))}
              </div>
            </div>
          )}

          <div>
            <CapabilityChoice
              selected={draft.capabilities}
              onChange={(capabilities) => setDraft({ ...draft, capabilities })}
            />
            {isChecked && isMissing.capabilities && (
              <FormError>Choose at least one action.</FormError>
            )}
          </div>
          <div>
            <AudienceChoice
              selected={draft.audience}
              onChange={(audience) => setDraft({ ...draft, audience })}
            />
            {isChecked && isMissing.audience && (
              <FormError>Choose who will use it.</FormError>
            )}
          </div>
        </div>

        <footer className="flex justify-end border-t border-line px-5 py-4 sm:px-7">
          <button
            type="submit"
            className="flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 font-medium text-white transition-colors hover:bg-accent-dark max-sm:w-full"
          >
            View integration plan
            <ArrowRightIcon />
          </button>
        </footer>
      </form>
    </div>
  );
}

function FormError({ children }: { children: string }) {
  return (
    <p
      role="alert"
      className="mt-2.5 flex items-center gap-2 text-sm font-medium text-risk"
    >
      <AlertIcon />
      {children}
    </p>
  );
}
