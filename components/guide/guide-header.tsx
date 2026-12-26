"use client";

import Link from "next/link";
import type { RefObject } from "react";
import type { Selection } from "@/lib/selection";
import { AUDIENCE_NAMES } from "@/lib/wording";
import { AppLogo } from "../app-logo";
import { AudienceIcon } from "../audience-icon";
import { CapabilityIcon } from "../capability-icon";
import { CopyButton } from "../copy-button";
import { ArrowLeftIcon, EditIcon } from "../icons";
import { StatusLabel } from "../status-label";
import { AudienceChoice, CapabilityChoice } from "./choices";
import { useGuide } from "./guide-context";

/** The app and the current configuration. Edits apply at once. */
export function GuideHeader({
  selection,
  headingRef,
  isEditing,
  getLink,
  onEditingChange,
  onSelectionChange,
}: {
  selection: Selection;
  isEditing: boolean;
  onEditingChange: (isEditing: boolean) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  getLink: () => string;
  onSelectionChange: (selection: Selection) => void;
}) {
  const { app, capabilities, metadata } = useGuide();
  const { audience } = selection;
  const chip =
    "flex items-center gap-1.5 rounded-md bg-paper px-2 py-0.5 text-sm text-ink";

  return (
    <header>
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3.5 gap-y-2.5 sm:grid-cols-[auto_auto_1fr_auto] sm:gap-y-1">
        <Link
          href="/"
          aria-label="Back to the library"
          className="row-span-2 rounded-md p-1.5 text-muted hover:bg-paper hover:text-ink max-sm:hidden"
        >
          <ArrowLeftIcon />
        </Link>
        <span className="sm:row-span-2">
          <AppLogo name={app.name} logo={app.logo} />
        </span>
        <div className="flex min-w-0 items-center gap-2.5">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="min-w-0 text-xl leading-tight font-semibold tracking-tight outline-none"
          >
            {app.name}
          </h1>
          <span className="max-sm:hidden">
            <StatusLabel verification={metadata.verification} />
          </span>
        </div>
        <div className="flex gap-2 sm:row-span-2">
          <button
            type="button"
            aria-expanded={isEditing}
            onClick={() => onEditingChange(!isEditing)}
            className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-white px-3 text-sm font-medium text-ink transition-colors hover:border-ink"
          >
            <EditIcon />
            {isEditing ? "Done" : "Edit"}
          </button>
          <CopyButton
            label="Share"
            icon="link"
            variant="button"
            getValue={getLink}
          />
        </div>
        <ul className="flex flex-wrap items-center gap-1.5 max-sm:col-span-full">
          <li className="sm:hidden">
            <StatusLabel verification={metadata.verification} />
          </li>
          <li className={chip}>
            <AudienceIcon audience={audience} className="text-muted" />
            {AUDIENCE_NAMES[audience]}
          </li>
          {capabilities
            .filter(({ id }) => selection.capabilities.includes(id))
            .map(({ id, label, icon }) => (
              <li key={id} className={chip}>
                <CapabilityIcon icon={icon} className="text-muted" />
                {label}
              </li>
            ))}
        </ul>
      </div>
      {isEditing && (
        <div className="mt-4 grid gap-4 rounded-xl border border-line bg-paper p-4">
          <CapabilityChoice
            isCompact
            keepOne
            selected={selection.capabilities}
            onChange={(next) => onSelectionChange({ audience, capabilities: next })}
          />
          <AudienceChoice
            isCompact
            selected={audience}
            onChange={(next) =>
              onSelectionChange({ ...selection, audience: next })
            }
          />
        </div>
      )}
    </header>
  );
}
