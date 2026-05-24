import {
  ApprovalRequestId,
  type ModelSelection,
  type ProviderApprovalDecision,
  ProviderInstanceId,
  type ProviderInteractionMode,
  type RuntimeMode,
  type ScopedThreadRef,
  type ServerProvider,
  type ThreadId,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime";
import { BotIcon, ChevronLeftIcon, ChevronRightIcon, SquareIcon } from "lucide-react";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AtelierWorkspace } from "../../stores/atelierStore";
import { useAtelierStore } from "../../stores/atelierStore";
import { ensureEnvironmentApi } from "../../environmentApi";
import { retainThreadDetailSubscription } from "../../environments/runtime/service";
import { cn, newCommandId, newMessageId } from "../../lib/utils";
import { derivePendingApprovals, derivePendingUserInputs, derivePhase } from "../../session-logic";
import { selectProjectByRef, selectThreadByRef, useStore } from "../../store";
import { DEFAULT_INTERACTION_MODE, DEFAULT_RUNTIME_MODE, type Thread } from "../../types";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Spinner } from "../ui/spinner";
import type { FrameId } from "./lib/atelierIds";
import {
  buildAtelierAgentPrompt,
  extractAtelierUserPrompt,
  looksLikeAtelierEditRequest,
  orderedFrames,
  resolveAtelierEditTarget,
} from "./lib/atelierAi";
import {
  ensureAtelierAiThread,
  type AtelierPendingRefreshRef,
  fallbackAtelierModelSelection,
  flushCompletedAtelierFrameRefresh,
  persistAtelierThreadSettingsForNextTurn,
  registerAtelierPendingFrameRefresh,
} from "./lib/atelierThread";
import {
  buildPendingUserInputAnswers,
  derivePendingUserInputProgress,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "../../pendingUserInput";
import {
  type ComposerImageAttachment,
  type DraftId,
  useComposerDraftStore,
} from "../../composerDraftStore";
import type { TerminalContextDraft } from "../../lib/terminalContext";
import { appendTerminalContextsToPrompt } from "../../lib/terminalContext";
import { useTheme } from "../../hooks/useTheme";
import { useSettings } from "../../hooks/useSettings";
import { useServerConfig } from "../../rpc/serverState";
import { usePrimaryEnvironmentId } from "../../environments/primary";
import { useSavedEnvironmentRuntimeStore } from "../../environments/runtime";
import { resolveAppModelSelectionForInstance } from "../../modelSelection";
import { ChatComposer, type ChatComposerHandle } from "../chat/ChatComposer";
import { formatOutgoingPrompt } from "../chat/formatOutgoingPrompt";
import { deriveComposerSendState, readFileAsDataUrl } from "../ChatView.logic";

interface AtelierAISidebarProps {
  pendingRefreshRef: AtelierPendingRefreshRef;
  selectedFrameId: FrameId | null;
  workspace: AtelierWorkspace;
}

const EMPTY_PROVIDERS: ServerProvider[] = [];
const EMPTY_PENDING_USER_INPUT_ANSWERS: Record<string, PendingUserInputDraftAnswer> = {};
const EMPTY_KEYBINDINGS: ResolvedKeybindingsConfig = [];
const IMAGE_ONLY_ATELIER_PROMPT =
  "[User attached one or more images without additional text. Use the image(s) and the Atelier context to answer or make the requested UI edit.]";

function atelierDraftId(workspaceId: string): DraftId {
  return `atelier:${workspaceId}` as DraftId;
}

function isWorking(thread: Thread | undefined): boolean {
  return (
    thread?.session?.orchestrationStatus === "running" || thread?.latestTurn?.state === "running"
  );
}

function messageBubbleClass(role: Thread["messages"][number]["role"]) {
  if (role === "user") return "ml-8 border-primary/20 bg-primary/10 text-foreground";
  if (role === "assistant") return "mr-8 border-border/70 bg-background/60 text-foreground";
  return "mr-8 border-muted bg-muted/50 text-muted-foreground";
}

const MIN_SIDEBAR_WIDTH = 260;
const MAX_SIDEBAR_WIDTH = 640;
const DEFAULT_SIDEBAR_WIDTH = 448;

export function AtelierAISidebar({
  pendingRefreshRef,
  selectedFrameId,
  workspace,
}: AtelierAISidebarProps) {
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH);
  const [collapsed, setCollapsed] = useState(false);
  const [respondingApprovalIds, setRespondingApprovalIds] = useState<ApprovalRequestId[]>([]);
  const [respondingUserInputRequestIds, setRespondingUserInputRequestIds] = useState<
    ApprovalRequestId[]
  >([]);
  const [pendingUserInputAnswersByRequestId, setPendingUserInputAnswersByRequestId] = useState<
    Record<string, Record<string, PendingUserInputDraftAnswer>>
  >({});
  const [pendingUserInputQuestionIndexByRequestId, setPendingUserInputQuestionIndexByRequestId] =
    useState<Record<string, number>>({});
  const setAiThreadId = useAtelierStore((state) => state.setAiThreadId);
  const project = useStore((state) => selectProjectByRef(state, workspace.projectRef));
  const threadRef = useMemo(
    () =>
      workspace.aiThreadId ? scopeThreadRef(workspace.environmentId, workspace.aiThreadId) : null,
    [workspace.aiThreadId, workspace.environmentId],
  );
  const draftId = useMemo(() => atelierDraftId(workspace.id), [workspace.id]);
  const routeThreadRef = useMemo<ScopedThreadRef>(
    () =>
      threadRef ?? scopeThreadRef(workspace.environmentId, `atelier-${workspace.id}` as ThreadId),
    [threadRef, workspace.environmentId, workspace.id],
  );
  const composerDraftTarget: ScopedThreadRef | DraftId = threadRef ?? draftId;
  const thread = useStore((state) => selectThreadByRef(state, threadRef ?? undefined));
  const settings = useSettings();
  const { resolvedTheme } = useTheme();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const primaryServerConfig = useServerConfig();
  const environmentRuntimeState = useSavedEnvironmentRuntimeStore(
    (state) => state.byId[workspace.environmentId] ?? null,
  );
  const serverConfig =
    primaryEnvironmentId && workspace.environmentId === primaryEnvironmentId
      ? primaryServerConfig
      : (environmentRuntimeState?.serverConfig ?? primaryServerConfig);
  const providerStatuses = serverConfig?.providers ?? EMPTY_PROVIDERS;
  const keybindings = serverConfig?.keybindings ?? EMPTY_KEYBINDINGS;
  const composerRef = useRef<ChatComposerHandle | null>(null);
  const promptRef = useRef("");
  const composerImagesRef = useRef<ComposerImageAttachment[]>([]);
  const composerTerminalContextsRef = useRef<TerminalContextDraft[]>([]);
  const shouldAutoScrollRef = useRef(true);
  const setComposerDraftPrompt = useComposerDraftStore((store) => store.setPrompt);
  const addComposerDraftImages = useComposerDraftStore((store) => store.addImages);
  const setComposerDraftTerminalContexts = useComposerDraftStore(
    (store) => store.setTerminalContexts,
  );
  const clearComposerDraftContent = useComposerDraftStore((store) => store.clearComposerContent);
  const setComposerDraftModelSelection = useComposerDraftStore((store) => store.setModelSelection);
  const setStickyComposerModelSelection = useComposerDraftStore(
    (store) => store.setStickyModelSelection,
  );
  const setComposerDraftRuntimeMode = useComposerDraftStore((store) => store.setRuntimeMode);
  const setComposerDraftInteractionMode = useComposerDraftStore(
    (store) => store.setInteractionMode,
  );
  const composerRuntimeMode = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.runtimeMode ?? null,
  );
  const composerInteractionMode = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.interactionMode ?? null,
  );

  useEffect(() => {
    if (!workspace.aiThreadId) return;
    return retainThreadDetailSubscription(workspace.environmentId, workspace.aiThreadId);
  }, [workspace.aiThreadId, workspace.environmentId]);

  useEffect(() => {
    flushCompletedAtelierFrameRefresh(pendingRefreshRef, thread?.latestTurn);
  }, [pendingRefreshRef, thread?.latestTurn]);

  const frames = useMemo(() => orderedFrames(workspace), [workspace]);
  const pendingApprovals = useMemo(
    () => derivePendingApprovals(thread?.activities ?? []),
    [thread?.activities],
  );
  const pendingUserInputs = useMemo(
    () => derivePendingUserInputs(thread?.activities ?? []),
    [thread?.activities],
  );
  const activePendingUserInput = pendingUserInputs[0] ?? null;
  const activePendingDraftAnswers = useMemo(
    () =>
      activePendingUserInput
        ? (pendingUserInputAnswersByRequestId[activePendingUserInput.requestId] ??
          EMPTY_PENDING_USER_INPUT_ANSWERS)
        : EMPTY_PENDING_USER_INPUT_ANSWERS,
    [activePendingUserInput, pendingUserInputAnswersByRequestId],
  );
  const activePendingQuestionIndex = activePendingUserInput
    ? (pendingUserInputQuestionIndexByRequestId[activePendingUserInput.requestId] ?? 0)
    : 0;
  const activePendingProgress = useMemo(
    () =>
      activePendingUserInput
        ? derivePendingUserInputProgress(
            activePendingUserInput.questions,
            activePendingDraftAnswers,
            activePendingQuestionIndex,
          )
        : null,
    [activePendingDraftAnswers, activePendingQuestionIndex, activePendingUserInput],
  );
  const activePendingResolvedAnswers = useMemo(
    () =>
      activePendingUserInput
        ? buildPendingUserInputAnswers(activePendingUserInput.questions, activePendingDraftAnswers)
        : null,
    [activePendingDraftAnswers, activePendingUserInput],
  );
  const activePendingIsResponding = activePendingUserInput
    ? respondingUserInputRequestIds.includes(activePendingUserInput.requestId)
    : false;
  const runtimeMode = composerRuntimeMode ?? thread?.runtimeMode ?? DEFAULT_RUNTIME_MODE;
  const interactionMode =
    composerInteractionMode ?? thread?.interactionMode ?? DEFAULT_INTERACTION_MODE;
  const phase = thread ? derivePhase(thread.session ?? null) : "ready";
  const isThreadWorking = isWorking(thread) || sending;

  const sendPrompt = useCallback(async () => {
    if (activePendingProgress) {
      if (activePendingProgress.isLastQuestion) {
        if (activePendingResolvedAnswers && activePendingUserInput && workspace.aiThreadId) {
          setRespondingUserInputRequestIds((ids) => [...ids, activePendingUserInput.requestId]);
          try {
            await ensureEnvironmentApi(workspace.environmentId).orchestration.dispatchCommand({
              type: "thread.user-input.respond",
              commandId: newCommandId(),
              threadId: workspace.aiThreadId,
              requestId: activePendingUserInput.requestId,
              answers: activePendingResolvedAnswers,
              createdAt: new Date().toISOString(),
            });
          } finally {
            setRespondingUserInputRequestIds((ids) =>
              ids.filter((id) => id !== activePendingUserInput.requestId),
            );
          }
        }
        return;
      }
      setPendingUserInputQuestionIndexByRequestId((existing) =>
        activePendingUserInput
          ? {
              ...existing,
              [activePendingUserInput.requestId]: activePendingProgress.questionIndex + 1,
            }
          : existing,
      );
      return;
    }

    const sendCtx = composerRef.current?.getSendContext();
    if (!sendCtx) return;
    const {
      images: composerImages,
      terminalContexts: composerTerminalContexts,
      selectedProvider,
      selectedModel,
      selectedProviderModels,
      selectedPromptEffort,
      selectedModelSelection,
    } = sendCtx;
    const promptForSend = promptRef.current;
    const {
      trimmedPrompt: trimmed,
      sendableTerminalContexts,
      hasSendableContent,
    } = deriveComposerSendState({
      prompt: promptForSend,
      imageCount: composerImages.length,
      terminalContexts: composerTerminalContexts,
    });
    if (sending) return;
    if (!project) {
      setError("No project is available for this Atelier.");
      return;
    }
    if (!hasSendableContent) return;

    const editLike = looksLikeAtelierEditRequest(trimmed);
    const editResolution = editLike
      ? resolveAtelierEditTarget(trimmed, frames)
      : ({ kind: "none" } as const);
    if (editLike && editResolution.kind === "none") {
      setError('Name a branch frame, such as: Change icon in "Homepage".');
      return;
    }
    if (editResolution.kind === "ambiguous") {
      setError(`Multiple frames matched: ${editResolution.names.join(", ")}.`);
      return;
    }
    if (editResolution.kind === "localhost") {
      setError(
        `"${editResolution.frame.name}" is a localhost frame. Use a Branch frame for edits.`,
      );
      return;
    }

    setSending(true);
    setError(null);
    const createdAt = new Date().toISOString();
    const messageId = newMessageId();
    try {
      const threadId = await ensureAtelierAiThread({
        workspace,
        activeProject: project,
        modelSelection: selectedModelSelection,
        runtimeMode,
        interactionMode,
        setAiThreadId,
      });
      const targetFrame = editResolution.kind === "branch" ? editResolution.frame : null;
      const messagePrompt = appendTerminalContextsToPrompt(
        trimmed || IMAGE_ONLY_ATELIER_PROMPT,
        sendableTerminalContexts,
      );
      const messageText = formatOutgoingPrompt({
        provider: selectedProvider,
        model: selectedModel,
        models: selectedProviderModels,
        effort: selectedPromptEffort,
        text: buildAtelierAgentPrompt({
          userPrompt: messagePrompt,
          workspace,
          frames,
          selectedFrameId,
          targetFrame,
        }),
      });
      const attachments = await Promise.all(
        composerImages.map(async (image) => ({
          type: "image" as const,
          name: image.name,
          mimeType: image.mimeType,
          sizeBytes: image.sizeBytes,
          dataUrl: await readFileAsDataUrl(image.file),
        })),
      );
      await persistAtelierThreadSettingsForNextTurn({
        workspace,
        thread,
        threadId,
        createdAt,
        modelSelection: selectedModelSelection,
        runtimeMode,
        interactionMode,
      });
      await ensureEnvironmentApi(workspace.environmentId).orchestration.dispatchCommand({
        type: "thread.turn.start",
        commandId: newCommandId(),
        threadId,
        message: {
          messageId,
          role: "user",
          text: messageText,
          attachments,
        },
        modelSelection: selectedModelSelection,
        titleSeed: trimmed.slice(0, 80) || "Atelier image",
        runtimeMode,
        interactionMode,
        createdAt,
      });
      if (targetFrame) {
        registerAtelierPendingFrameRefresh(pendingRefreshRef, {
          frameId: targetFrame.id,
          requestedAt: createdAt,
        });
      }
      promptRef.current = "";
      clearComposerDraftContent(composerDraftTarget);
      composerRef.current?.resetCursorState();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Failed to send Atelier message.");
      if (
        promptRef.current.length === 0 &&
        composerImagesRef.current.length === 0 &&
        composerTerminalContextsRef.current.length === 0
      ) {
        promptRef.current = promptForSend;
        setComposerDraftPrompt(composerDraftTarget, promptForSend);
        addComposerDraftImages(composerDraftTarget, composerImages);
        setComposerDraftTerminalContexts(composerDraftTarget, sendableTerminalContexts);
        composerRef.current?.resetCursorState({ prompt: promptForSend, detectTrigger: true });
      }
    } finally {
      setSending(false);
    }
  }, [
    activePendingProgress,
    activePendingResolvedAnswers,
    activePendingUserInput,
    addComposerDraftImages,
    clearComposerDraftContent,
    composerDraftTarget,
    frames,
    interactionMode,
    project,
    pendingRefreshRef,
    runtimeMode,
    selectedFrameId,
    sending,
    setAiThreadId,
    setComposerDraftPrompt,
    setComposerDraftTerminalContexts,
    thread,
    workspace,
  ]);

  const stopThread = useCallback(async () => {
    if (!workspace.aiThreadId) return;
    await ensureEnvironmentApi(workspace.environmentId).orchestration.dispatchCommand({
      type: "thread.turn.interrupt",
      commandId: newCommandId(),
      threadId: workspace.aiThreadId,
      createdAt: new Date().toISOString(),
    });
  }, [workspace.aiThreadId, workspace.environmentId]);

  const respondToApproval = useCallback(
    async (requestId: ApprovalRequestId, decision: ProviderApprovalDecision) => {
      if (!workspace.aiThreadId) return;
      setRespondingApprovalIds((ids) => [...ids, requestId]);
      try {
        await ensureEnvironmentApi(workspace.environmentId).orchestration.dispatchCommand({
          type: "thread.approval.respond",
          commandId: newCommandId(),
          threadId: workspace.aiThreadId,
          requestId,
          decision,
          createdAt: new Date().toISOString(),
        });
      } finally {
        setRespondingApprovalIds((ids) => ids.filter((id) => id !== requestId));
      }
    },
    [workspace.aiThreadId, workspace.environmentId],
  );

  const selectPendingUserInputOption = useCallback(
    (questionId: string, optionLabel: string) => {
      if (!activePendingUserInput) return;
      setPendingUserInputAnswersByRequestId((existing) => {
        const question = activePendingUserInput.questions.find((entry) => entry.id === questionId);
        if (!question) return existing;
        return {
          ...existing,
          [activePendingUserInput.requestId]: {
            ...existing[activePendingUserInput.requestId],
            [questionId]: togglePendingUserInputOptionSelection(
              question,
              existing[activePendingUserInput.requestId]?.[questionId],
              optionLabel,
            ),
          },
        };
      });
    },
    [activePendingUserInput],
  );

  const advancePendingUserInput = useCallback(() => {
    void sendPrompt();
  }, [sendPrompt]);

  const previousPendingUserInputQuestion = useCallback(() => {
    if (!activePendingUserInput) return;
    setPendingUserInputQuestionIndexByRequestId((existing) => ({
      ...existing,
      [activePendingUserInput.requestId]: Math.max(activePendingQuestionIndex - 1, 0),
    }));
  }, [activePendingQuestionIndex, activePendingUserInput]);

  const changePendingUserInputCustomAnswer = useCallback(
    (questionId: string, value: string) => {
      if (!activePendingUserInput) return;
      promptRef.current = value;
      setPendingUserInputAnswersByRequestId((existing) => ({
        ...existing,
        [activePendingUserInput.requestId]: {
          ...existing[activePendingUserInput.requestId],
          [questionId]: setPendingUserInputCustomAnswer(
            existing[activePendingUserInput.requestId]?.[questionId],
            value,
          ),
        },
      }));
    },
    [activePendingUserInput],
  );

  const handleProviderModelSelect = useCallback(
    (instanceId: ProviderInstanceId, model: string) => {
      const resolvedModel = resolveAppModelSelectionForInstance(
        instanceId,
        settings,
        providerStatuses,
        model,
      );
      if (!resolvedModel) {
        composerRef.current?.focusAtEnd();
        return;
      }
      const nextModelSelection: ModelSelection = {
        instanceId,
        model: resolvedModel,
      };
      setComposerDraftModelSelection(composerDraftTarget, nextModelSelection);
      setStickyComposerModelSelection(nextModelSelection);
      composerRef.current?.focusAtEnd();
    },
    [
      composerDraftTarget,
      providerStatuses,
      setComposerDraftModelSelection,
      setStickyComposerModelSelection,
      settings,
    ],
  );

  const handleRuntimeModeChange = useCallback(
    (mode: RuntimeMode) => {
      setComposerDraftRuntimeMode(composerDraftTarget, mode);
      composerRef.current?.focusAtEnd();
    },
    [composerDraftTarget, setComposerDraftRuntimeMode],
  );

  const handleInteractionModeChange = useCallback(
    (mode: ProviderInteractionMode) => {
      setComposerDraftInteractionMode(composerDraftTarget, mode);
      composerRef.current?.focusAtEnd();
    },
    [composerDraftTarget, setComposerDraftInteractionMode],
  );

  const toggleInteractionMode = useCallback(() => {
    handleInteractionModeChange(interactionMode === "plan" ? "default" : "plan");
  }, [handleInteractionModeChange, interactionMode]);

  const focusComposer = useCallback(() => {
    composerRef.current?.focusAtEnd();
  }, []);

  const activeProjectDefaultModelSelection = fallbackAtelierModelSelection(project);
  const gitCwd = workspace.worktreePath ?? project?.cwd ?? null;

  const handleResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const startWidth = sidebarWidth;
      const handleMove = (e: PointerEvent) => {
        setSidebarWidth(
          Math.min(
            MAX_SIDEBAR_WIDTH,
            Math.max(MIN_SIDEBAR_WIDTH, startWidth + (e.clientX - startX)),
          ),
        );
      };
      const handleUp = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
      };
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
    },
    [sidebarWidth],
  );

  if (collapsed) {
    return (
      <button
        type="button"
        aria-label="Expand Atelier AI sidebar"
        data-atelier-control="true"
        className="absolute left-4 top-16 z-30 mt-2 flex h-9 items-center gap-2 rounded-lg border border-border/60 bg-background/62 px-3 text-sm font-semibold text-foreground shadow-xl/10 backdrop-blur-xl hover:bg-background/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setCollapsed(false)}
      >
        <BotIcon className="size-4 text-muted-foreground" />
        <ChevronRightIcon className="size-3.5 text-muted-foreground" />
      </button>
    );
  }

  return (
    <aside
      className="absolute bottom-4 left-4 top-16 z-30 flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/60 bg-background/62 text-foreground shadow-xl/10 backdrop-blur-xl"
      style={{ width: sidebarWidth }}
      data-atelier-control="true"
      onPointerDown={(event) => event.stopPropagation()}
    >
      {/* Right-edge resize handle */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize group"
        onPointerDown={handleResizePointerDown}
      >
        <div className="absolute inset-y-4 right-0 w-px rounded-full bg-border/0 transition-colors group-hover:bg-border/80" />
      </div>

      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/60 px-3">
        <BotIcon className="size-4 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">Atelier AI</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {workspace.branch ?? "Branch workspace"}
          </p>
        </div>
        {isThreadWorking ? (
          <Button aria-label="Stop Atelier AI" size="icon-xs" variant="ghost" onClick={stopThread}>
            <SquareIcon className="size-3.5" />
          </Button>
        ) : null}
        <Button
          aria-label="Collapse Atelier AI sidebar"
          size="icon-xs"
          variant="ghost"
          onClick={() => setCollapsed(true)}
        >
          <ChevronLeftIcon className="size-3.5" />
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1" hideScrollbars>
        <div className="space-y-2 p-3">
          {(thread?.messages ?? []).map((message) => (
            <div
              key={message.id}
              className={cn(
                "rounded-lg border p-2 text-xs leading-relaxed",
                messageBubbleClass(message.role),
              )}
            >
              <p className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">
                {message.role}
              </p>
              <p className="whitespace-pre-wrap break-words">
                {message.role === "user" ? extractAtelierUserPrompt(message.text) : message.text}
              </p>
            </div>
          ))}
          {isThreadWorking ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner className="size-3" />
              Working
            </div>
          ) : null}
        </div>
      </ScrollArea>
      <div className="shrink-0 border-t border-border/60 p-3">
        {error ? <p className="mb-2 text-xs text-destructive-foreground">{error}</p> : null}
        <ChatComposer
          composerRef={composerRef}
          composerDraftTarget={composerDraftTarget}
          environmentId={workspace.environmentId}
          routeKind={threadRef ? "server" : "draft"}
          routeThreadRef={routeThreadRef}
          draftId={threadRef ? null : draftId}
          activeThreadId={thread?.id ?? null}
          activeThreadEnvironmentId={thread?.environmentId}
          activeThread={thread}
          isServerThread={Boolean(threadRef)}
          isLocalDraftThread={!threadRef}
          phase={phase}
          isConnecting={false}
          isSendBusy={sending}
          isPreparingWorktree={false}
          environmentUnavailable={null}
          activePendingApproval={pendingApprovals[0] ?? null}
          pendingApprovals={pendingApprovals}
          pendingUserInputs={pendingUserInputs}
          activePendingProgress={activePendingProgress}
          activePendingResolvedAnswers={activePendingResolvedAnswers}
          activePendingIsResponding={activePendingIsResponding}
          activePendingDraftAnswers={activePendingDraftAnswers}
          activePendingQuestionIndex={activePendingQuestionIndex}
          respondingRequestIds={[...respondingApprovalIds, ...respondingUserInputRequestIds]}
          showPlanFollowUpPrompt={false}
          activeProposedPlan={null}
          activePlan={null}
          sidebarProposedPlan={null}
          planSidebarLabel="Plan"
          planSidebarOpen={false}
          runtimeMode={runtimeMode}
          interactionMode={interactionMode}
          lockedProvider={null}
          providerStatuses={providerStatuses as ServerProvider[]}
          activeProjectDefaultModelSelection={activeProjectDefaultModelSelection}
          activeThreadModelSelection={thread?.modelSelection}
          activeThreadActivities={thread?.activities}
          resolvedTheme={resolvedTheme}
          settings={settings}
          keybindings={keybindings}
          terminalOpen={false}
          gitCwd={gitCwd}
          promptRef={promptRef}
          composerImagesRef={composerImagesRef}
          composerTerminalContextsRef={composerTerminalContextsRef}
          shouldAutoScrollRef={shouldAutoScrollRef}
          scheduleStickToBottom={() => undefined}
          onSend={sendPrompt}
          onInterrupt={stopThread}
          onImplementPlanInNewThread={() => undefined}
          onRespondToApproval={respondToApproval}
          onSelectActivePendingUserInputOption={selectPendingUserInputOption}
          onAdvanceActivePendingUserInput={advancePendingUserInput}
          onPreviousActivePendingUserInputQuestion={previousPendingUserInputQuestion}
          onChangeActivePendingUserInputCustomAnswer={changePendingUserInputCustomAnswer}
          onProviderModelSelect={handleProviderModelSelect}
          toggleInteractionMode={toggleInteractionMode}
          handleRuntimeModeChange={handleRuntimeModeChange}
          handleInteractionModeChange={handleInteractionModeChange}
          togglePlanSidebar={() => undefined}
          focusComposer={focusComposer}
          scheduleComposerFocus={focusComposer}
          setThreadError={(_threadId, nextError) => setError(nextError)}
          onExpandImage={() => undefined}
        />
      </div>
    </aside>
  );
}
