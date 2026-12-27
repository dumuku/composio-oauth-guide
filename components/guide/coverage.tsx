"use client";

import type { RouteCoverage } from "@/lib/route";
import type { Capability } from "@/lib/schema";
import { findReasonEvidence } from "@/lib/wording";
import { AlertIcon, CheckIcon, CrossIcon, ExternalIcon } from "../icons";
import { EvidenceNote } from "./evidence";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

const PROXY_DOCS =
  "https://docs.composio.dev/docs/authentication/managed-auth-for-custom-tools";

/** What one route can and cannot do of everything that was selected. */
export function CoverageList({
  coverage,
  onlyGaps = false,
}: {
  coverage: RouteCoverage;
  onlyGaps?: boolean;
}) {
  const guide = useGuide();
  const items = coverage.items.filter(
    // The conflict below explains the actions that only clash with each other.
    ({ status }) => !onlyGaps || !["covered", "conflict"].includes(status),
  );

  return (
    <div className="space-y-4">
      <ul className="divide-y divide-line *:first:pt-0 *:last:pb-0">
        {items.map((item) => {
          const capability = guide.capabilities.find(
            ({ id }) => id === item.capabilityId,
          );
          if (!capability) return null;
          const isCovered = item.status === "covered";
          const Icon = isCovered
            ? CheckIcon
            : item.status === "not-covered"
              ? CrossIcon
              : AlertIcon;
          const evidence = findReasonEvidence(guide, item);

          return (
            <li key={item.capabilityId} className="flex gap-3 py-4">
              <Icon
                className={`mt-1 shrink-0 ${isCovered ? "text-good" : "text-caution"}`}
                strokeWidth={2}
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-3 font-medium text-ink">
                  {capability.label}
                  <span
                    className={`text-sm font-normal ${isCovered ? "text-good" : "text-caution"}`}
                  >
                    {
                      {
                        covered: "Covered",
                        "not-covered": "Not covered",
                        uncertain: "Not confirmed",
                        conflict: "Not together with the rest",
                      }[item.status]
                    }
                  </span>
                </p>
                <p className="mt-0.5 text-sm">
                  <Prose>{item.reason}</Prose>
                </p>
                {!isCovered && item.nextStep && (
                  <p className="mt-1.5 text-sm">
                    <span className="font-medium text-ink">Next step: </span>
                    <Prose>{item.nextStep}</Prose>
                  </p>
                )}
                <ToolNote capability={capability} />
                {evidence && <EvidenceNote evidence={evidence} />}
                {capability.prerequisites.length > 0 && (
                  <details className="group/more text-sm">
                    <summary className="-ml-1.5 inline-flex rounded px-1.5 py-1 text-accent hover:bg-accent-soft">
                      {capability.prerequisites.length === 1
                        ? "One thing to know"
                        : `${capability.prerequisites.length} things to know`}
                    </summary>
                    <ul className="mt-1 mb-2 space-y-3 border-l-2 border-line-strong pl-3.5">
                      {capability.prerequisites.map(({ text, evidence }) => (
                        <li key={text}>
                          <Prose>{text}</Prose>
                          <EvidenceNote evidence={evidence} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {coverage.conflicts.map((conflict) => (
        <div
          key={conflict.reason}
          className="rounded-xl border border-caution-line bg-caution-soft p-4 text-sm"
        >
          <p className="font-medium text-ink">
            One connection can&apos;t do these together
          </p>
          <p className="mt-0.5">
            <Prose>{conflict.reason}</Prose>
          </p>
          <p className="mt-2 font-medium text-ink">Ways out</p>
          <ul className="list-disc space-y-1 pl-5">
            {conflict.resolutions.map((resolution) => (
              <li key={resolution}>
                <Prose>{resolution}</Prose>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** A missing ready-made tool costs extra work, but rules nothing out. */
function ToolNote({ capability: { action } }: { capability: Capability }) {
  const guide = useGuide();
  if (action.kind === "native") return null;
  // The proxy works through a connected toolkit. The reason above says so.
  if (guide.composio.toolkit.status === "missing") return null;
  return (
    <p className="mt-1.5 text-sm">
      {action.kind === "proxy"
        ? "Composio has no ready-made tool for this. "
        : "We could not confirm a ready-made Composio tool for this. "}
      You can still call the app&apos;s API through Composio&apos;s
      authenticated proxy
      {action.kind === "proxy" && action.endpoint ? (
        <>
          , at{" "}
          <code className="font-mono text-[0.92em] break-all text-ink">
            {action.endpoint}
          </code>
        </>
      ) : null}
      . That means extra work: you write the request and handle the response
      yourself.{" "}
      <a
        href={PROXY_DOCS}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-baseline gap-1 rounded text-accent underline underline-offset-2"
      >
        How the proxy works
        <ExternalIcon className="size-3.5 translate-y-0.5" />
      </a>
    </p>
  );
}
