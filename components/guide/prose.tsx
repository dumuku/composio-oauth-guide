import { Fragment } from "react";
import { splitCode } from "@/lib/wording";

/** Guide text with scopes, tool names and settings set as code. */
export function Prose({ children }: { children: string }) {
  return splitCode(children).map(({ text, isCode }, index) =>
    isCode ? (
      <code
        key={index}
        className="rounded bg-ink/6 px-1 py-0.5 font-mono text-[0.86em] wrap-anywhere text-ink"
      >
        {text}
      </code>
    ) : (
      <Fragment key={index}>{text}</Fragment>
    ),
  );
}
