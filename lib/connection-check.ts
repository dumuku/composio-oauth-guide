import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { readPaidConfig, RESEARCH_SETTINGS } from "./research/claude";
import { checkFreeServices } from "./free-check";
import { findFreeProblems } from "./research/free";
import { findStoreProblem } from "./stored-guides";

// Checks the private settings with a few GET requests: the table with the
// generated guides, the budget function and the services of the selected
// provider. It never contacts the other provider. It writes, generates,
// searches and extracts nothing. A result contains only sentences from our own
// code, HTTP status codes and names of variables, never a setting, a header, a
// record or the text of an error.

export type Check = {
  name: string;
  /** Null for something that this check cannot find out. */
  isOk: boolean | null;
  status: string;
  nextAction: string | null;
};

type Env = Record<string, string | undefined>;

const TIMEOUT_MS = 15_000;

export async function checkConnection(
  env: Env,
  send: typeof fetch = fetch,
): Promise<Check[]> {
  // A redirect could take a key to another server.
  const safeFetch: typeof fetch = (url, init) =>
    send(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  const [database, services] = await Promise.all([
    checkDatabase(env, safeFetch),
    checkServices(env, safeFetch),
  ]);
  return [...database, ...services];
}

/** What keeps live research off. Empty if it is on. Contacts nobody. */
export function findReasonsOff(env: Env): string[] {
  const provider = env.RESEARCH_PROVIDER?.trim();
  const reasons =
    provider === "gemini"
      ? findFreeProblems(env)
      : provider !== "anthropic"
        ? ["RESEARCH_PROVIDER must be gemini or anthropic"]
        : readPaidConfig(env)
          ? []
          : ["the key or a limit above 0 is missing"];
  return findStoreProblem(env)
    ? [...reasons, "the Supabase settings are not usable"]
    : reasons;
}

async function checkServices(env: Env, send: typeof fetch): Promise<Check[]> {
  switch (env.RESEARCH_PROVIDER?.trim()) {
    case "anthropic":
      return [await checkModel(env, send)];
    case "gemini":
      return checkFreeServices(env, send);
    default:
      return [
        fail("Research provider", "Not sent", "Set RESEARCH_PROVIDER to gemini."),
      ];
  }
}

async function checkDatabase(env: Env, send: typeof fetch): Promise<Check[]> {
  const names = ["Supabase: read guides", "Supabase: read budget"];
  const url = env.SUPABASE_URL?.trim() ?? "";
  const key = env.SUPABASE_SECRET_KEY?.trim() ?? "";
  const problem = findStoreProblem(env);
  if (problem) return names.map((name) => fail(name, "Not sent", problem));

  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: send },
  });
  const requests = [
    // The columns that a search reads, but no rows.
    () =>
      client
        .from("generated_guides")
        .select("id,name,aliases,domains")
        .limit(0)
        .retry(false),
    // As a GET request, the database runs it in a read-only transaction.
    () => client.rpc("get_research_spending", {}, { get: true }).retry(false),
  ];
  return Promise.all(
    requests.map(async (request, index) => {
      try {
        const { data, error, status } = await request();
        if (!error && status === 200) {
          const isExpected =
            index === 0 ? Array.isArray(data) : Number.isFinite(Number(data ?? NaN));
          return isExpected
            ? pass(names[index])
            : fail(names[index], "Unexpected answer", CHECK_URL);
        }
        return fail(
          names[index],
          describeStatus(status),
          explainDatabase(status, error?.code),
        );
      } catch {
        return fail(names[index], describeStatus(0), explainDatabase(0));
      }
    }),
  );
}

const CHECK_URL =
  "Compare SUPABASE_URL with the project URL in the Supabase dashboard.";

function explainDatabase(status: number, code?: string): string {
  switch (code) {
    case "42501":
      return "Check that SUPABASE_SECRET_KEY is the secret key. If it is, run supabase/verify.sql.";
    case "42P01":
    case "42883":
    case "PGRST202":
    case "PGRST205":
      return "Apply the migration, then run supabase/verify.sql.";
    case "PGRST106":
      return "Add the schema public to the exposed schemas in the Data API settings.";
  }
  if (status === 401 || status === 403) {
    return "Copy SUPABASE_SECRET_KEY again from the API keys page of this project.";
  }
  if (status === 0) {
    return "Check SUPABASE_URL and your network, and that the project is not paused.";
  }
  if (status >= 500) {
    return "Check in the Supabase dashboard that the project is running, then try again.";
  }
  return "Check that the Data API is on, then run supabase/verify.sql.";
}

async function checkModel(env: Env, send: typeof fetch): Promise<Check> {
  const name = "Anthropic: model details";
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return fail(name, "Not sent", "Set ANTHROPIC_API_KEY.");
  try {
    // The same explicit credentials and address as live research.
    const client = new Anthropic({
      apiKey,
      authToken: null,
      baseURL: "https://api.anthropic.com",
      maxRetries: 0,
      logLevel: "off",
      fetch: send,
    });
    const { id } = await client.models.retrieve(RESEARCH_SETTINGS.model);
    return id === RESEARCH_SETTINGS.model
      ? pass(name)
      : fail(name, "Unexpected answer", "Try again later.");
  } catch (error) {
    const status =
      error instanceof Anthropic.APIError ? (error.status ?? 0) : 0;
    return fail(name, describeStatus(status), explainModel(status));
  }
}

function explainModel(status: number): string {
  if (status === 401) return "Copy ANTHROPIC_API_KEY again from the Claude Console.";
  if (status === 403 || status === 404) {
    return `Check in the Claude Console that this key's workspace may use ${RESEARCH_SETTINGS.model}.`;
  }
  if (status === 0) return "Check your network, then try again.";
  if (status === 429 || status >= 500) return "Wait a minute, then try again.";
  return "Check the key and its workspace in the Claude Console.";
}

export function describeStatus(status: number): string {
  return status === 0 ? "No answer" : `HTTP ${status}`;
}

export function pass(name: string): Check {
  return { name, isOk: true, status: "HTTP 200", nextAction: null };
}

export function fail(name: string, status: string, nextAction: string): Check {
  return { name, isOk: false, status, nextAction };
}
