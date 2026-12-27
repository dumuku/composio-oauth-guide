"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Lookup, ResearchResult, Starter } from "@/lib/research-events";
import { readRun, type Entry, clock } from "./research-stream";
import { Activity, Established, Running, Timeout } from "./research-progress";
import type { AppQuery } from "@/lib/match";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  ExternalIcon,
  UncertainIcon,
} from "../icons";

export type { Progress, ResearchEvent, ResearchResult } from "@/lib/research-events";

const ADDRESS = "/api/research";

type State =
  | { status: "checking" | "offline" }
  | { status: "offer"; limit: number }
  | { status: "running"; entries: Entry[]; start: number; contact: number }
  | { status: "done"; entries: Entry[]; elapsed: number; result: ResearchResult | null };

type Guard = { acquire: () => boolean; release: () => void; clear: () => void };

/**
 * The line below the headline. It mentions research only once the server has
 * confirmed that it is switched on, because this page is built in advance.
 */
export function HomeIntro() {
  const [canResearch, setCanResearch] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetch(ADDRESS)
      .then((response) => (response.ok ? response.json() : null))
      .then((status) => {
        if (isMounted) setCanResearch(status?.canResearch === true);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <p className="mt-3 mb-7 max-w-2xl text-lg text-white/75">
      {canResearch
        ? "Choose an existing guide, or enter an app name or website to research its OAuth setup."
        : "Choose an existing guide to see its effort, approvals and blockers."}
    </p>
  );
}

/**
 * For an app without a prepared guide. It looks for a generated guide first,
 * and starts research only when the visitor asks for it.
 */
export function LiveResearch({
  guard,
  query,
  startsNow,
  onOpen,
  onChoose,
}: {
  guard: Guard;
  query: AppQuery;
  /** The visitor already chose this app from a list of candidates. */
  startsNow: boolean;
  onOpen: (id: string) => void;
  onChoose: (domain: string) => void;
}) {
  const [state, setState] = useState<State>({ status: "checking" });
  const generation = useRef(0);
  const limit = useRef(0);
  const alreadyStarted = useRef(false);
  const [check, setCheck] = useState("");
  const [plan, setPlan] = useState<Starter | null>(null);
  const quick = plan && <QuickSetup plan={plan} domain={query.kind === "domain"} />;
  useEffect(() => {
    const controller = new AbortController();
    const active = generation;
    const id = ++active.current;
    lookUp(query.value).then((found) => {
      if (id !== generation.current) return;
      if (!found) return setState({ status: "offline" });
      if (found.status === "match") return onOpen(found.id);
      if (found.status === "miss") {
        fetch(`${ADDRESS}?starter=1&app=${encodeURIComponent(query.value)}`, {
          signal: controller.signal,
        }).then(r => r.ok ? r.json() : null)
          .then(data => { if (!controller.signal.aborted && data?.url) setPlan(data); })
          .catch(() => {});
      }
      limit.current =
        found.status === "miss" && found.canResearch ? (found.timeoutMs ?? 0) : 0;
      if (limit.current && startsNow && !alreadyStarted.current) {
        alreadyStarted.current = true;
        return start();
      }
      setState({ status: "offer", limit: limit.current });
    });
    return () => {
      active.current++;
      controller.abort();
    };
    // A new query mounts a new instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function start() {
    if (!guard.acquire()) return;
    const id = ++generation.current;
    const started = performance.now();
    const entries: Entry[] = [];
    setState({ status: "running", start: started, contact: started, entries: [] });
    try {
      const result = await readRun(
        (signal) =>
          fetch(ADDRESS, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ app: query.value }),
            signal,
          }),
        limit.current,
        (event) => {
          if (generation.current !== id) return;
          const contact = performance.now();
          if (event.type !== "heartbeat") entries.push({ event, at: contact - started });
          setState({ status: "running", start: started, contact, entries: [...entries] });
        },
      );
      if (generation.current === id)
        setState({
          status: "done",
          entries,
          elapsed: performance.now() - started,
          result,
        });
    } finally {
      guard.release();
    }
  }
  async function checkSaved() {
    const id = ++generation.current;
    setCheck("Checking…");
    const found = await lookUp(query.value);
    if (generation.current !== id) return;
    if (found?.status === "match") return onOpen(found.id);
    setCheck(
      found
        ? "No saved guide yet. Check again later."
        : "Couldn’t check for a saved guide.",
    );
  }
  if (state.status === "checking") return <p>Looking for a guide…</p>;
  if (state.status === "offline")
    return <p>Couldn’t check for a guide. Check your connection and try again.</p>;
  if (state.status === "offer")
    return state.limit ? (
      <>
        <h2 className="text-lg font-semibold text-ink [overflow-wrap:anywhere]">
          Create an OAuth guide for {query.value}?
        </h2>
        <p className="mt-1">
          Check Composio support, required permissions and approval steps against public
          documentation.
        </p>
        <p className="mt-3 font-medium text-ink">
          Research limit {clock(state.limit)} · AI-generated, unverified
        </p>
        <p className="mt-2 text-muted">
          For adult developers. Enter public app names or domains only. We share them with Tavily and Google AI
          services. Guides are public. Keep this tab open during research.
        </p>
        <Button onClick={start}>Research OAuth setup</Button>
        {quick}
      </>
    ) : (
      <><SwitchedOff />{quick}</>
    );
  if (state.status === "running")
    return (
      <><Running
        entries={state.entries}
        start={state.start}
        contact={state.contact}
        limit={limit.current}
      />{quick}</>
    );
  if (state.status !== "done") return null;
  const { result, entries, elapsed } = state;
  const failed = result?.kind === "failed" ? result.reason : null;
  const unknown = !result || failed === "running";
  const retry = failed && FAILURES[failed].canRetry && !unknown;
  return (
    <>
      {unknown ? (
        <>
          <h2 className="font-semibold text-ink">
            {result ? "Research already in progress" : "Connection interrupted"}
          </h2>
          <p className="mt-1">
            Research may still be running. You can check for a saved guide without
            starting another run.
          </p>
          <Button onClick={checkSaved}>Check for saved guide</Button>
          <p role="status">{check}</p>
        </>
      ) : failed === "timeout" ? (
        <Timeout entries={entries} name={query.value} elapsed={elapsed} />
      ) : (
        <Result result={result} name={query.value} onChoose={onChoose} />
      )}
      {!unknown && failed && <Established entries={entries} />}
      {(unknown || failed || result?.kind === "unclear") && quick}
      <Activity
        entries={entries}
        domain={query.kind === "domain" &&
          (failed === "service" || failed === "timeout" || failed === "quota")
          ? query.value : undefined}
      />
      {retry && (
        <>
          <Button onClick={start}>Retry research</Button>
          <p className="mt-1 text-xs text-muted">
            Starts a new run from the beginning and uses one more of your 5 runs per 24
            hours.
            {/* Without a stage, the server refused before it counted a run. */}
            {entries.some(({ event }) => event.type === "stage") &&
              " The run that just ended counts too."}
          </p>
        </>
      )}
      <button
        className="mt-2 py-2 font-medium text-accent hover:underline"
        type="button"
        onClick={guard.clear}
      >
        Search another app
      </button>
    </>
  );
}

