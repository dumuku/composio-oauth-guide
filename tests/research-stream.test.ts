import { afterEach, expect, test, vi } from "vitest";
import { readRun, sources, clock, type Entry } from "@/components/home/research-stream";

afterEach(() => {
  vi.useRealTimers();
});
const run = (body: string) =>
  readRun(
    async () => new Response(body),
    280000,
    () => {},
  );
test("missing, malformed and incomplete terminal events have unknown outcome", async () => {
  expect(await run("")).toBeNull();
  expect(await run('{"type":"heartbeat"}\n')).toBeNull();
  expect(await run('{"type":"result",')).toBeNull();
});
test("split UTF-8 and final event without newline", async () => {
  const bytes = new TextEncoder().encode(
    '{"type":"identified","name":"Café","domain":"demo.example"}\n{"type":"result","result":{"kind":"failed","reason":"timeout"}}',
  );
  const stream = new ReadableStream({
    start(c) {
      for (const b of bytes) c.enqueue(Uint8Array.of(b));
      c.close();
    },
  });
  const progress = vi.fn();
  expect(await readRun(async () => new Response(stream), 280000, progress)).toMatchObject(
    { reason: "timeout" },
  );
  expect(progress).toHaveBeenCalledWith(expect.objectContaining({ name: "Café" }));
});
test("activity and heartbeats keep the stream alive, silence does not restart it", async () => {
  vi.useFakeTimers();
  let beat = () => {};
  const send = vi.fn(
    async (signal: AbortSignal) =>
      new Response(
        new ReadableStream({
          start(c) {
            beat = () => c.enqueue(new TextEncoder().encode('{"type":"heartbeat"}\n'));
            signal.addEventListener("abort", () => c.error(new Error("offline")));
          },
        }),
      ),
  );
  const result = readRun(send, 280000, () => {});
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(5000);
    beat();
  }
  await vi.advanceTimersByTimeAsync(100);
  expect(send.mock.calls[0][0].aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(16000);
  expect(await result).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
test("opened pages supersede repeated search results", () => {
  const page = (path: string, via: "search" | "read", title = ""): Entry => ({
    at: 0,
    event: { type: "page", page: { url: "https://demo.example/" + path, title, via } },
  });
  const result = sources([
    page("oauth.md", "search", "Setup"),
    page("oauth/#app", "read"),
    page("oauth", "search"),
    page("register", "search"),
  ]);
  expect(result.opened).toHaveLength(1);
  expect(result.opened[0].title).toBe("Setup");
  expect(result.found).toHaveLength(1);
  expect(clock(280000)).toBe("04:40");
});
