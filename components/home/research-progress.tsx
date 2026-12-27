import { useEffect, useState } from "react";
import type { Progress } from "./live-research";
import { clock, sources, type Entry } from "./research-stream";

const stages = {
  identify: ["Checking OAuth support", "OAuth support"],
  investigate: ["Researching setup and approvals", "Setup & approvals"],
  consolidate: ["Writing and validating the guide", "Write & validate"],
};
function describe(event: Progress): string {
  switch (event.type) {
    case "stage":
      return stages[event.stage][0];
    case "page":
      return "";
    case "identified":
      return "Identified " + event.name;
    case "confirmed":
      return event.maySkipRegistration
        ? "Composio offers managed OAuth"
        : "OAuth support confirmed";
    case "notes":
      return "Found the permissions for " + event.capabilities.map((c) => c.label).join(", ");
    case "retry":
      return "Rechecking missing information";
    case "activity":
      return {
        catalog: "Checking the Composio toolkit catalog",
        search: "Searching for developer documentation",
        extract: "Opening documentation pages",
        backoff:
          "Gemini is temporarily unavailable. Retrying in " +
          Math.max(1, Math.round((event.limitMs ?? 2000) / 1000)) +
          "s. What we found so far is kept.",
        gemini:
          (event.attempt ?? 1) > 1
            ? "Waiting for Gemini · attempt " + event.attempt + " of 3"
            : "Waiting for Gemini",
        deadline: "Request timed out",
        validate: "Validating the guide",
        save: "Saving the guide",
        model: "Waiting for the research service",
      }[event.operation];
  }
}
function latestStage(entries: Entry[]) {
  const event = entries.findLast((e) => e.event.type === "stage")?.event;
  return event?.type === "stage" ? event.stage : null;
}

export function Running({
  entries,
  start,
  limit,
  contact,
}: {
  entries: Entry[];
  start: number;
  limit: number;
  contact: number;
}) {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [start]);
  const stage = latestStage(entries);
  const index = Object.keys(stages).indexOf(stage ?? "");
  const latest = entries.findLast((e) => describe(e.event));
  const message = latest ? describe(latest.event) : "Connecting to the research service";
  const elapsed = Math.max(0, now - start);
  const idle = Math.floor((elapsed - (entries.at(-1)?.at ?? 0)) / 1000);
  const searches = entries.reduce(
    (count, { event }) => (event.type === "activity" ? (event.searches ?? count) : count),
    0,
  );
  const count = sources(entries).opened.length;
  const request =
    latest?.event.type === "activity" && latest.event.operation === "gemini"
      ? latest.event
      : null;
  const previous = entries.findLast(
    (e) => e.event.type === "activity" && e.event.operation === "backoff",
  )?.event;
  const retry = (request?.attempt ?? 1) > 1;
  const reason =
    previous?.type === "activity" && previous.status
      ? "HTTP " + previous.status
      : "Connection failed";
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 text-xs font-semibold tracking-wider text-accent uppercase">
            {stage ? "Step " + (index + 1) + " of 3" : "Connecting"}
          </p>
          <h2 className="text-lg font-semibold text-ink">
            {stage ? stages[stage][0] : "Starting research"}
          </h2>
        </div>
        <div className="tabular-nums">
          <span className="text-xl font-semibold text-ink">{clock(elapsed)}</span> elapsed
          <p className="text-xs text-muted">{clock(limit)} research limit</p>
        </div>
      </div>
      <ol className="my-4 grid grid-cols-3 gap-2 text-xs">
        {Object.values(stages).map(([, name], i) => (
          <li
            key={name}
            aria-current={i === index ? "step" : undefined}
            className={
              "border-t-4 pt-2 " +
              (i === index
                ? "border-accent font-semibold text-accent"
                : i < index
                  ? "border-good text-good"
                  : "border-line-strong text-muted")
            }
          >
            {i < index ? "✓ " : i + 1 + ". "}
            {name}
          </li>
        ))}
      </ol>
      <div className="rounded-lg border border-accent-line bg-accent-soft p-3 [overflow-wrap:anywhere]">
        <p role="status" className="flex items-center gap-2 font-medium text-ink">
          <span
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-accent border-b-transparent motion-reduce:animate-none"
          />
          {message}
        </p>
        {(retry || request?.limitMs) && (
          <p className="mt-1 pl-6">
            {retry && "Previous attempt · " + reason + ". "}
            {request?.limitMs &&
              "This attempt has a " + Math.ceil(request.limitMs / 1000) + "s limit."}
          </p>
        )}
        {idle >= 15 && (
          <p className="mt-1 pl-6 tabular-nums">{idle}s since the last research update</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2">
        <span>
          {count} {count === 1 ? "page" : "pages"} opened
          {searches > 0 ? " · " + searches + " searches" : ""}
        </span>
        <span className="text-muted">
          {now - contact > 11000
            ? "Waiting for server contact…"
            : contact === start
              ? "Connecting…"
              : "Server connected"}
        </span>
      </div>
      <Activity entries={entries} />
    </div>
  );
}

