"use client";

import { Fragment, type ReactNode, useId } from "react";
import { AUDIENCES, type Audience } from "@/lib/schema";
import { AUDIENCE_NAMES, nameScope } from "@/lib/wording";
import { AudienceIcon } from "../audience-icon";
import { CapabilityIcon } from "../capability-icon";
import { CheckIcon } from "../icons";
import { useGuide } from "./guide-context";

const AUDIENCE_HINTS: Record<Audience, string> = {
  personal: "Testing or personal use",
  internal: "People in my organization",
  external: "People outside my organization",
};

/** What the agent should do. Several answers are possible. */
export function CapabilityChoice({
  selected,
  onChange,
  isCompact = false,
  keepOne = false,
}: {
  selected: string[];
  onChange: (capabilities: string[]) => void;
  isCompact?: boolean;
  /** Without any capability there would be nothing to assess. */
  keepOne?: boolean;
}) {
  const guide = useGuide();
  return (
    <Choices
      group="capabilities"
      question="What should your agent do?"
      hint="Choose all that apply"
      isCompact={isCompact}
    >
      {guide.capabilities.map(({ id, label, scopes, icon }) => {
        const isSelected = selected.includes(id);
        return (
          <Choice
            key={id}
            type="checkbox"
            label={label}
            hint={scopes.map(({ id: scope }, index) => (
              // A line breaks between two scopes first, and within one only if
              // it is longer than the card.
              <Fragment key={scope}>
                {index > 0 && " "}
                <span className="inline-block max-w-full">
                  {nameScope(guide, scope)}
                  {index < scopes.length - 1 && ","}
                </span>
              </Fragment>
            ))}
            isCode
            icon={<CapabilityIcon icon={icon} className="size-5" />}
            isCompact={isCompact}
            isSelected={isSelected}
            isLocked={keepOne && isSelected && selected.length === 1}
            onChange={() =>
              onChange(
                isSelected
                  ? selected.filter((item) => item !== id)
                  : [...selected, id],
              )
            }
          />
        );
      })}
    </Choices>
  );
}

/** Who connects an account. Exactly one answer. */
export function AudienceChoice({
  selected,
  onChange,
  isCompact = false,
}: {
  selected: Audience | null;
  onChange: (audience: Audience) => void;
  isCompact?: boolean;
}) {
  const name = useId();
  return (
    <Choices group="audience" question="Who will use it?" isCompact={isCompact}>
      {AUDIENCES.map((audience) => (
        <Choice
          key={audience}
          type="radio"
          name={name}
          label={AUDIENCE_NAMES[audience]}
          hint={AUDIENCE_HINTS[audience]}
          icon={<AudienceIcon audience={audience} className="size-5" />}
          isCompact={isCompact}
          isSelected={audience === selected}
          onChange={() => onChange(audience)}
        />
      ))}
    </Choices>
  );
}

function Choices({
  group,
  question,
  hint,
  isCompact,
  children,
}: {
  group: string;
  question: string;
  hint?: string;
  isCompact: boolean;
  children: ReactNode;
}) {
  return (
    <fieldset data-group={group} className="min-w-0">
      <legend
        className={`font-semibold tracking-tight text-ink ${isCompact ? "mb-2 text-sm" : "mb-3 text-lg"}`}
      >
        {question}
        {hint && (
          <span className="ml-2 text-sm font-normal tracking-normal text-muted">
            {hint}
          </span>
        )}
      </legend>
      <div
        className={
          isCompact ? "flex flex-wrap gap-2" : "grid grid-cols-1 gap-3 sm:grid-cols-3"
        }
      >
        {children}
      </div>
    </fieldset>
  );
}

function Choice({
  type,
  name,
  label,
  hint,
  isCode = false,
  icon,
  isCompact,
  isSelected,
  isLocked = false,
  onChange,
}: {
  type: "checkbox" | "radio";
  name?: string;
  label: string;
  hint: ReactNode;
  isCode?: boolean;
  icon: ReactNode;
  isCompact: boolean;
  isSelected: boolean;
  isLocked?: boolean;
  onChange: () => void;
}) {
  const id = useId();
  return (
    <label
      title={isLocked ? "Keep at least one selected" : undefined}
      className={`relative flex max-w-full min-w-0 rounded-xl border transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
        isCompact
          ? "min-h-10 items-center gap-2 px-3 text-sm"
          : "items-center gap-3 p-4 sm:flex-col sm:items-start"
      } ${
        isSelected
          ? "border-accent bg-accent-soft inset-ring inset-ring-accent"
          : "border-line-strong bg-white hover:border-ink"
      }`}
    >
      <input
        type={type}
        name={name}
        className="sr-only"
        checked={isSelected}
        disabled={isLocked}
        aria-describedby={isCompact ? undefined : id}
        onChange={onChange}
      />
      <span
        className={`flex shrink-0 items-center justify-center transition-colors ${
          isCompact
            ? isSelected
              ? "text-accent"
              : "text-muted"
            : `size-10 rounded-lg ${isSelected ? "bg-accent text-white" : isCode ? "bg-agent-soft text-agent" : "bg-accent-soft text-accent"}`
        }`}
      >
        {icon}
      </span>
      <span
        className={`max-w-full min-w-0 wrap-anywhere ${isCompact ? "" : "max-sm:pr-7"}`}
      >
        <span
          className={`block leading-snug text-ink ${isCompact ? "font-medium" : "font-semibold"}`}
        >
          {label}
        </span>
        {!isCompact && (
          <span
            id={id}
            className={`mt-0.5 block text-muted ${isCode ? "font-mono text-[13px]" : "text-sm"}`}
          >
            {hint}
          </span>
        )}
      </span>
      <span
        className={`flex size-5 shrink-0 items-center justify-center border ${type === "radio" ? "rounded-full" : "rounded-md"} ${
          isCompact ? "-mr-1" : "absolute top-4 right-4"
        } ${isSelected ? "border-accent bg-accent text-white" : "border-line-strong bg-white text-transparent"}`}
      >
        <CheckIcon className="size-3.5" strokeWidth={2.4} />
      </span>
    </label>
  );
}
