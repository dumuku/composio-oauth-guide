import { describe, expect, test } from "vitest";
import { decideGate, type Discovery } from "@/lib/gate";

const confirmed: Discovery = {
  identity: { status: "confirmed", name: "Acme", domain: "acme.com" },
  oauth: {
    status: "supported",
    sourceUrls: ["https://acme.com/oauth"],
    alternative: null,
  },
  toolkit: "available",
  managedOAuth: "available",
};

describe("stops before executions 2 and 3", () => {
  test("ambiguous identity offers candidates, even when a retry is left", () => {
    const candidates = [
      { name: "Acme Notes", domain: "acme.com" },
      { name: "Acme Bank", domain: "acmebank.com" },
    ];
    const discovery: Discovery = {
      ...confirmed,
      identity: { status: "ambiguous", candidates },
    };
    expect(decideGate(discovery, true)).toEqual({
      action: "choose-app",
      candidates,
    });
  });

  test("confirmed lack of OAuth shows the alternative and its source", () => {
    const discovery: Discovery = {
      ...confirmed,
      oauth: {
        status: "unsupported",
        sourceUrls: ["https://acme.com/auth"],
        alternative: "API key",
      },
    };
    expect(decideGate(discovery, true)).toEqual({
      action: "stop",
      reason: "oauth-unsupported",
      alternative: "API key",
      sourceUrls: ["https://acme.com/auth"],
    });
  });

  test.each(["supported", "unsupported"] as const)(
    "an unsourced '%s' verdict is treated as unknown",
    (status) => {
      const discovery: Discovery = {
        ...confirmed,
        oauth: { status, sourceUrls: [], alternative: null },
      };
      expect(decideGate(discovery, true)).toEqual({
        action: "retry",
        reason: "oauth",
      });
      expect(decideGate(discovery, false)).toEqual({
        action: "stop",
        reason: "oauth-unknown",
      });
    },
  );

  test("uncertain OAuth uses the retry once, then stops", () => {
    const discovery: Discovery = {
      ...confirmed,
      oauth: { ...confirmed.oauth, status: "uncertain" },
    };
    expect(decideGate(discovery, true).action).toBe("retry");
    expect(decideGate(discovery, false)).toEqual({
      action: "stop",
      reason: "oauth-unknown",
    });
  });

  test("an unidentified app uses the retry once, then stops", () => {
    const discovery: Discovery = {
      ...confirmed,
      identity: { status: "unresolved" },
    };
    expect(decideGate(discovery, true).action).toBe("retry");
    expect(decideGate(discovery, false)).toEqual({
      action: "stop",
      reason: "app-not-found",
    });
  });
});

describe("continues when OAuth is confirmed", () => {
  test("shows the managed notice at once", () => {
    expect(decideGate(confirmed, true)).toEqual({
      action: "continue",
      maySkipRegistration: true,
      composioLimitation: null,
    });
  });

  test.each([
    ["available", "unavailable", "managed-unavailable"],
    ["available", "uncertain", "unclear"],
    ["uncertain", "uncertain", "unclear"],
    ["missing", "unavailable", "toolkit-missing"],
    ["missing", "available", "toolkit-missing"],
  ] as const)(
    "toolkit %s and managed OAuth %s is reported as %s",
    (toolkit, managedOAuth, composioLimitation) => {
      expect(
        decideGate({ ...confirmed, toolkit, managedOAuth }, true),
      ).toEqual({
        action: "continue",
        maySkipRegistration: false,
        composioLimitation,
      });
    },
  );
});
