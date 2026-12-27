import type { Lookup } from "./live";
import type { Progress } from "./research/investigate";
import type { Starter } from "./research/starter";
import type { ResearchResult } from "./store/store";

// What the browser gets from /api/research. Types only, so none of the code
// behind them reaches the browser.

export type ResearchEvent =
  | Progress
  | { type: "heartbeat" }
  | { type: "result"; result: ResearchResult };

export type { Lookup, Progress, ResearchResult, Starter };
