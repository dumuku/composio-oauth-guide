"use client";

import { formatDate, getProvider } from "@/lib/wording";
import { EvidenceLegend } from "../evidence-labels";
import { Card } from "./card";
import { Disclosure } from "./disclosure";
import { SourceLinks } from "./evidence";
import { useGuide } from "./guide-context";
import { Prose } from "./prose";

const PUBLISHERS = ["provider", "composio", "other"] as const;

/** What was tried, what was corrected and what is still unchecked. */
export function SourcesPage() {
  const guide = useGuide();
  const { attempts, corrections, notVerified, sources, metadata } = guide;

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Card title="What we tested">
          {attempts.length === 0 && (
            <p className="text-sm">
              Nothing yet. This guide is researched, not attempted.
            </p>
          )}
          {attempts.map((attempt) => (
            <div key={attempt.id} className="text-sm">
              <p>
                <Prose>{attempt.summary}</Prose>
              </p>
              <p className="mt-2">
                <span className="font-medium text-ink">What happened: </span>
                <Prose>{attempt.outcome}</Prose>
              </p>
              <Work title="What an agent did" items={attempt.agentDid} />
              <Work title="What a person did" items={attempt.humanDid} />
              <p className="mt-3 text-muted">
                Our notes are dated {formatDate(attempt.date)}.{" "}
                {attempt.providerReviewAttempted
                  ? `We also went through ${getProvider(guide)}'s review.`
                  : `We did not attempt a review by ${getProvider(guide)}.`}
              </p>
            </div>
          ))}
        </Card>
        <Card title="What we have not checked">
          <ul className="space-y-1.5 text-sm">
            {notVerified.map((item) => (
              <li key={item} className="flex gap-2.5">
                <span aria-hidden="true" className="text-muted">
                  –
                </span>
                <span>
                  <Prose>{item}</Prose>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="divide-y divide-line rounded-xl border border-line bg-white px-4 shadow-card sm:px-5">
        {corrections.length > 0 && (
          <Disclosure title="What we got wrong first, and corrected">
            <ul className="space-y-5 text-sm">
              {corrections.map(({ before, after, refs }) => (
                <li key={before} className="max-w-prose space-y-1">
                  <p>
                    <span className="font-medium text-ink">
                      We first noted:{" "}
                    </span>
                    <Prose>{before}</Prose>
                  </p>
                  <p>
                    <span className="font-medium text-ink">Correct is: </span>
                    <Prose>{after}</Prose>
                  </p>
                  <SourceLinks refs={refs} />
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
        <Disclosure title={`All ${sources.length} sources`}>
          <div className="grid gap-x-10 gap-y-6 text-sm md:grid-cols-2">
            {PUBLISHERS.map((publisher) => {
              const refs = sources
                .filter((source) => source.publisher === publisher)
                .map((source) => source.id);
              if (refs.length === 0) return null;
              return (
                <div key={publisher}>
                  <h4 className="mb-1.5 font-medium text-ink">
                    {
                      {
                        provider: getProvider(guide),
                        composio: "Composio",
                        other: "Other publishers",
                      }[publisher]
                    }
                  </h4>
                  <SourceLinks refs={refs} />
                </div>
              );
            })}
          </div>
        </Disclosure>
        <Disclosure title="What the labels mean">
          <EvidenceLegend />
          <p className="mt-5 max-w-prose text-sm">
            Times have labels of their own: Measured by us, Documented, Our
            estimate or Not known. “{metadata.verification === "verified" ? "Verified" : "Unverified"} guide” is
            something else. It says whether our final review of the whole guide
            is finished.
          </p>
        </Disclosure>
      </div>
      <p className="text-sm text-muted">
        Sources last read on {formatDate(metadata.lastResearched)}.
      </p>
    </div>
  );
}

function Work({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <p className="mt-3 font-medium text-ink">{title}</p>
      <ul className="list-disc space-y-1 pl-4">
        {items.map((item) => (
          <li key={item}>
            <Prose>{item}</Prose>
          </li>
        ))}
      </ul>
    </>
  );
}
