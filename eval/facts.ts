import { mkdirSync, writeFileSync } from "node:fs";
import { readComposioFacts } from "@/lib/research/composio";
import { readText } from "./workflow";

// npm run eval:facts
// Saves what Composio's public pages say about each case. Free, and needs no
// key. Both workflows then get the same text. Run it on the day of the runs.

const FOLDER = "eval/raw/composio-facts";

async function main() {
  const cases: { id: string; app: string }[] = JSON.parse(
    readText("eval/inputs.json"),
  );
  mkdirSync(FOLDER, { recursive: true });
  for (const { id, app } of cases) {
    const { text, sourceUrls, ...details } = await readComposioFacts([
      app,
      app.split(".")[0],
    ]);
    writeFileSync(
      `${FOLDER}/${id}.json`,
      JSON.stringify({ facts: text, sourceUrls, details }, null, 2),
    );
    console.log(
      `${id}: toolkit ${details.toolkit}, managed OAuth ${details.managedOAuth}, ${details.tools.length} actions`,
    );
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
