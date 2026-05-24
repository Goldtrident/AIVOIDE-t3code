import { describe, expect, it } from "vitest";

import { parseLsofListeningTcp } from "./DevServerDiscovery.ts";

describe("Atelier dev server discovery", () => {
  it("parses loopback listening ports from lsof field output", () => {
    expect(
      parseLsofListeningTcp(`
p123
cVite
f12
n*:5173
p456
cNext
f18
n127.0.0.1:3000
p789
cRemote
f20
n192.168.1.50:4000
      `),
    ).toEqual([
      { pid: 123, command: "Vite", host: "*", port: 5173 },
      { pid: 456, command: "Next", host: "127.0.0.1", port: 3000 },
    ]);
  });

  it("parses IPv6 loopback listening ports", () => {
    expect(
      parseLsofListeningTcp(`
p321
cAstro
f9
n[::1]:4321
      `),
    ).toEqual([{ pid: 321, command: "Astro", host: "::1", port: 4321 }]);
  });
});