function QuickSetup({ plan, domain }: { plan: Starter; domain: boolean }) {
  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-ink [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{plan.name} · Quick setup</h3>
        <a href={plan.url} target="_blank" rel="noreferrer" className="text-accent hover:underline">
          Composio docs <ExternalIcon className="inline size-3.5" />
        </a>
      </div>
      {domain && <p className="mt-1 text-muted">Possible name match. Confirm the toolkit belongs to your app.</p>}
      <p className="mt-2 font-medium">{plan.managed
        ? "Managed OAuth is available. Check scope coverage first."
        : "Composio lists OAuth 2.0 without managed credentials."}</p>
      <ol className="mt-2 list-decimal space-y-1.5 pl-5">
        <li>{plan.managed
          ? "Compare your action’s required scopes with the managed configuration. If covered, skip app registration. Otherwise, use your own OAuth app."
          : "Create a custom auth configuration in Composio. Register your OAuth app with the provider using Composio’s exact redirect URL. Enter credentials only in the auth configuration."}</li>
        <li>Connect a test account and review the permissions before granting access.</li>
        <li>{plan.action
          ? <>Check the inputs for <code className="font-medium">{plan.action}</code>. If in scope, run it on test data and compare the result with {plan.name}.</>
          : "Test a permitted read action and compare the result with the app."}</li>
      </ol>
      <p className="mt-2 text-muted">Toolkit summary only. Exact scopes, admin approval and review times are unconfirmed.</p>
    </section>
  );
}

function SwitchedOff() {
  return (
    <p className="mt-1">
      Live research is unavailable in this location or the service is offline. Check{" "}
      <a
        href="https://docs.composio.dev/toolkits/managed-auth"
        className="text-accent underline underline-offset-2"
      >
        Composio&apos;s managed apps
      </a>{" "}
      instead.
    </p>
  );
}

function Button({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-3 flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-[15px] font-medium text-white shadow-card transition-colors hover:bg-accent-dark"
    >
      {children}
      <ArrowRightIcon />
    </button>
  );
}

const FAILURES: Record<
  Extract<ResearchResult, { kind: "failed" }>["reason"],
  { title: string; text: string; canRetry: boolean }
