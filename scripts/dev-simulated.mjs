// Starts the site with made-up research results: npm run dev:simulated
// Blank settings win over .env.local, so no real service can be reached.

import { spawn } from "node:child_process";

const next = "node_modules/next/dist/bin/next";
const server = spawn(
  process.execPath,
  [next, "dev", "--hostname", "127.0.0.1", "--port", process.env.PORT ?? "3200"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      RESEARCH_SIMULATION: "1",
      RESEARCH_PROVIDER: "",
      GEMINI_RESEARCH_ENABLED: "false",
      GEMINI_API_KEY: "",
      TAVILY_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      SUPABASE_URL: "",
      SUPABASE_SECRET_KEY: "",
      DAILY_RESEARCH_BUDGET_USD: "0",
      RESEARCH_RUN_LIMIT_USD: "0",
    },
  },
);
server.on("exit", (code) => process.exit(code ?? 0));
