import type { Evidence } from "@/lib/schema";
import {
  DocumentedIcon,
  InferredIcon,
  TestedIcon,
  UncertainIcon,
} from "./icons";

export const EVIDENCE_LABELS: Record<
  Evidence["label"],
  { name: string; meaning: string; Icon: typeof TestedIcon; color: string }
> = {
  tested: {
    name: "Tested",
    meaning: "We did it ourselves and recorded what happened.",
    Icon: TestedIcon,
    color: "text-ink",
  },
  documented: {
    name: "Documented",
    meaning: "An official page says so. We link to it.",
    Icon: DocumentedIcon,
    color: "text-ink",
  },
  inferred: {
    name: "Inferred",
    meaning: "No page says it directly. We show how we got there.",
    Icon: InferredIcon,
    color: "text-ink",
  },
  uncertain: {
    name: "Uncertain",
    meaning: "Sources are missing or disagree. We say how to check.",
    Icon: UncertainIcon,
    color: "text-caution",
  },
};

/** What the four labels mean. */
export function EvidenceLegend() {
  return (
    <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
      {Object.values(EVIDENCE_LABELS).map(({ name, meaning, Icon, color }) => (
        <div key={name}>
          <dt
            className={`flex items-center gap-2 font-medium ${color}`}
          >
            <Icon />
            {name}
          </dt>
          <dd className="mt-1 pl-6 text-sm">{meaning}</dd>
        </div>
      ))}
    </dl>
  );
}
