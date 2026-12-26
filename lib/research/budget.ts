// The spending limits, one per day and one per run. Every billable request
// needs a reservation within both, also when it repeats or resumes another one.
// Without one, nothing is sent.
//
// The reservations are enforced. Their size is an estimate: the API publishes
// no limit for the size of search results, and the limit per page does not
// apply to PDFs. One request can therefore cost more than it reserved. If that
// happens, or if a cost cannot be recorded, nothing more is sent until somebody
// has looked at it.

/** List prices in US dollars, checked on 2026-12-25. */
export const PRICES = {
  inputPerMillion: 4,
  outputPerMillion: 20,
  cacheReadPerMillion: 0.2,
  cacheWritePerMillion: 5,
  perSearch: 0.01,
};

/** Tokens cost this much more if a workspace only allows servers in the US. */
export const US_ONLY_FACTOR = 1.1;

export type Reservation = {
  /** Replaces the reserved amount with what the request really cost. */
  settle: (costUsd: number) => Promise<void>;
  /** Gives everything back. Only for a request that was not billed. */
  release: () => Promise<void>;
};

/** In US dollars. Nothing in the application ever raises them. */
export type SpendingLimits = { dailyUsd: number; perRunUsd: number };

/**
 * Why a request may not be sent. "blocked" means that the accounting itself
 * needs a look, for example because a request cost more than it reserved.
 */
export type Refusal = { refusal: "daily-limit" | "run-limit" | "blocked" };

/** The spending of one run. It checks both limits in one step. */
export type Budget = {
  reserve: (amountUsd: number) => Promise<Reservation | Refusal>;
};

type Limits = {
  /** Everything that is sent: prompt, output format and earlier messages. */
  promptTokens: number;
  outputTokens: number;
  searches: number;
  pageReads: number;
  maxTokensPerPage: number;
};

/**
 * What the results of one search may add to the context. The API publishes no
 * limit, so this is an assumption. Check it against the first measured runs.
 */
const TOKENS_PER_SEARCH = 10_000;

/** English text has about 4 characters per token, so 2 is on the safe side. */
const CHARACTERS_PER_TOKEN = 2;

export function countPromptTokens(request: unknown): number {
  return Math.ceil(JSON.stringify(request).length / CHARACTERS_PER_TOKEN);
}

/** The size of the context if a request uses all of its limits. */
export function getLargestContext(limits: Limits): number {
  return (
    limits.promptTokens +
    limits.searches * TOKENS_PER_SEARCH +
    limits.pageReads * limits.maxTokensPerPage +
    limits.outputTokens
  );
}

/**
 * What one request may cost at most, as an estimate. It assumes that every search and page
 * read happens one after the other, that each result has the largest size, and
 * that Claude reads the whole context again after each of them. The API caches
 * the results of server tools, so a repeated read costs the cache price.
 */
export function estimateUpperCost(limits: Limits): number {
  const context = getLargestContext(limits);
  const rounds = limits.searches + limits.pageReads + 1;
  return (
    (US_ONLY_FACTOR *
      (context * PRICES.cacheWritePerMillion +
        context * rounds * PRICES.cacheReadPerMillion +
        limits.outputTokens * PRICES.outputPerMillion)) /
      1_000_000 +
    limits.searches * PRICES.perSearch
  );
}

/** The spending of one day, shared by everything that may spend. */
export type Ledger = {
  spentUsd: number;
  /** A request cost more than it reserved. A person has to clear this. */
  isBlocked?: boolean;
};

/**
 * The budget of one run in memory. For tests, simulations and single local
 * scripts. Runs that share a ledger see each other's reservations.
 */
export function createMemoryBudget(
  { dailyUsd, perRunUsd }: SpendingLimits,
  ledger: Ledger = { spentUsd: 0 },
  onChange: (ledger: Ledger) => void = () => {},
): Budget {
  let runUsd = 0;
  const change = (amount: number) => {
    ledger.spentUsd += amount;
    runUsd += amount;
    onChange(ledger);
  };
  return {
    async reserve(amountUsd) {
      // No waiting between the check and the change, so two requests at the
      // same time can never both take the last of the budget.
      if (ledger.isBlocked) return { refusal: "blocked" };
      if (!(runUsd + amountUsd <= perRunUsd)) return { refusal: "run-limit" };
      if (!(ledger.spentUsd + amountUsd <= dailyUsd)) {
        return { refusal: "daily-limit" };
      }
      change(amountUsd);
      let isOpen = true;
      const close = async (costUsd: number) => {
        if (!isOpen) return;
        isOpen = false;
        if (costUsd > amountUsd) ledger.isBlocked = true;
        change(costUsd - amountUsd);
      };
      return { settle: close, release: () => close(0) };
    },
  };
}
