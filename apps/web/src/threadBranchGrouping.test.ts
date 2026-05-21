import { describe, expect, it } from "vitest";

import {
  CURRENT_CHECKOUT_BRANCH_GROUP_ID,
  CURRENT_CHECKOUT_BRANCH_GROUP_LABEL,
  deriveThreadBranchGroupId,
  deriveThreadBranchGroupLabel,
  groupThreadsByBranch,
  groupVisibleThreadsByBranch,
} from "./threadBranchGrouping";

interface TestThread {
  id: string;
  branch: string | null;
  worktreePath: string | null;
  archivedAt: string | null;
}

function makeThread(overrides: Partial<TestThread> & Pick<TestThread, "id">): TestThread {
  return {
    branch: null,
    worktreePath: null,
    archivedAt: null,
    ...overrides,
  };
}

describe("thread branch grouping", () => {
  it("derives stable branch group ids and labels", () => {
    expect(deriveThreadBranchGroupId({ branch: "feature/cart" })).toBe("branch:feature/cart");
    expect(deriveThreadBranchGroupLabel({ branch: "feature/cart" })).toBe("feature/cart");
    expect(deriveThreadBranchGroupId({ branch: null })).toBe(CURRENT_CHECKOUT_BRANCH_GROUP_ID);
    expect(deriveThreadBranchGroupLabel({ branch: null })).toBe(
      CURRENT_CHECKOUT_BRANCH_GROUP_LABEL,
    );
  });

  it("groups threads with the same branch together", () => {
    const groups = groupThreadsByBranch([
      makeThread({ id: "thread-1", branch: "feature/cart" }),
      makeThread({ id: "thread-2", branch: "feature/cart" }),
      makeThread({ id: "thread-3", branch: "main" }),
    ]);

    expect(groups.map((group) => [group.id, group.threads.map((thread) => thread.id)])).toEqual([
      ["branch:feature/cart", ["thread-1", "thread-2"]],
      ["branch:main", ["thread-3"]],
    ]);
  });

  it("places null branch threads under current checkout", () => {
    const groups = groupThreadsByBranch([makeThread({ id: "thread-1", branch: null })]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.id).toBe(CURRENT_CHECKOUT_BRANCH_GROUP_ID);
    expect(groups[0]?.label).toBe(CURRENT_CHECKOUT_BRANCH_GROUP_LABEL);
  });

  it("does not create visible branch groups from archived threads", () => {
    const groups = groupVisibleThreadsByBranch([
      makeThread({
        id: "archived-thread",
        branch: "feature/archived",
        archivedAt: "2026-05-18T00:00:00.000Z",
      }),
      makeThread({ id: "visible-thread", branch: "feature/visible" }),
    ]);

    expect(groups.map((group) => group.id)).toEqual(["branch:feature/visible"]);
  });

  it("preserves the existing thread order within each branch group", () => {
    const groups = groupThreadsByBranch([
      makeThread({ id: "newest", branch: "feature/cart" }),
      makeThread({ id: "middle", branch: "feature/cart" }),
      makeThread({ id: "oldest", branch: "feature/cart" }),
    ]);

    expect(groups[0]?.threads.map((thread) => thread.id)).toEqual(["newest", "middle", "oldest"]);
  });
});
