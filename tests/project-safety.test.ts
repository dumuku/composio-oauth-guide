import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

function readEnvExample(): Record<string, string> {
  const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
  return Object.fromEntries(
    lines
      .filter((line) => line.includes("=") && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );
}

/** Returns the paths Git would ignore. Git exits with 1 when there are none. */
function ignoredByGit(paths: string[]): string[] {
  try {
    const output = execFileSync("git", ["check-ignore", ...paths], {
      encoding: "utf8",
    });
    return output.trim().split(/\r?\n/);
  } catch (error) {
    if ((error as { status?: number }).status === 1) return [];
    throw error;
  }
}

describe("project safety", () => {
  test(".env.example holds no secrets and keeps all research disabled", () => {
    expect(readEnvExample()).toEqual({
      SUPABASE_URL: "",
      SUPABASE_SECRET_KEY: "",
      RESEARCH_PROVIDER: "gemini",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      GEMINI_API_KEY: "",
      TAVILY_API_KEY: "",
      GEMINI_RESEARCH_ENABLED: "false",
      ANTHROPIC_API_KEY: "",
      DAILY_RESEARCH_BUDGET_USD: "0",
      RESEARCH_RUN_LIMIT_USD: "0",
      RESEARCH_TIMEOUT_MS: "280000",
    });
  });

  test("Git ignores credentials, private research and raw evaluation output", () => {
    const privatePaths = [
      ".env.local",
      "research-private/notes.md",
      "eval/raw/run.json",
    ];
    expect(ignoredByGit(privatePaths)).toEqual(privatePaths);
  });

  test("Git keeps the files that are meant to be shared", () => {
    expect(ignoredByGit([".env.example", "eval/results/run.json"])).toEqual([]);
  });

  test("tests run without real credentials", () => {
    expect(process.env.RESEARCH_PROVIDER).toBe("");
    expect(process.env.GEMINI_API_KEY).toBe("");
    expect(process.env.TAVILY_API_KEY).toBe("");
    expect(process.env.ANTHROPIC_API_KEY).toBe("");
    expect(process.env.SUPABASE_URL).toBe("");
    expect(process.env.SUPABASE_SECRET_KEY).toBe("");
  });
});