/**
 * What a run confirmed before it failed. It comes from the events of this run
 * only, is not saved, and is not a guide.
 */
export function Established({ entries }: { entries: Entry[] }) {
  const find = <Type extends Progress["type"]>(type: Type) =>
    entries.findLast(({ event }) => event.type === type)?.event as
      | Extract<Progress, { type: Type }>
      | undefined;
  const app = find("identified");
  const oauth = find("confirmed");
  const notes = find("notes");
  if (!app) return null;
  const links = (oauth?.sourceUrls ?? []).filter((url) => url.startsWith("https://"));
  const composio = !oauth
    ? null
    : oauth.maySkipRegistration
      ? "Composio offers its own OAuth app for it. Check whether that covers your permissions before you register one."
      : oauth.composioLimitation === "toolkit-missing"
        ? "Composio lists no toolkit for it."
        : oauth.composioLimitation === "managed-unavailable"
          ? "Composio has a toolkit, but you need to register your own OAuth app."
          : "What Composio supports is unclear.";
  return (
    <section className="mt-3 rounded-lg border border-line bg-white p-3 [overflow-wrap:anywhere]">
      <h3 className="font-semibold text-ink">What we found before it stopped</h3>
      <p className="mt-1 text-sm text-muted">
        This is not a guide. Nobody has checked it, and it is gone when you leave the page.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>
          App: {app.name} ({app.domain})
        </li>
        <li>
          {oauth
            ? "OAuth for outside developers is documented."
            : "Whether it offers OAuth to outside developers is still open."}{" "}
          {links.slice(0, 2).map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="mr-2 text-accent underline underline-offset-2"
            >
              {new URL(url).hostname}
            </a>
          ))}
        </li>
        {composio && <li>{composio}</li>}
        {notes?.capabilities.map(({ label, scopes }) => (
          <li key={label}>
            {label}: {scopes.length > 0 ? scopes.join(", ") : "no permission named"}
          </li>
        ))}
        {notes?.gaps.slice(0, 3).map((gap) => <li key={gap}>Open: {gap}</li>)}
      </ul>
      <p className="mt-2 text-sm">
        <span className="font-medium text-ink">Next: </span>
        {oauth
          ? "Read the linked documentation, and compare its permissions with the actions you need."
          : "Ask the provider whether outside developers can register an OAuth app."}
      </p>
    </section>
  );
}

