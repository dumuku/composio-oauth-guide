import { after } from "next/server";
import { z } from "zod";
import { lookUp, research } from "@/lib/live";
import { getLiveConfig } from "@/lib/live-config";
import type { ResearchEvent } from "@/lib/research-events";
import { getStore } from "@/lib/stored-guides";

// The only route that can start paid research. Curated guides never use it.

/** Longer than the longest time limit for research, so a run can be saved. */
export const maxDuration = 300;

const inputSchema = z.strictObject({ app: z.string().min(1).max(200) });

/**
 * Looks for a guide, and says whether research could make one. Without an app,
 * it only says whether research is switched on, and asks no database.
 */
export async function GET(request: Request) {
  const app = new URL(request.url).searchParams.get("app");
  if (app === null) {
    return Response.json({ canResearch: (await getLiveConfig()) !== null });
  }
  try {
    const [store, config] = await Promise.all([getStore(), getLiveConfig(app)]);
    const found = await lookUp(app, store, config !== null);
    return Response.json(
      found.status === "miss" && config
        ? { ...found, timeoutMs: config.timeoutMs }
        : found,
    );
  } catch {
    // The database is away. Research needs it too, so nothing is offered.
    return Response.json(await lookUp(app, null, false));
  }
}

/** Starts research and reports each step as one line of JSON. */
export async function POST(request: Request) {
  // Browsers send the origin, so no other site can spend the budget.
  const origin = request.headers.get("origin");
  if (
    origin &&
    URL.canParse(origin) &&
    new URL(origin).host !== request.headers.get("host")
  ) {
    return Response.json({ error: "Wrong origin" }, { status: 403 });
  }
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json({ error: "Name one app" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  let isOpen = true;
  let finish = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  // Keeps a paid run going when the visitor leaves, so its guide is saved.
  after(() => finished);

  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const detach = () => {
    isOpen = false;
    clearInterval(heartbeat);
  };
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: ResearchEvent) => {
        if (!isOpen) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          detach();
        }
      };
      heartbeat = setInterval(() => send({ type: "heartbeat" }), 5000);
      request.signal.addEventListener("abort", detach, { once: true });
      const release = () => {
        request.signal.removeEventListener("abort", detach);
        if (isOpen) controller.close();
        detach();
        finish();
      };
      try {
        const config = await getLiveConfig(input.data.app);
        const result = config
          ? await research(input.data.app, getVisitor(request), config, send)
          : { kind: "failed" as const, reason: "disabled" as const };
        send({ type: "result", result });
      } catch {
        send({ type: "result", result: { kind: "failed", reason: "service" } });
      } finally {
        release();
      }
    },
    cancel() {
      detach();
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      // Some proxies collect a response before they pass it on.
      "x-accel-buffering": "no",
    },
  });
}

/** Only used for the limit per visitor, and hashed before it is stored. */
function getVisitor(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown"
  );
}
