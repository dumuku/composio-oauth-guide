import type { Progress, ResearchEvent, ResearchResult } from "./live-research";

export const SILENCE_MS = 16_000;

/** An interrupted connection says nothing about whether the server finished. */
export async function readRun(
  send: (signal: AbortSignal) => Promise<Response>,
  limit: number,
  onEvent: (event: Progress | { type: "heartbeat" }) => void,
): Promise<ResearchResult | null> {
  const connection = new AbortController();
  const close = () => connection.abort();
  let silence = setTimeout(close, SILENCE_MS);
  const end = setTimeout(close, limit + 30_000);
  try {
    const response = await send(connection.signal);
    if (!response.ok || !response.body) return null;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "";
    while (true) {
      const { done, value } = await reader.read();
      const lines = (rest + (value ?? "")).split("\n");
      rest = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (!line.trim()) continue;
        const event: ResearchEvent = JSON.parse(line);
        if (event.type === "result") return event.result;
        clearTimeout(silence);
        silence = setTimeout(close, SILENCE_MS);
        onEvent(event);
      }
      if (done) return null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(end);
    clearTimeout(silence);
    close();
  }
}

export function clock(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export type Entry = { event: Progress; at: number };
export function sources(entries: Entry[]) {
  const pages = new Map<string, { url: string; title: string; via: "search" | "read" }>();
  for (const { event } of entries) {
    if (event.type !== "page" || !URL.canParse(event.page.url)) continue;
    const page = event.page;
    const url = new URL(page.url);
    if (url.protocol !== "https:" || url.username || url.password) continue;
    const key =
      url.hostname.replace(/^www\./, "") +
      url.pathname.replace(/\/$/, "").replace(/\.md$/, "");
    const prior = pages.get(key);
    const preferred = prior?.via === "read" ? prior : page;
    const title =
      [page.title, prior?.title].find((t) => t && !/^https?:/i.test(t)) ||
      url.hostname + url.pathname;
    pages.set(key, { ...preferred, title });
  }
  const all = [...pages.values()];
  return {
    opened: all.filter((p) => p.via === "read"),
    found: all.filter((p) => p.via === "search"),
  };
}
