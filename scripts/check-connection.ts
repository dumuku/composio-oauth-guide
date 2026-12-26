// Checks the private settings in .env.local. It only reads, and it works while
// research is switched off:
// npm run --silent check:connection

import { checkConnection, findReasonsOff } from "@/lib/connection-check";

async function main() {
  const checks = await checkConnection(process.env);
  for (const { name, isOk, status, nextAction } of checks) {
    const label = isOk === null ? "SKIP" : isOk ? "PASS" : "FAIL";
    console.log(`${label}  ${name} (${status})`);
    if (nextAction) console.log(`      Next: ${nextAction}`);
  }
  const reasons = findReasonsOff(process.env);
  console.log(
    reasons.length === 0
      ? "INFO  Live research is ON with these settings."
      : `INFO  Live research is OFF with these settings: ${reasons.join("; ")}.`,
  );
  if (checks.some(({ isOk }) => isOk === false)) process.exitCode = 1;
}

main().catch(() => {
  // The error could quote a setting, so it is not shown.
  console.log("FAIL  The check itself stopped. No details are shown.");
  process.exitCode = 1;
});
