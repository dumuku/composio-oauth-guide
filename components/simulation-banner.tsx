import { AlertIcon } from "./icons";

/** On every page while research is simulated. Never part of the real site. */
export function SimulationBanner({ apps }: { apps: string[] }) {
  return (
    <div
      role="note"
      className="border-b border-caution-line bg-caution-soft px-4 py-2 text-sm text-ink sm:px-8"
    >
      <p className="mx-auto flex max-w-[76rem] gap-2">
        <AlertIcon className="mt-0.5 shrink-0 text-caution" />
        <span>
          <strong className="font-semibold">Simulation.</strong> Research
          results are made up, and nothing is sent to an AI service. Try:{" "}
          {apps.join(", ")}.
        </span>
      </p>
    </div>
  );
}
