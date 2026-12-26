import type { Guide } from "@/lib/schema";
import { ShieldIcon, UncertainIcon } from "./icons";

/** Whether the owner has reviewed the guide. Not to be confused with evidence. */
export function StatusLabel({
  verification,
}: {
  verification: Guide["metadata"]["verification"];
}) {
  const isVerified = verification === "verified";
  const Icon = isVerified ? ShieldIcon : UncertainIcon;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] font-medium ${isVerified ? "border-good-line bg-good-soft text-good" : "border-line-strong bg-white text-muted"}`}
    >
      <Icon className="size-3.5" />
      {isVerified ? "Verified" : "Unverified"}
    </span>
  );
}
