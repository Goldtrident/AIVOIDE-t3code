import { scopedProjectKey, scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime";
import type {
  ModelSelection,
  ScopedProjectRef,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArchiveIcon,
  BotIcon,
  CopyIcon,
  EllipsisIcon,
  EyeOffIcon,
  FolderIcon,
  LayoutGridIcon,
  MessageSquarePlusIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import {
  type ComposerThreadDraftState,
  type DraftId,
  type DraftThreadEnvMode,
  useComposerDraftStore,
} from "../../composerDraftStore";
import { readEnvironmentApi } from "../../environmentApi";
import { useNewThreadHandler } from "../../hooks/useHandleNewThread";
import { useNewAtelierHandler } from "../../hooks/useNewAtelierHandler";
import { useThreadActions } from "../../hooks/useThreadActions";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { cn, newCommandId } from "../../lib/utils";
import {
  deriveProviderInstanceEntries,
  sortProviderInstanceEntries,
} from "../../providerInstances";
import { useServerConfig } from "../../rpc/serverState";
import { deriveThreadBranchGroupId } from "../../threadBranchGrouping";
import { threadTabKey, type ThreadTabTarget, useThreadTabsStore } from "../../threadTabsStore";
import {
  selectProjectsAcrossEnvironments,
  selectSidebarThreadsAcrossEnvironments,
  selectThreadShellsAcrossEnvironments,
  useStore,
} from "../../store";
import type { SidebarThreadSummary } from "../../types";
import { buildDraftThreadRouteParams, buildThreadRouteParams } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { useAtelierStore } from "../../stores/atelierStore";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Menu, MenuGroup, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { stackedThreadToast, toastManager } from "../ui/toast";

interface ThreadTabsProps {
  activeTarget: ThreadTabTarget;
}

interface ResolvedThreadTab {
  key: string;
  target: ThreadTabTarget;
  title: string;
  modelSelection: ModelSelection | null;
  active: boolean;
  busy: boolean;
  pending: boolean;
  projectRef: ScopedProjectRef;
  projectKey: string;
  branchGroupId: string;
  branch: string | null;
  worktreePath: string | null;
  envMode: DraftThreadEnvMode;
  sourceThreadId: ThreadId | null;
  thread: SidebarThreadSummary | null;
  workspacePath: string | null;
}

function isThreadBusy(thread: SidebarThreadSummary): boolean {
  const status = thread.session?.orchestrationStatus;
  return (
    (status !== undefined && status !== "idle" && status !== "stopped") ||
    thread.latestTurn?.state === "running"
  );
}

function resolveComposerDraftModelSelection(
  draft: ComposerThreadDraftState | null,
): ModelSelection | null {
  if (!draft) {
    return null;
  }

  if (draft.activeProvider) {
    const activeSelection = draft.modelSelectionByProvider[draft.activeProvider];
    if (activeSelection) {
      return activeSelection;
    }
  }

  return Object.values(draft.modelSelectionByProvider).find((selection) => selection) ?? null;
}

function readComposerDraftForTab(
  _draftsByThreadKey: Record<string, ComposerThreadDraftState>,
  target: ScopedThreadRef | DraftId,
): ComposerThreadDraftState | null {
  return useComposerDraftStore.getState().getComposerDraft(target);
}

export function ThreadTabs({ activeTarget }: ThreadTabsProps) {
  const navigate = useNavigate();
  const serverConfig = useServerConfig();
  const { handleNewThread } = useNewThreadHandler();
  const { handleNewAtelier } = useNewAtelierHandler();
  const { archiveThread, confirmAndDeleteThread } = useThreadActions();
  const activeKey = threadTabKey(activeTarget);
  const tabs = useThreadTabsStore((state) => state.tabs);
  const openTab = useThreadTabsStore((state) => state.openTab);
  const closeTab = useThreadTabsStore((state) => state.closeTab);
  const pruneTabs = useThreadTabsStore((state) => state.pruneTabs);
  const markThreadUnread = useUiStateStore((state) => state.markThreadUnread);
  const threads = useStore(useShallow(selectSidebarThreadsAcrossEnvironments));
  const threadShells = useStore(useShallow(selectThreadShellsAcrossEnvironments));
  const projects = useStore(useShallow(selectProjectsAcrossEnvironments));
  const draftThreadsById = useComposerDraftStore((state) => state.draftThreadsByThreadKey);
  const composerDraftsByThreadKey = useComposerDraftStore((state) => state.draftsByThreadKey);
  const atelierWorkspaces = useAtelierStore((state) => state.workspaces);
  const deleteAtelierWorkspace = useAtelierStore((state) => state.deleteWorkspace);
  const [renamingTab, setRenamingTab] = useState<ResolvedThreadTab | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const { copyToClipboard: copyPathToClipboard } = useCopyToClipboard<{
    path: string;
  }>({
    onCopy: (ctx) => {
      toastManager.add({
        type: "success",
        title: "Path copied",
        description: ctx.path,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to copy path",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    },
  });
  const { copyToClipboard: copyThreadIdToClipboard } = useCopyToClipboard<{
    threadId: string;
  }>({
    onCopy: (ctx) => {
      toastManager.add({
        type: "success",
        title: "Thread ID copied",
        description: ctx.threadId,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to copy thread ID",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    },
  });

  const threadsByKey = useMemo(
    () =>
      new Map(
        threads
          .filter((thread) => thread.archivedAt === null)
          .map((thread) => [
            threadTabKey({
              kind: "server",
              environmentId: thread.environmentId,
              threadId: thread.id,
            }),
            thread,
          ]),
      ),
    [threads],
  );
  const threadShellByKey = useMemo(
    () =>
      new Map(
        threadShells.map((thread) => [
          threadTabKey({
            kind: "server",
            environmentId: thread.environmentId,
            threadId: thread.id,
          }),
          thread,
        ]),
      ),
    [threadShells],
  );
  const draftById = useMemo(
    () =>
      new Map(
        Object.entries(draftThreadsById).map(([draftId, draftThread]) => [
          draftId as DraftId,
          draftThread,
        ]),
      ),
    [draftThreadsById],
  );
  const projectDefaultModelSelectionByKey = useMemo(
    () =>
      new Map(
        projects.map((project) => [
          scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
          project.defaultModelSelection,
        ]),
      ),
    [projects],
  );
  const providerEntryByInstanceId = useMemo(
    () =>
      new Map(
        sortProviderInstanceEntries(
          deriveProviderInstanceEntries(serverConfig?.providers ?? []),
        ).map((entry) => [entry.instanceId, entry]),
      ),
    [serverConfig?.providers],
  );
  const projectCwdByKey = useMemo(
    () =>
      new Map(
        projects.map((project) => [
          scopedProjectKey(scopeProjectRef(project.environmentId, project.id)),
          project.cwd,
        ]),
      ),
    [projects],
  );

  useEffect(() => {
    openTab(activeTarget);
  }, [activeKey, activeTarget, openTab]);

  const resolvedTabs = useMemo<ResolvedThreadTab[]>(() => {
    const existingTargets = tabs.some((tab) => threadTabKey(tab) === activeKey)
      ? tabs
      : [...tabs, activeTarget];
    const resolved: ResolvedThreadTab[] = [];

    for (const target of existingTargets) {
      const key = threadTabKey(target);
      if (target.kind === "server") {
        const thread = threadsByKey.get(key);
        if (!thread) continue;
        const projectRef = scopeProjectRef(thread.environmentId, thread.projectId);
        const projectKey = scopedProjectKey(projectRef);
        const threadRef = scopeThreadRef(thread.environmentId, thread.id);
        const threadShell = threadShellByKey.get(key);
        const modelSelection =
          resolveComposerDraftModelSelection(
            readComposerDraftForTab(composerDraftsByThreadKey, threadRef),
          ) ??
          threadShell?.modelSelection ??
          projectDefaultModelSelectionByKey.get(projectKey) ??
          null;
        const workspacePath = thread.worktreePath ?? projectCwdByKey.get(projectKey) ?? null;
        resolved.push({
          key,
          target,
          title: thread.title,
          modelSelection,
          active: key === activeKey,
          busy: isThreadBusy(thread),
          pending: thread.hasPendingApprovals || thread.hasPendingUserInput,
          projectRef,
          projectKey,
          branchGroupId: deriveThreadBranchGroupId({ branch: thread.branch }),
          branch: thread.branch,
          worktreePath: thread.worktreePath,
          envMode: thread.worktreePath ? "worktree" : "local",
          sourceThreadId: thread.id,
          thread,
          workspacePath,
        });
        continue;
      }

      if (target.kind === "atelier") {
        const workspace = atelierWorkspaces[target.atelierId];
        if (!workspace) continue;
        resolved.push({
          key,
          target,
          title: workspace.title,
          modelSelection: null,
          active: key === activeKey,
          busy: false,
          pending: false,
          projectRef: workspace.projectRef,
          projectKey: workspace.projectKey,
          branchGroupId: deriveThreadBranchGroupId({ branch: workspace.branch }),
          branch: workspace.branch,
          worktreePath: workspace.worktreePath,
          envMode: workspace.worktreePath ? "worktree" : "local",
          sourceThreadId: workspace.sourceThreadId,
          thread: null,
          workspacePath:
            workspace.worktreePath ??
            workspace.cwd ??
            projectCwdByKey.get(workspace.projectKey) ??
            null,
        });
        continue;
      }

      const draft = draftById.get(target.draftId);
      if (!draft) continue;
      const projectRef = scopeProjectRef(draft.environmentId, draft.projectId);
      const projectKey = scopedProjectKey(projectRef);
      resolved.push({
        key,
        target,
        title: "New thread",
        modelSelection:
          resolveComposerDraftModelSelection(
            readComposerDraftForTab(composerDraftsByThreadKey, target.draftId),
          ) ??
          projectDefaultModelSelectionByKey.get(projectKey) ??
          null,
        active: key === activeKey,
        busy: false,
        pending: false,
        projectRef,
        projectKey,
        branchGroupId: deriveThreadBranchGroupId({ branch: draft.branch }),
        branch: draft.branch,
        worktreePath: draft.worktreePath,
        envMode: draft.envMode,
        sourceThreadId: draft.threadId,
        thread: null,
        workspacePath: draft.worktreePath ?? projectCwdByKey.get(projectKey) ?? null,
      });
    }

    return resolved;
  }, [
    activeKey,
    activeTarget,
    atelierWorkspaces,
    composerDraftsByThreadKey,
    draftById,
    projectCwdByKey,
    projectDefaultModelSelectionByKey,
    tabs,
    threadShellByKey,
    threadsByKey,
  ]);
  const activeResolvedTab = useMemo(
    () => resolvedTabs.find((tab) => tab.key === activeKey) ?? null,
    [activeKey, resolvedTabs],
  );
  const visibleTabs = useMemo(() => {
    if (!activeResolvedTab) {
      return resolvedTabs;
    }
    return resolvedTabs.filter(
      (tab) =>
        tab.projectKey === activeResolvedTab.projectKey &&
        tab.branchGroupId === activeResolvedTab.branchGroupId,
    );
  }, [activeResolvedTab, resolvedTabs]);

  useEffect(() => {
    pruneTabs(new Set(resolvedTabs.map((tab) => tab.key)));
  }, [pruneTabs, resolvedTabs]);

  const navigateToTarget = useCallback(
    (target: ThreadTabTarget) => {
      if (target.kind === "server") {
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(scopeThreadRef(target.environmentId, target.threadId)),
        });
        return;
      }

      if (target.kind === "atelier") {
        void navigate({
          to: "/atelier/$atelierId",
          params: { atelierId: target.atelierId },
        });
        return;
      }

      void navigate({
        to: "/draft/$draftId",
        params: buildDraftThreadRouteParams(target.draftId),
      });
    },
    [navigate],
  );

  const closeResolvedTab = useCallback(
    (tab: ResolvedThreadTab) => {
      const tabIndex = visibleTabs.findIndex((candidate) => candidate.key === tab.key);
      closeTab(tab.key);
      if (tab.target.kind === "atelier") {
        deleteAtelierWorkspace(tab.target.atelierId);
      }
      if (!tab.active) {
        return;
      }

      const nextTab = visibleTabs[tabIndex + 1] ?? visibleTabs[tabIndex - 1] ?? null;
      if (nextTab) {
        navigateToTarget(nextTab.target);
        return;
      }
      void navigate({ to: "/" });
    },
    [closeTab, deleteAtelierWorkspace, navigate, navigateToTarget, visibleTabs],
  );

  const startNewTab = useCallback(() => {
    const fallbackProjectRef = projects[0]
      ? scopeProjectRef(projects[0].environmentId, projects[0].id)
      : null;
    const projectRef = activeResolvedTab?.projectRef ?? fallbackProjectRef;
    if (!projectRef) {
      return;
    }
    void handleNewThread(projectRef, {
      ...(activeResolvedTab ? { branch: activeResolvedTab.branch } : {}),
      ...(activeResolvedTab ? { worktreePath: activeResolvedTab.worktreePath } : {}),
      ...(activeResolvedTab ? { envMode: activeResolvedTab.envMode } : {}),
    });
  }, [activeResolvedTab, handleNewThread, projects]);

  const startNewAtelierTab = useCallback(() => {
    const fallbackProjectRef = projects[0]
      ? scopeProjectRef(projects[0].environmentId, projects[0].id)
      : null;
    const projectRef = activeResolvedTab?.projectRef ?? fallbackProjectRef;
    if (!projectRef) {
      return;
    }
    void handleNewAtelier(projectRef, {
      sourceThreadId: activeResolvedTab?.sourceThreadId ?? null,
      branch: activeResolvedTab?.branch ?? null,
      worktreePath: activeResolvedTab?.worktreePath ?? null,
      cwd: activeResolvedTab?.workspacePath ?? null,
    });
  }, [activeResolvedTab, handleNewAtelier, projects]);

  const openRenameDialog = useCallback((tab: ResolvedThreadTab) => {
    if (tab.target.kind !== "server") {
      return;
    }
    setRenamingTab(tab);
    setRenameTitle(tab.title);
  }, []);

  const closeRenameDialog = useCallback(() => {
    setRenamingTab(null);
    setRenameTitle("");
  }, []);

  const submitRename = useCallback(async () => {
    if (!renamingTab || renamingTab.target.kind !== "server") {
      return;
    }
    const trimmed = renameTitle.trim();
    if (!trimmed) {
      toastManager.add({
        type: "warning",
        title: "Thread title cannot be empty",
      });
      return;
    }
    if (trimmed === renamingTab.title) {
      closeRenameDialog();
      return;
    }
    const api = readEnvironmentApi(renamingTab.target.environmentId);
    if (!api) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to rename thread",
          description: "Thread API unavailable.",
        }),
      );
      return;
    }
    try {
      await api.orchestration.dispatchCommand({
        type: "thread.meta.update",
        commandId: newCommandId(),
        threadId: renamingTab.target.threadId,
        title: trimmed,
      });
      closeRenameDialog();
    } catch (error) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Failed to rename thread",
          description: error instanceof Error ? error.message : "An error occurred.",
        }),
      );
    }
  }, [closeRenameDialog, renameTitle, renamingTab]);

  const markResolvedTabUnread = useCallback(
    (tab: ResolvedThreadTab) => {
      if (tab.target.kind !== "server") {
        return;
      }
      markThreadUnread(tab.key, tab.thread?.latestTurn?.completedAt);
    },
    [markThreadUnread],
  );

  const copyResolvedTabPath = useCallback(
    (tab: ResolvedThreadTab) => {
      if (!tab.workspacePath) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Path unavailable",
            description: "This thread does not have a workspace path to copy.",
          }),
        );
        return;
      }
      copyPathToClipboard(tab.workspacePath, { path: tab.workspacePath });
    },
    [copyPathToClipboard],
  );

  const copyResolvedTabThreadId = useCallback(
    (tab: ResolvedThreadTab) => {
      if (tab.target.kind !== "server") {
        return;
      }
      copyThreadIdToClipboard(tab.target.threadId, { threadId: tab.target.threadId });
    },
    [copyThreadIdToClipboard],
  );

  const archiveResolvedTab = useCallback(
    async (tab: ResolvedThreadTab) => {
      if (tab.target.kind !== "server") {
        return;
      }
      try {
        await archiveThread(scopeThreadRef(tab.target.environmentId, tab.target.threadId));
      } catch (error) {
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Failed to archive thread",
            description: error instanceof Error ? error.message : "An error occurred.",
          }),
        );
      }
    },
    [archiveThread],
  );

  const deleteResolvedTab = useCallback(
    async (tab: ResolvedThreadTab) => {
      if (tab.target.kind !== "server") {
        return;
      }
      await confirmAndDeleteThread(scopeThreadRef(tab.target.environmentId, tab.target.threadId));
    },
    [confirmAndDeleteThread],
  );

  if (visibleTabs.length === 0) {
    return null;
  }

  return (
    <div className="border-b border-border bg-card/35">
      <div className="turn-chip-strip flex min-w-0 items-end gap-1 overflow-x-auto px-2 sm:px-3">
        {visibleTabs.map((tab) => {
          const providerEntry = tab.modelSelection
            ? (providerEntryByInstanceId.get(tab.modelSelection.instanceId) ?? null)
            : null;
          return (
            <div
              key={tab.key}
              className={cn(
                "group relative flex h-9 max-w-56 min-w-0 shrink-0 items-center gap-2 px-2.5 text-left text-xs transition-colors after:absolute after:inset-x-0 after:bottom-0 after:h-px after:transition-colors",
                tab.active
                  ? "text-foreground after:bg-foreground/70"
                  : "text-muted-foreground after:bg-transparent hover:text-foreground",
              )}
            >
              <Link
                aria-current={tab.active ? "page" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2 outline-hidden"
                to={
                  tab.target.kind === "server"
                    ? "/$environmentId/$threadId"
                    : tab.target.kind === "draft"
                      ? "/draft/$draftId"
                      : "/atelier/$atelierId"
                }
                params={
                  tab.target.kind === "server"
                    ? buildThreadRouteParams(
                        scopeThreadRef(tab.target.environmentId, tab.target.threadId),
                      )
                    : tab.target.kind === "draft"
                      ? buildDraftThreadRouteParams(tab.target.draftId)
                      : { atelierId: tab.target.atelierId }
                }
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full",
                    tab.busy
                      ? "bg-success/15 text-success-foreground"
                      : tab.pending
                        ? "bg-warning/15 text-warning-foreground"
                        : "bg-muted text-muted-foreground",
                  )}
                  aria-hidden="true"
                >
                  {tab.target.kind === "atelier" ? (
                    <LayoutGridIcon className="size-3" />
                  ) : providerEntry ? (
                    <ProviderInstanceIcon
                      driverKind={providerEntry.driverKind}
                      displayName={providerEntry.displayName}
                      accentColor={providerEntry.accentColor}
                      className="size-3.5"
                      iconClassName="size-3.5"
                    />
                  ) : (
                    <BotIcon className="size-3" />
                  )}
                </span>
                <span className="min-w-0 truncate font-medium leading-4">{tab.title}</span>
              </Link>
              <button
                type="button"
                aria-label={`Close ${tab.title}`}
                className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground/60 opacity-0 transition hover:bg-muted hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  closeResolvedTab(tab);
                }}
              >
                <XIcon className="size-3" />
              </button>
              {tab.target.kind === "server" ? (
                <Menu>
                  <MenuTrigger
                    aria-label={`Actions for ${tab.title}`}
                    className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground/60 opacity-0 transition hover:bg-muted hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                  >
                    <EllipsisIcon className="size-3.5" />
                  </MenuTrigger>
                  <MenuPopup align="end" side="bottom" className="min-w-44">
                    <MenuGroup>
                      <MenuItem onClick={() => openRenameDialog(tab)}>
                        <PencilIcon />
                        Rename thread
                      </MenuItem>
                      <MenuItem onClick={() => markResolvedTabUnread(tab)}>
                        <EyeOffIcon />
                        Mark unread
                      </MenuItem>
                    </MenuGroup>
                    <MenuSeparator />
                    <MenuGroup>
                      <MenuItem onClick={() => copyResolvedTabPath(tab)}>
                        <FolderIcon />
                        Copy path
                      </MenuItem>
                      <MenuItem onClick={() => copyResolvedTabThreadId(tab)}>
                        <CopyIcon />
                        Copy thread ID
                      </MenuItem>
                    </MenuGroup>
                    <MenuSeparator />
                    <MenuGroup>
                      <MenuItem onClick={() => void archiveResolvedTab(tab)}>
                        <ArchiveIcon />
                        Archive
                      </MenuItem>
                      <MenuItem variant="destructive" onClick={() => void deleteResolvedTab(tab)}>
                        <Trash2Icon />
                        Delete
                      </MenuItem>
                    </MenuGroup>
                  </MenuPopup>
                </Menu>
              ) : null}
            </div>
          );
        })}
        <Menu>
          <MenuTrigger
            render={
              <Button
                aria-label="Open new tab"
                className="size-8 shrink-0 rounded-none text-muted-foreground hover:text-foreground"
                disabled={!activeResolvedTab && projects.length === 0}
                size="icon-sm"
                title={
                  !activeResolvedTab && projects.length === 0
                    ? "Add a project before opening a tab."
                    : "Open new tab"
                }
                variant="ghost"
              >
                <PlusIcon className="size-4" />
              </Button>
            }
          />
          <MenuPopup align="start" side="bottom" className="min-w-44">
            <MenuGroup>
              <MenuItem onClick={startNewTab}>
                <MessageSquarePlusIcon />
                New Chat
              </MenuItem>
              <MenuItem onClick={startNewAtelierTab}>
                <LayoutGridIcon />
                New Atelier
              </MenuItem>
            </MenuGroup>
          </MenuPopup>
        </Menu>
      </div>
      <Dialog
        open={renamingTab !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeRenameDialog();
          }
        }}
      >
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rename thread</DialogTitle>
            <DialogDescription>Update the title shown on this thread tab.</DialogDescription>
          </DialogHeader>
          <DialogPanel className="space-y-4">
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-foreground">Thread title</span>
              <Input
                aria-label="Thread title"
                value={renameTitle}
                onChange={(event) => setRenameTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submitRename();
                  }
                }}
              />
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button variant="outline" onClick={closeRenameDialog}>
              Cancel
            </Button>
            <Button onClick={() => void submitRename()}>Save</Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
