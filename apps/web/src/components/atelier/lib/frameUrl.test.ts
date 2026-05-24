import { describe, expect, it } from "vitest";

import {
  extractLoopbackOriginsFromText,
  joinOriginAndPath,
  normalizeLoopbackFrameUrl,
} from "./frameUrl";

describe("atelier frame URLs", () => {
  it("accepts localhost frame URLs", () => {
    expect(normalizeLoopbackFrameUrl("localhost:3000")).toBe("http://localhost:3000/");
    expect(normalizeLoopbackFrameUrl("http://127.0.0.1:5173/dashboard")).toBe(
      "http://127.0.0.1:5173/dashboard",
    );
  });

  it("rejects non-loopback frame URLs", () => {
    expect(normalizeLoopbackFrameUrl("https://example.com")).toBeNull();
    expect(normalizeLoopbackFrameUrl("http://192.168.1.10:3000")).toBeNull();
  });

  it("joins branch paths against a loopback origin", () => {
    expect(joinOriginAndPath("http://localhost:3000", "settings")).toBe(
      "http://localhost:3000/settings",
    );
    expect(joinOriginAndPath("https://example.com", "/settings")).toBeNull();
  });

  it("extracts loopback origins from terminal output", () => {
    expect(
      extractLoopbackOriginsFromText(`
        Local: http://localhost:5173/
        Network: http://192.168.1.22:5173/
        Other: https://example.com
        IPv4: http://127.0.0.1:3000/app
      `),
    ).toEqual(["http://localhost:5173", "http://127.0.0.1:3000"]);
  });
});
