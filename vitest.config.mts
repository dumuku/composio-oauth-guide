import { defineConfig } from "vitest/config";

export default defineConfig({
  // Do not read .env files, so tests never load real credentials.
  envDir: false,
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // Blank out credentials inherited from the shell: tests must not reach
    // any research service or Supabase.
    env: {
      RESEARCH_PROVIDER: "",
      GEMINI_RESEARCH_ENABLED: "false",
      GEMINI_API_KEY: "",
      TAVILY_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      SUPABASE_URL: "",
      SUPABASE_SECRET_KEY: "",
      DAILY_RESEARCH_BUDGET_USD: "0",
    },
  },
});
