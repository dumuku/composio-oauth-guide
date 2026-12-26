"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { LibraryApp } from "@/lib/guides";
import { type AppQuery, findApp, suggestApps } from "@/lib/match";
import { AppLogo } from "../app-logo";
import { ArrowRightIcon, SearchIcon } from "../icons";
import { LiveResearch } from "./live-research";

type Answer =
  | { kind: "empty" }
  | { kind: "invalid" }
  | { kind: "choose"; ids: string[]; query: AppQuery }
  | { kind: "missing"; query: AppQuery; startsNow: boolean };

/**
 * Finds a guide by name or website. Prepared guides open without any request.
 * Everything else goes to LiveResearch.
 */
export function AppSearch({ library }: { library: LibraryApp[] }) {
  const router = useRouter();
  const id = useId();
  const inputId = "search";
  const inputRef = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const [running, setRunning] = useState(false);
  function acquire() {
    if (locked.current) return false;
    locked.current = true;
    setRunning(true);
    setIsOpen(false);
    return true;
  }
  function release() {
    locked.current = false;
    setRunning(false);
  }
  function clear() {
    if (locked.current) return;
    setText("");
    setAnswer(null);
    inputRef.current?.focus();
  }
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [answer, setAnswer] = useState<Answer | null>(null);

  // Next.js keeps this page in memory. Coming back should not show an old list.
  useLayoutEffect(() => () => setIsOpen(false), []);

  const suggestions = suggestApps(text, library).flatMap(
    (appId) => library.find((app) => app.id === appId) ?? [],
  );
  const isListVisible = isOpen && suggestions.length > 0;

  function open(appId: string) {
    if (locked.current) return;
    setIsOpen(false);
    router.push(`/${appId}`);
  }

  function submit(input = text, startsNow = false) {
    if (locked.current) return;
    setIsOpen(false);
    if (input.trim() === "") {
      setAnswer({ kind: "empty" });
      inputRef.current?.focus();
      return;
    }
    const result = findApp(input, library);
    if (result.status === "match") return open(result.id);
    if (result.status === "invalid") return setAnswer({ kind: "invalid" });
    const ids =
      result.status === "choose"
        ? result.ids
        : startsNow
          ? []
          : suggestions.map((app) => app.id);
    setAnswer(
      ids.length > 0
        ? { kind: "choose", ids, query: result.query }
        : { kind: "missing", query: result.query, startsNow },
    );
  }

  function handleKeys(event: React.KeyboardEvent) {
    if (event.key === "Escape") return setIsOpen(false);
    if (!isListVisible) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const count = suggestions.length;
      setActive((active + step + count) % count);
    }
    if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      open(suggestions[active].id);
    }
  }

  return (
    <div className="max-w-2xl">
      {running && answer?.kind === "missing" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-white">
          <strong className="flex min-w-0 items-center gap-2 font-medium [overflow-wrap:anywhere]">
            <svg
              aria-hidden="true"
              className="size-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="4" y="10" width="16" height="12" rx="3" />
              <path d="M7 10V7a5 5 0 0110 0v3" />
            </svg>
            {answer.query.value}
          </strong>
          <a
            href="/#library"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-white/85 underline underline-offset-4"
          >
            Browse saved guides ↗
          </a>
        </div>
      )}
      <form
        hidden={running}
        role="search"
        className="relative"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setIsOpen(false);
          }
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Which app do you want to integrate?
        </label>
        <div className="flex h-14 items-center rounded-xl border border-line-strong bg-white pr-1.5 pl-4 shadow-lg shadow-ink/10 max-[24rem]:pl-3 focus-within:outline-3 focus-within:outline-offset-1 focus-within:outline-accent-line">
          <SearchIcon className="shrink-0 text-muted" />
          <input
            disabled={running}
            ref={inputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded={isListVisible}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={
              isListVisible && active >= 0 ? `${id}-${active}` : undefined
            }
            aria-describedby={`${id}-answer`}
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
            placeholder="App name or website"
            value={text}
            onChange={(event) => {
              if (locked.current) return;
              setText(event.target.value);
              setIsOpen(true);
              setActive(-1);
              setAnswer(null);
            }}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleKeys}
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-ink max-[24rem]:px-2 outline-none placeholder:text-muted"
          />
          <button
            disabled={running}
            type="submit"
            className="flex h-11 shrink-0 items-center rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-dark"
          >
            {/* On the narrowest phones, the hint in the field needs the room. */}
            <span className="max-[24rem]:sr-only">Find app</span>
            <ArrowRightIcon className="min-[24rem]:hidden" />
          </button>
        </div>
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Matching guides"
          hidden={!isListVisible}
          className="absolute inset-x-0 top-full z-10 mt-1.5 overflow-hidden rounded-xl border border-line-strong bg-white p-1.5 shadow-lg shadow-ink/5"
        >
          {suggestions.map((app, index) => (
            <li
              key={app.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              // Keeps the focus in the input, so the list is still open on click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => open(app.id)}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg p-2 ${index === active ? "bg-accent-soft" : ""}`}
            >
              <AppLogo name={app.name} logo={app.logo} size="small" />
              <span className="font-medium text-ink">{app.name}</span>
              <span className="truncate text-sm text-muted">{app.domains[0]}</span>
              <ArrowRightIcon className="ml-auto shrink-0 text-muted" />
            </li>
          ))}
        </ul>
      </form>
      <div id={`${id}-answer`} aria-live={running ? "off" : "polite"} className="text-sm">
        {answer && (
          <div className="mt-3 rounded-lg border border-line bg-paper p-4">
            <SearchAnswer
              guard={{ acquire, release, clear }}
              answer={answer}
              library={library}
              onOpen={open}
              onNone={(query) => setAnswer({ kind: "missing", query, startsNow: false })}
              onChoose={(domain) => {
                setText(domain);
                submit(domain, true);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function SearchAnswer({
  guard,
  answer,
  library,
  onOpen,
  onNone,
  onChoose,
}: {
  guard: { acquire: () => boolean; release: () => void; clear: () => void };
  answer: Answer;
  library: LibraryApp[];
  onOpen: (id: string) => void;
  onNone: (query: AppQuery) => void;
  onChoose: (domain: string) => void;
}) {
  switch (answer.kind) {
    case "empty":
      return <p>Type the name or the website of an app first.</p>;
    case "invalid":
      return (
        <p>
          That does not look like an app name or a public website. Try something like{" "}
          <span className="text-ink">{library[0]?.domains[0] ?? "example.com"}</span>.
        </p>
      );
    case "choose":
      return (
        <>
          <p className="font-medium text-ink">Did you mean one of these?</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {library
              .filter((app) => answer.ids.includes(app.id))
              .map((app) => (
                <li key={app.id}>
                  <Link
                    href={`/${app.id}`}
                    className="flex items-center gap-2 rounded-lg border border-line-strong bg-white py-1 pr-3 pl-1 font-medium text-ink hover:border-ink"
                  >
                    <AppLogo name={app.name} logo={app.logo} size="small" />
                    {app.name}
                  </Link>
                </li>
              ))}
            <li>
              <button
                type="button"
                onClick={() => onNone(answer.query)}
                className="h-full rounded-lg px-3 py-2 font-medium text-accent hover:underline"
              >
                No, another app
              </button>
            </li>
          </ul>
        </>
      );
    case "missing":
      return (
        <LiveResearch
          guard={guard}
          key={answer.query.value}
          query={answer.query}
          startsNow={answer.startsNow}
          onOpen={onOpen}
          onChoose={onChoose}
        />
      );
  }
}
