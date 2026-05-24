import {
  DEFAULT_MODEL,
  ProviderDriverKind,
  type ModelSelection,
  type ProviderInteractionMode,
  type RuntimeMode,
  type ThreadId,
} from "@t3tools/contracts";
import { defaultInstanceIdForDriver } from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import type { MutableRefObject } from "react";

import type { AtelierWorkspace } from "../../../stores/atelierStore";
import { ensureEnvironmentApi, readEnvironmentApi } from "../../../environmentApi";
import { newCommandId, newMessageId, newThreadId } from "../../../lib/utils";
import type { Project, Thread } from "../../../types";
import { atelierEventBus } from "./atelierEventBus";
import type { FrameId } from "./atelierIds";
import { buildAtelierAgentPrompt, type ClickedAtelierElement, orderedFrames } from "./atelierAi";

export interface PendingAtelierFrameRefresh {
  frameId: FrameId;
  requestedAt: string;
}

export type AtelierPendingRefreshRef = MutableRefObject<PendingAtelierFrameRefresh | null>;

export function fallbackAtelierModelSelection(project: Project | null | undefined): ModelSelection {
  return (
    project?.defaultModelSelection ??
    createModelSelection(
      defaultInstanceIdForDriver(ProviderDriverKind.make("codex")),
      DEFAULT_MODEL,
    )
  );
}

export async function ensureAtelierAiThread(input: {
  workspace: AtelierWorkspace;
  activeProject: Project;
  modelSelection: ModelSelection;
  runtimeMode: RuntimeMode;
  interactionMode: ProviderInteractionMode;
  setAiThreadId: (id: AtelierWorkspace["id"], threadId: ThreadId) => void;
}): Promise<ThreadId> {
  if (input.workspace.aiThreadId) {
    return input.workspace.aiThreadId;
  }
  const api = ensureEnvironmentApi(input.workspace.environmentId);
  const nextThreadId = input.workspace.aiThreadId ?? newThreadId();
  const createdAt = new Date().toISOString();
  await api.orchestration.dispatchCommand({
    type: "thread.create",
    commandId: newCommandId(),
    threadId: nextThreadId,
    projectId: input.activeProject.id,
    title: `Atelier: ${input.workspace.title}`,
    modelSelection: input.modelSelection,
    runtimeMode: input.runtimeMode,
    interactionMode: input.interactionMode,
    threadContext: { kind: "atelier", atelierId: input.workspace.id },
    branch: input.workspace.branch,
    worktreePath: input.workspace.worktreePath,
    createdAt,
  });
  input.setAiThreadId(input.workspace.id, nextThreadId);
  return nextThreadId;
}

export async function persistAtelierThreadSettingsForNextTurn(input: {
  workspace: AtelierWorkspace;
  thread: Thread | undefined;
  threadId: ThreadId;
  createdAt: string;
  modelSelection: ModelSelection;
  runtimeMode: RuntimeMode;
  interactionMode: ProviderInteractionMode;
}): Promise<void> {
  if (!input.thread) return;
  const api = readEnvironmentApi(input.workspace.environmentId);
  if (!api) return;

  if (
    input.modelSelection.model !== input.thread.modelSelection.model ||
    input.modelSelection.instanceId !== input.thread.modelSelection.instanceId ||
    JSON.stringify(input.modelSelection.options ?? null) !==
      JSON.stringify(input.thread.modelSelection.options ?? null)
  ) {
    await api.orchestration.dispatchCommand({
      type: "thread.meta.update",
      commandId: newCommandId(),
      threadId: input.threadId,
      modelSelection: input.modelSelection,
    });
  }

  if (input.runtimeMode !== input.thread.runtimeMode) {
    await api.orchestration.dispatchCommand({
      type: "thread.runtime-mode.set",
      commandId: newCommandId(),
      threadId: input.threadId,
      runtimeMode: input.runtimeMode,
      createdAt: input.createdAt,
    });
  }

  if (input.interactionMode !== input.thread.interactionMode) {
    await api.orchestration.dispatchCommand({
      type: "thread.interaction-mode.set",
      commandId: newCommandId(),
      threadId: input.threadId,
      interactionMode: input.interactionMode,
      createdAt: input.createdAt,
    });
  }
}

export function registerAtelierPendingFrameRefresh(
  ref: AtelierPendingRefreshRef,
  pendingRefresh: PendingAtelierFrameRefresh,
): void {
  ref.current = pendingRefresh;
}

export function flushCompletedAtelierFrameRefresh(
  ref: AtelierPendingRefreshRef,
  latestTurn: Thread["latestTurn"] | undefined,
): void {
  const pendingRefresh = ref.current;
  if (!pendingRefresh || !latestTurn?.completedAt) return;
  if (latestTurn.requestedAt < pendingRefresh.requestedAt) return;
  ref.current = null;
  atelierEventBus.emit({ kind: "frame.reloadRequested", frameId: pendingRefresh.frameId });
}

export async function dispatchAtelierElementEdit(input: {
  workspace: AtelierWorkspace;
  project: Project;
  thread: Thread | undefined;
  clickedElement: ClickedAtelierElement;
  userPrompt: string;
  selectedFrameId: FrameId | null;
  modelSelection: ModelSelection;
  runtimeMode: RuntimeMode;
  interactionMode: ProviderInteractionMode;
  pendingRefreshRef: AtelierPendingRefreshRef;
  setAiThreadId: (id: AtelierWorkspace["id"], threadId: ThreadId) => void;
}): Promise<void> {
  const trimmedPrompt = input.userPrompt.trim();
  if (!trimmedPrompt) {
    throw new Error("Describe the edit to make.");
  }
  if (input.clickedElement.frame.source !== "branch") {
    throw new Error("AI Edit can only modify Branch frames.");
  }

  const createdAt = new Date().toISOString();
  const threadId = await ensureAtelierAiThread({
    workspace: input.workspace,
    activeProject: input.project,
    modelSelection: input.modelSelection,
    runtimeMode: input.runtimeMode,
    interactionMode: input.interactionMode,
    setAiThreadId: input.setAiThreadId,
  });
  await persistAtelierThreadSettingsForNextTurn({
    workspace: input.workspace,
    thread: input.thread,
    threadId,
    createdAt,
    modelSelection: input.modelSelection,
    runtimeMode: input.runtimeMode,
    interactionMode: input.interactionMode,
  });
  await ensureEnvironmentApi(input.workspace.environmentId).orchestration.dispatchCommand({
    type: "thread.turn.start",
    commandId: newCommandId(),
    threadId,
    message: {
      messageId: newMessageId(),
      role: "user",
      text: buildAtelierAgentPrompt({
        userPrompt: trimmedPrompt,
        workspace: input.workspace,
        frames: orderedFrames(input.workspace),
        selectedFrameId: input.selectedFrameId,
        targetFrame: input.clickedElement.frame,
        clickedElement: input.clickedElement,
      }),
      attachments: [],
    },
    modelSelection: input.modelSelection,
    titleSeed: trimmedPrompt.slice(0, 80),
    runtimeMode: input.runtimeMode,
    interactionMode: input.interactionMode,
    createdAt,
  });
  registerAtelierPendingFrameRefresh(input.pendingRefreshRef, {
    frameId: input.clickedElement.frame.id,
    requestedAt: createdAt,
  });
}