export function Activity({ entries, domain }: { entries: Entry[]; domain?: string }) {
  const { opened, found } = sources(entries);
  // After a failed domain lookup, surface only pages actually opened on
  // that domain. Keep the complete trace available without another run.
  const docs = domain ? opened.filter(({ url }) => {
    const { hostname, pathname, search, port } = new URL(url);
    return !port && !search &&
      (hostname === domain || hostname.endsWith("." + domain)) &&
      !/^(community|forum|forums|discuss)\./i.test(hostname) &&
      (/^(?:docs|developers?)\./i.test(hostname) ||
        /(?:^|\/)(?:docs|guides?|developers?|reference|api)(?:\/|$)/i.test(pathname)) &&
      /oauth|authorization|permissions|scopes|developer-guide/i.test(pathname) &&
      !/\/(?:authorize|token)\/?$/i.test(pathname);
  }).sort((a, b) => a.url.length - b.url.length).slice(0, 1) : [];
  return (
    <>
      {docs.length > 0 && (
        <div className="mt-3 rounded-lg border border-line bg-white p-3">
          <h3 className="font-semibold text-ink">Continue with the documentation</h3>
          <p className="mt-1 text-sm text-muted">
            Research stopped after opening this page. Check the required permissions
            and approval steps without starting another run.
          </p>
          {docs.map(({ url }) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer nofollow"
              className="mt-2 block text-sm text-accent underline underline-offset-2 [overflow-wrap:anywhere]">
              {new URL(url).hostname + new URL(url).pathname}
            </a>
          ))}
        </div>
      )}
      {opened.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer py-2 font-medium text-accent">
            View {opened.length} opened {opened.length === 1 ? "page" : "pages"}
          </summary>
          <ul className="space-y-2">
            {opened.map((page) => (
              <li key={page.url} className="[overflow-wrap:anywhere]">
                <a
                  href={page.url}
                  target="_blank"
                  rel="noreferrer nofollow"
                  className="text-accent underline underline-offset-2"
                >
                  {page.title}
                </a>
                <span className="ml-2 text-xs text-muted">
                  {new URL(page.url).hostname}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {entries.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer py-2 font-medium text-accent">
            Activity &amp; technical details
          </summary>
          <ol>
            {entries.map(
              ({ event, at }, i) =>
                describe(event) && (
                  <li key={i} className="flex gap-3 py-1">
                    <span className="text-muted tabular-nums">{clock(at)}</span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {describe(event)}
                      {event.type === "activity" &&
                        !!event.status &&
                        " HTTP " + event.status}
                    </span>
                  </li>
                ),
            )}
          </ol>
          {found.length > 0 && (
            <p className="mt-2 text-muted">
              {found.length} additional search {found.length === 1 ? "result" : "results"}{" "}
              · unopened
            </p>
          )}
        </details>
      )}
    </>
  );
}
export function Timeout({
  entries,
  name,
  elapsed,
}: {
  entries: Entry[];
  name: string;
  elapsed: number;
}) {
  const stage = latestStage(entries);
  const attempt = entries.findLast(
    ({ event }) => event.type === "activity" && event.operation === "gemini",
  )?.event;
  const timedOut = entries.at(-1)?.event;
  const retry =
    attempt?.type === "activity" &&
    (attempt.attempt ?? 1) > 1 &&
    timedOut?.type === "activity" &&
    timedOut.operation === "deadline";
  const count = sources(entries).opened.length;
  return (
    <>
      <p className="text-xs font-semibold tracking-wide text-caution uppercase">
        Stopped after {clock(elapsed)}
        {stage && " · " + stages[stage][1]}
      </p>
      <h2 className="mt-2 text-lg font-semibold text-ink [overflow-wrap:anywhere]">
        Couldn’t finish the OAuth guide for {name}
      </h2>
      <p className="mt-2">
        {count > 0 && "We opened " + count + (count === 1 ? " page. " : " pages. ")}
        {retry
          ? "Gemini was unavailable at first, and the retry timed out."
          : timedOut?.type === "activity" && timedOut.deadline === "attempt"
            ? "Gemini didn’t respond in time, twice in a row."
            : "Research reached its time limit."}{" "}
        No guide was saved.
      </p>
    </>
  );
}
