import { reportOn } from "./report";

// npm run eval:report                 measured runs
// npm run eval:report -- --mocked     mocked runs

console.log(reportOn(process.argv.includes("--mocked") ? "mocked" : "measured"));
