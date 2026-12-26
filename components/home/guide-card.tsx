import Link from "next/link";
import type { Guide } from "@/lib/schema";
import { AppLogo } from "../app-logo";
import { CapabilityIcon } from "../capability-icon";
import { ArrowRightIcon, CheckIcon, KeyIcon, UncertainIcon } from "../icons";
import { StatusLabel } from "../status-label";

const MANAGED_OAUTH = {
  available: {
    text: "Managed OAuth",
    look: "bg-good-soft text-good",
    Icon: CheckIcon,
  },
  unavailable: {
    text: "Own app needed",
    look: "bg-caution-soft text-caution",
    Icon: KeyIcon,
  },
  uncertain: {
    text: "Managed OAuth unconfirmed",
    look: "bg-caution-soft text-caution",
    Icon: UncertainIcon,
  },
};

/** One app in the library. The whole panel is a link. */
export function GuideCard({ guide }: { guide: Guide }) {
  const { app, capabilities, composio, metadata } = guide;
  const managed = MANAGED_OAUTH[composio.managedOAuth.status];
  return (
    <Link
      href={`/${app.id}`}
      className="group flex h-full flex-col gap-4 rounded-xl border border-line bg-white p-5 shadow-card transition hover:border-accent hover:shadow-md @3xl:flex-row @3xl:items-center @3xl:gap-8"
    >
      <span className="flex items-center gap-3.5">
        <AppLogo name={app.name} logo={app.logo} />
        <span>
          <span className="block text-lg leading-tight font-semibold tracking-tight text-ink">
            {app.name}
          </span>
          {app.category && (
            <span className="block text-sm text-muted">{app.category}</span>
          )}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-1.5 text-sm">
        {capabilities.map(({ id, label, icon }) => (
          <span key={id} className="flex items-center gap-2 text-body">
            <CapabilityIcon icon={icon} className="shrink-0 text-muted" />
            {label}
          </span>
        ))}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-medium ${managed.look}`}
        >
          <managed.Icon className="size-3.5" />
          {managed.text}
        </span>
        <StatusLabel verification={metadata.verification} />
      </span>
      <span className="flex items-center gap-1.5 text-sm font-medium text-accent">
        Plan integration
        <ArrowRightIcon className="transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}