> = {
  disabled: {
    title: "Live research is switched off here",
    text: "The guides in the library still work.",
    canRetry: false,
  },
  budget: {
    title: "Not enough of today's research budget is left",
    text: "The next step could cost more than what remains, so it did not start. The budget is renewed at midnight UTC. The guides in the library still work.",
    canRetry: false,
  },
  "run-limit": {
    title: "This guide reached its spending limit",
    text: "Each guide has a limit of its own, and the next step could exceed it. No guide was saved. Trying again would end the same way.",
    canRetry: false,
  },
  blocked: {
    title: "Live research is paused",
    text: "The cost records need a check by the owner of this site before anything more is spent. The guides in the library still work.",
    canRetry: false,
  },
  "too-many": {
    title: "Too many requests right now",
    text: "Your research allowance is used up, or the demo is busy. It allows 5 runs per visitor in 24 hours, and a limited number at once and in total. Previously generated guides remain available.",
    canRetry: false,
  },
  running: {
    title: "Research already in progress",
    text: "Check for a saved guide later.",
    canRetry: false,
  },
  timeout: {
    title: "Research timed out",
    text: "No guide was saved.",
    canRetry: true,
  },
  service: {
    title: "The research service was temporarily unavailable",
    text: "A service that this research needs did not answer in time, so no guide was saved. This says nothing about the app. It often passes after a few minutes.",
    canRetry: true,
  },
  quota: {
    title: "The research services are at their limit",
    text: "A free limit of a research service is used up, so no guide was saved. Some limits pass within minutes. Others return the next day or month. This says nothing about the app, and saved guides remain available.",
    canRetry: false,
  },
  setup: {
    title: "A research service refused our request",
    text: "No guide was saved. The owner of this site has to check its settings. That says nothing about the app you asked for.",
    canRetry: false,
  },
  unreadable: {
    title: "We could not open the documentation",
    text: "The search found pages, but none of them could be read. So we can't say whether this app offers OAuth.",
    canRetry: true,
  },
  unusable: {
    title: "The result was not good enough to publish",
    text: "It failed our checks, for example because sources or steps were missing. We don't show guides that could mislead you.",
    canRetry: true,
  },
};

function Result({
  result,
  name,
  onChoose,
}: {
  result: ResearchResult;
  name: string;
  onChoose: (domain: string) => void;
}) {
  switch (result.kind) {
    case "guide":
      return (
        <>
          <p className="flex items-center gap-2 font-medium text-ink">
            <CheckIcon className="text-good" strokeWidth={2.2} />
            The guide for {result.name} is ready
          </p>
          <p className="mt-1">
            {result.isPartial ? "It has gaps, and it says where. " : ""}
            It is researched from public sources, not reviewed and not tried.
          </p>
          <Link
            href={`/${result.id}`}
            className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-[15px] font-medium text-white shadow-card transition-colors hover:bg-accent-dark"
          >
            Open the guide
            <ArrowRightIcon />
          </Link>
        </>
      );
    case "choose":
      return (
        <>
          <p className="font-medium text-ink">
            “{name}” fits more than one app. Which one do you mean?
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {result.candidates.map((app) => (
              <li key={app.domain}>
                <button
                  type="button"
                  onClick={() => onChoose(app.domain)}
                  className="rounded-lg border border-line-strong bg-white px-3 py-2 text-left hover:border-ink"
                >
                  <span className="block font-medium text-ink">{app.name}</span>
                  {app.domain}
                </button>
              </li>
            ))}
          </ul>
        </>
      );
    case "unsupported":
      return (
        <>
          <p className="flex items-center gap-2 font-medium text-ink">
            <AlertIcon className="text-caution" />
            OAuth is not supported by this app
          </p>
          <p className="mt-1">{result.explanation}</p>
          {result.alternative && (
            <p className="mt-2">
              <span className="font-medium text-ink">Use this instead: </span>
              {result.alternative}
            </p>
          )}
          <Sources urls={result.sourceUrls} />
        </>
      );
    case "unclear":
      return (
        <>
          <p className="flex items-center gap-2 font-medium text-ink">
            <UncertainIcon className="text-caution" />
            {result.about === "app"
              ? `We could not identify “${name}”`
              : "We could not confirm whether this app offers OAuth"}
          </p>
          <p className="mt-1">{result.explanation}</p>
          <p className="mt-1">
            {result.about === "app"
              ? "Try the website of the app instead of its name."
              : "That does not mean it is impossible. Ask the provider's support whether outside developers can register an OAuth app."}
          </p>
        </>
      );
    case "failed": {
      const { title, text } = FAILURES[result.reason];
      return (
        <>
          <p className="flex items-center gap-2 font-medium text-ink">
            <AlertIcon className="text-caution" />
            {title}
          </p>
          <p className="mt-1">{text}</p>
        </>
      );
    }
  }
}

function Sources({ urls }: { urls: string[] }) {
  return (
    <ul className="mt-2 space-y-1">
      {urls
        .filter((url) => url.startsWith("https://"))
        .map((url) => (
          <li key={url} className="truncate">
            <a
              href={url}
              target="_blank"
              rel="noreferrer nofollow"
              className="rounded text-accent underline decoration-accent/30 underline-offset-2"
            >
              {url.replace("https://", "")}
              <ExternalIcon className="ml-1.5 inline size-3.5 align-[-2px]" />
            </a>
          </li>
        ))}
    </ul>
  );
}

async function lookUp(app: string): Promise<(Lookup & { timeoutMs?: number }) | null> {
  try {
    const response = await fetch(`${ADDRESS}?app=${encodeURIComponent(app)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
