import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { guideSchema } from "../schema";
import { REUSE_DAYS, type ResearchResult, type Store } from "./store";

// The database behind live research. The limits and the budget are checked by
// functions in the database, because several servers can run at once. See
// supabase/migrations.

const startedRun = z.discriminatedUnion("status", [
  z.object({ status: z.literal("started"), runId: z.string() }),
  z.object({ status: z.literal("running") }),
  z.object({ status: z.literal("too-many") }),
  z.object({
    status: z.literal("known"),
    // Written by finishRun below, so its shape is known.
    result: z.custom<ResearchResult>((value) => typeof value === "object"),
  }),
]);

const reserved = z.discriminatedUnion("status", [
  z.object({ status: z.literal("reserved"), id: z.string() }),
  z.object({ status: z.enum(["daily-limit", "run-limit", "blocked"]) }),
]);

const appEntries = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    aliases: z.array(z.string()),
    domains: z.array(z.string()),
  }),
);

/** Supabase returns errors instead of throwing them. */
function unwrap<Data>({
  data,
  error,
  status,
}: {
  data: Data;
  error: { message: string; code?: string } | null;
  status: number;
}): Data {
  // An error without a body arrives as "no error", so the status counts too.
  if (error || status >= 400) {
    throw new Error(`Database: ${error?.code ?? status} ${error?.message ?? ""}`);
  }
  return data;
}

export function createSupabaseStore(
  url: string,
  secretKey: string,
  mockFetch?: typeof fetch,
): Store {
  const client = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: mockFetch ? { fetch: mockFetch } : {},
  });

  return {
    async listApps() {
      const query = client.from("generated_guides").select("id,name,aliases,domains");
      return appEntries.parse(unwrap(await query));
    },
    async getGuide(id) {
      const query = client.from("generated_guides").select("guide").eq("id", id);
      const row = unwrap(await query.maybeSingle());
      const guide = guideSchema.safeParse(row?.guide);
      // The format may have changed since. No guide is better than a broken one.
      return guide.success ? guide.data : null;
    },
    async saveGuide(guide) {
      const { id, name, aliases, domains } = guide.app;
      const { error, status } = await client
        .from("generated_guides")
        .insert({ id, name, aliases, domains, guide });
      if (error?.code === "23505") return false;
      unwrap({ data: null, error, status });
      return true;
    },
    async startRun(query, visitor, limits) {
      const run = startedRun.parse(
        unwrap(
          await client.rpc("start_research_run", {
            p_query: query,
            p_visitor: visitor,
            p_per_visitor: limits.perVisitor,
            p_at_once: limits.atOnce,
            p_stale_seconds: limits.staleAfterSeconds,
            p_reuse_days: REUSE_DAYS,
          }),
        ),
      );
      if (run.status !== "known") return run;
      // Stored next to the result, but not meant for visitors.
      const { diagnostics, ...result } = run.result as ResearchResult & {
        diagnostics?: unknown;
      };
      void diagnostics;
      return { status: "known", result };
    },
    async finishRun(runId, record) {
      unwrap(
        await client
          .from("research_runs")
          .update({
            finished_at: new Date().toISOString(),
            result: record.diagnostics
              ? { ...record.result, diagnostics: record.diagnostics }
              : record.result,
            problems: record.problems,
            requests: record.requests,
            searches: record.searches,
            page_reads: record.pageReads,
            // An unknown cost leaves the column at its default.
            cost_usd: record.costUsd ?? undefined,
            elapsed_ms: record.elapsedMs,
          })
          .eq("id", runId),
      );
    },
    async startEvaluation(caseId) {
      const row = unwrap(
        await client
          .from("research_runs")
          .insert({ query: caseId, purpose: "evaluation" })
          .select("id")
          .single(),
      );
      return z.object({ id: z.string() }).parse(row).id;
    },
    getBudget: (runId, limits) => ({
      async reserve(amountUsd) {
        const answer = reserved.parse(
          unwrap(
            await client.rpc("reserve_research_budget", {
              p_run_id: runId,
              p_amount: amountUsd,
              p_daily_limit: limits.dailyUsd,
              p_run_limit: limits.perRunUsd,
            }),
          ),
        );
        if (answer.status !== "reserved") return { refusal: answer.status };
        const { id } = answer;
        const settle = async (costUsd: number) => {
          unwrap(
            await client.rpc("settle_research_budget", {
              p_id: id,
              p_cost: costUsd,
            }),
          );
        };
        return { settle, release: () => settle(0) };
      },
    }),
    async getRemainingUsd(dailyLimitUsd) {
      const spent = unwrap(await client.rpc("get_research_spending"));
      return dailyLimitUsd - z.coerce.number().parse(spent);
    },
  };
}
