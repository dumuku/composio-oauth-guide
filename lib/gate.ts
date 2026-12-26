// The discovery gate. It runs after execution 1 and decides whether the more
// expensive executions 2 and 3 may start. Only "continue" allows them.

export type Discovery = {
  identity:
    | { status: "confirmed"; name: string; domain: string }
    | { status: "ambiguous"; candidates: { name: string; domain: string }[] }
    | { status: "unresolved" };
  oauth: {
    status: "supported" | "unsupported" | "uncertain";
    sourceUrls: string[];
    /** The documented way to authenticate when OAuth is unavailable. */
    alternative: string | null;
  };
  toolkit: "available" | "missing" | "uncertain";
  managedOAuth: "available" | "unavailable" | "uncertain";
};

export type GateDecision =
  | { action: "choose-app"; candidates: { name: string; domain: string }[] }
  | { action: "retry"; reason: "identity" | "oauth" }
  | { action: "stop"; reason: "app-not-found" | "oauth-unknown" }
  | {
      action: "stop";
      reason: "oauth-unsupported";
      alternative: string | null;
      sourceUrls: string[];
    }
  | {
      action: "continue";
      /** Show "You may be able to skip custom OAuth registration" now. */
      maySkipRegistration: boolean;
      composioLimitation:
        | "toolkit-missing"
        | "managed-unavailable"
        | "unclear"
        | null;
    };

/** `canRetry` is false once the investigation's single correction is spent. */
export function decideGate(
  discovery: Discovery,
  canRetry: boolean,
): GateDecision {
  const { identity, oauth, toolkit, managedOAuth } = discovery;

  if (identity.status === "ambiguous") {
    return { action: "choose-app", candidates: identity.candidates };
  }
  if (identity.status === "unresolved") {
    return canRetry
      ? { action: "retry", reason: "identity" }
      : { action: "stop", reason: "app-not-found" };
  }

  // A verdict without a source is not a verdict, in either direction.
  if (oauth.status === "uncertain" || oauth.sourceUrls.length === 0) {
    return canRetry
      ? { action: "retry", reason: "oauth" }
      : { action: "stop", reason: "oauth-unknown" };
  }
  if (oauth.status === "unsupported") {
    return {
      action: "stop",
      reason: "oauth-unsupported",
      alternative: oauth.alternative,
      sourceUrls: oauth.sourceUrls,
    };
  }

  const maySkipRegistration =
    managedOAuth === "available" && toolkit !== "missing";
  return {
    action: "continue",
    maySkipRegistration,
    composioLimitation: maySkipRegistration
      ? null
      : toolkit === "missing"
        ? "toolkit-missing"
        : managedOAuth === "unavailable"
          ? "managed-unavailable"
          : "unclear",
  };
}
