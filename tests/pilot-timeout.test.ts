import { afterEach, expect, test, vi } from "vitest";
import { createGemini } from "@/lib/research/gemini";
import { z } from "zod";
import type { Activity } from "@/lib/research/researcher";

const question = {
  prompt: "Public example",
  format: z.object({ ok: z.boolean() }),
  limits: { maxSearches: 0, maxPageReads: 0, maxOutputTokens: 100 },
};
const stalled: typeof fetch = async (_, init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });
afterEach(() => {
  vi.useRealTimers();
});

test("503 then two stalled attempts stop during identification, before the full run expires", async () => {
  vi.useFakeTimers();
  const send = vi.fn(stalled).mockResolvedValueOnce(new Response("", { status: 503 }));
  const events: Activity[] = [];
  const client = createGemini("mock", send);
  const reply = client.ask(question, new AbortController().signal, "identify", (event) =>
    events.push(event),
  );
  // One question may take 65 seconds, however many attempts it needs.
  await vi.advanceTimersByTimeAsync(65001);
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[1][1]?.signal?.aborted).toBe(true);
  expect((await reply).failure).toBe("timeout");
  expect(events).toContainEqual(
    expect.objectContaining({ operation: "backoff", status: 503 }),
  );
  expect(events).toContainEqual(
    expect.objectContaining({ operation: "gemini", attempt: 2 }),
  );
  expect(client.getUsage().timings).toMatchObject([
    { status: 503 },
    { deadline: "attempt" },
    { deadline: "identify" },
  ]);
});

test("a slow but healthy response can finish after retry", async () => {
  vi.useFakeTimers();
  const send = vi
    .fn(stalled)
    .mockResolvedValueOnce(
      new Response("", { status: 503, headers: { "Retry-After": "4" } }),
    )
    .mockResolvedValueOnce(
      Response.json({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }],
      }),
    );
  const reply = createGemini("mock", send).ask(
    question,
    new AbortController().signal,
    "identify",
  );
  await vi.advanceTimersByTimeAsync(3999);
  expect(send).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect((await reply).text).toBe("{}");
  expect(vi.getTimerCount()).toBe(0);
});

test("never retry earlier than the provider allows", async () => {
  const send = vi
    .fn(stalled)
    .mockResolvedValueOnce(
      new Response("", { status: 503, headers: { "Retry-After": "60" } }),
    );
  const reply = await createGemini("mock", send).ask(
    question,
    new AbortController().signal,
    "identify",
  );
  expect(reply.failure).toBe("service-error");
  expect(send).toHaveBeenCalledTimes(1);
});

test("the combined deadline shortens a second attempt", async () => {
  vi.useFakeTimers();
  const send = vi.fn(stalled).mockImplementationOnce(async () => {
    await new Promise((r) => setTimeout(r, 29000));
    return new Response("", { status: 503, headers: { "Retry-After": "9" } });
  });
  const client = createGemini("mock", send);
  const response = client.ask(question, new AbortController().signal, "identify");
  await vi.advanceTimersByTimeAsync(65001);
  expect((await response).failure).toBe("timeout");
  expect(client.getUsage().timings[1].deadline).toBe("identify");
  expect(send).toHaveBeenCalledTimes(2);
});

test.each(["identify", "investigate", "consolidate"] as const)(
  "overall deadline aborts %s",
  async (stage) => {
    vi.useFakeTimers();
    const signal = new AbortController();
    const client = createGemini("mock", stalled);
    const reply = client.ask(question, signal.signal, stage);
    await vi.advanceTimersByTimeAsync(stage === "identify" ? 15000 : 40000);
    signal.abort();
    expect((await reply).failure).toBe("timeout");
    expect(client.getUsage().timings).toMatchObject([{ deadline: "overall" }]);
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("a stalled body after HTTP 200 is also bounded", async () => {
  vi.useFakeTimers();
  const send: typeof fetch = async (_, init) =>
    new Response(
      new ReadableStream({
        start(controller) {
          init?.signal?.addEventListener("abort", () =>
            controller.error(new Error("aborted")),
          );
        },
      }),
    );
  const client = createGemini("mock", send);
  const reply = client.ask(question, new AbortController().signal, "identify");
  await vi.advanceTimersByTimeAsync(65001);
  expect((await reply).failure).toBe("timeout");
  // Repeated once, and never more often.
  expect(client.getUsage().timings).toMatchObject([
    { deadline: "attempt", status: 200 },
    { status: 200 },
  ]);
});
