import type { ProjectScript } from "@t3tools/contracts";
import { describe, expect, it } from "vitest";

import { selectBranchLaunchScript } from "./branchDevServer";

function script(input: Partial<ProjectScript> & Pick<ProjectScript, "id" | "icon">): ProjectScript {
  return {
    name: input.id,
    command: `bun run ${input.id}`,
    runOnWorktreeCreate: false,
    ...input,
  };
}

describe("branch dev server selection", () => {
  it("prefers the first non-setup play script", () => {
    const selected = selectBranchLaunchScript([
      script({ id: "setup", icon: "configure", runOnWorktreeCreate: true }),
      script({ id: "lint", icon: "lint" }),
      script({ id: "dev", icon: "play" }),
    ]);

    expect(selected?.id).toBe("dev");
  });

  it("falls back to the first non-setup script", () => {
    const selected = selectBranchLaunchScript([
      script({ id: "setup", icon: "configure", runOnWorktreeCreate: true }),
      script({ id: "test", icon: "test" }),
    ]);

    expect(selected?.id).toBe("test");
  });

  it("returns null when only setup scripts exist", () => {
    const selected = selectBranchLaunchScript([
      script({ id: "setup", icon: "configure", runOnWorktreeCreate: true }),
    ]);

    expect(selected).toBeNull();
  });
});
