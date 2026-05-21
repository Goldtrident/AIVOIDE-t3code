export const CURRENT_CHECKOUT_BRANCH_GROUP_ID = "current-checkout";
export const CURRENT_CHECKOUT_BRANCH_GROUP_LABEL = "Current checkout";

export interface ThreadBranchGroupSource {
  branch: string | null;
  worktreePath: string | null;
}

export interface ThreadBranchGroup<TThread extends ThreadBranchGroupSource> {
  id: string;
  branch: string | null;
  label: string;
  worktreePath: string | null;
  threads: TThread[];
}

function normalizeBranchName(branch: string | null): string | null {
  const trimmed = branch?.trim();
  return trimmed ? trimmed : null;
}

export function deriveThreadBranchGroupId(input: Pick<ThreadBranchGroupSource, "branch">): string {
  const branch = normalizeBranchName(input.branch);
  return branch ? `branch:${branch}` : CURRENT_CHECKOUT_BRANCH_GROUP_ID;
}

export function deriveThreadBranchGroupLabel(
  input: Pick<ThreadBranchGroupSource, "branch">,
): string {
  return normalizeBranchName(input.branch) ?? CURRENT_CHECKOUT_BRANCH_GROUP_LABEL;
}

export function groupThreadsByBranch<TThread extends ThreadBranchGroupSource>(
  threads: readonly TThread[],
): ThreadBranchGroup<TThread>[] {
  const groupsById = new Map<string, ThreadBranchGroup<TThread>>();

  for (const thread of threads) {
    const branch = normalizeBranchName(thread.branch);
    const id = deriveThreadBranchGroupId({ branch });
    const existing = groupsById.get(id);
    if (existing) {
      existing.threads.push(thread);
      if (!existing.worktreePath && thread.worktreePath) {
        existing.worktreePath = thread.worktreePath;
      }
      continue;
    }

    groupsById.set(id, {
      id,
      branch,
      label: deriveThreadBranchGroupLabel({ branch }),
      worktreePath: thread.worktreePath,
      threads: [thread],
    });
  }

  return [...groupsById.values()];
}

export function groupVisibleThreadsByBranch<
  TThread extends ThreadBranchGroupSource & { archivedAt: string | null },
>(threads: readonly TThread[]): ThreadBranchGroup<TThread>[] {
  return groupThreadsByBranch(threads.filter((thread) => thread.archivedAt === null));
}

export function formatBranchGroupWorktreeLabel(worktreePath: string | null): string | null {
  if (!worktreePath) {
    return null;
  }
  const segments = worktreePath.split(/[/\\]+/).filter(Boolean);
  return segments.at(-1) ?? worktreePath;
}
