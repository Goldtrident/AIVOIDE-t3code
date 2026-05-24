import { describe, expect, it } from "vitest";

import { suggestBranchFrameName, suggestLocalhostFrameName } from "./frameIdentity";

describe("atelier frame identity suggestions", () => {
  it("suggests branch frame names from route paths", () => {
    expect(suggestBranchFrameName("/")).toBe("Homepage");
    expect(suggestBranchFrameName("/login")).toBe("Login");
    expect(suggestBranchFrameName("/admin/user-settings?tab=billing")).toBe("User Settings");
  });

  it("suggests localhost frame names from loopback URLs", () => {
    expect(suggestLocalhostFrameName("http://localhost:3000/")).toBe("Localhost 3000");
    expect(suggestLocalhostFrameName("http://127.0.0.1:5173/settings")).toBe("Settings");
  });
});
