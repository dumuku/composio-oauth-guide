import { randomUUID } from "node:crypto";
import { type Budget, createMemoryBudget, type Ledger } from "../research/budget";
import type { Guide } from "../schema";
import {
  isReusable,
  REUSE_DAYS,
  type RunRecord,
  type Store,
} from "./store";

type Run = {
  query: string;
  visitor: string;
  startedAt: number;
  record: RunRecord | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The same behavior as the database. For tests and simulations only. */
export function createMemoryStore({ spentUsd = 0 } = {}): Store & {
  runs: Map<string, Run>;
} {
  const guides = new Map<string, Guide>();
  const runs = new Map<string, Run>();
  const ledger: Ledger = { spentUsd };
  const budgets = new Map<string, Budget>();

  return {
    runs,
    async listApps() {
      return [...guides.values()].map(({ app }) => ({
        id: app.id,
        name: app.name,
        aliases: app.aliases,
        domains: app.domains,
      }));
    },
    async getGuide(id) {
      return guides.get(id) ?? null;
    },
    async saveGuide(guide) {
      if (guides.has(guide.app.id)) return false;
      guides.set(guide.app.id, guide);
      return true;
    },
    async startRun(query, visitor, limits) {
      const now = Date.now();
      const all = [...runs.values()];
      const active = all.filter(
        (run) =>
          !run.record && now - run.startedAt < limits.staleAfterSeconds * 1000,
      );
      if (active.some((run) => run.query === query)) return { status: "running" };
      const known = all
        .filter(
          (run) =>
            run.query === query && now - run.startedAt < REUSE_DAYS * DAY_MS,
        )
        .findLast(({ record }) => record && isReusable(record.result));
      if (known?.record) return { status: "known", result: known.record.result };
      const own = all.filter(
        (run) => run.visitor === visitor && now - run.startedAt < DAY_MS,
      );
      if (own.length >= limits.perVisitor || active.length >= limits.atOnce) {
        return { status: "too-many" };
      }
      const runId = randomUUID();
      runs.set(runId, { query, visitor, startedAt: now, record: null });
      return { status: "started", runId };
    },
    async finishRun(runId, { result, ...record }) {
      const run = runs.get(runId);
      if (run && result) run.record = { ...record, result };
    },
    startEvaluation: async () => randomUUID(),
    getBudget(runId, limits) {
      const budget = budgets.get(runId) ?? createMemoryBudget(limits, ledger);
      budgets.set(runId, budget);
      return budget;
    },
    getRemainingUsd: async (dailyLimitUsd) => dailyLimitUsd - ledger.spentUsd,
  };
}
