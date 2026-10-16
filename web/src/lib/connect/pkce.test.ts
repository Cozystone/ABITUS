import { describe, it, expect } from "vitest";
import { codeChallenge, generateCodeVerifier, randomState, verifyChallenge } from "./pkce";

describe("PKCE S256", () => {
  it("matches the RFC 7636 appendix B example", () => {
    expect(codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("generates verifiers in the allowed alphabet and length", () => {
    const v = generateCodeVerifier();
    expect(v).toMatch(/^[A-Za-z0-9\-_]{43,128}$/);
    expect(generateCodeVerifier()).not.toBe(v);
    expect(verifyChallenge(v, codeChallenge(v))).toBe(true);
    expect(verifyChallenge(v + "x", codeChallenge(v))).toBe(false);
  });

  it("produces unpredictable state", () => {
    const s = randomState();
    expect(s).toMatch(/^[A-Za-z0-9\-_]{32}$/);
    expect(randomState()).not.toBe(s);
  });
});
