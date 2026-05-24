import type { KeybindingCommand, ProjectScript, ThreadId } from "@t3tools/contracts";
import { ThreadId as ThreadIdSchema } from "@t3tools/contracts";
import { projectScriptCwd, projectScriptRuntimeEnv } from "@t3tools/shared/projectScripts";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { useServerAvailableEditors, useServerConfig } from "../../rpc/serverState";
import { useAtelierStore } from "../../stores/atelierStore";
import { selectProjectByRef, useStore } from "../../store";
import { useGitStatus } from "../../lib/gitStatusState";
import { ChatHeader } from "../chat/ChatHeader";
import { readEnvironmentApi } from "../../environmentApi";
import { newCommandId } from "../../lib/utils";
import { readLocalApi } from "../../localApi";
import { isElectron } from "../../env";
import { decodeProjectScriptKeybindingRule } from "../../lib/projectScriptKeybindings";
import { commandForProjectScript, nextProjectScriptId } from "../../projectScripts";
import type { NewProjectScriptInput } from "../ProjectScriptsControl";
import { usePrimaryEnvironmentId } from "../../environments/primary";
import { useSavedEnvironmentRuntimeStore } from "../../environments/runtime";
import { useServerKeybindings } from "../../rpc/serverState";
import type { ThreadTabTarget } from "../../threadTabsStore";
import { ThreadTabs } from "../chat/ThreadTabs";
import { AtelierCanvas } from "./AtelierCanvas";
import { atelierEventBus } from "./lib/atelierEventBus";
import type { AtelierId, FrameId } from "./lib/atelierIds";
import { type FrameWindowRegistry, validateAtelierIframeMessage } from "./lib/iframeProtocol";
import { cn } from "../../lib/utils";

interface AtelierViewProps {
  atelierId: AtelierId;
}

export function AtelierView({ atelierId }: AtelierViewProps) {
  const navigate = useNavigate();
  const workspace = useAtelierStore((state) => state.workspaces[atelierId]);
  const updateFrame = useAtelierStore((state) => state.updateFrame);
  const frameWindowRegistryRef = useRef<FrameWindowRegistry>(new WeakMap());
  const project = useStore((state) =>
    workspace ? selectProjectByRef(state, workspace.projectRef) : undefined,
  );
  const keybindings = useServerKeybindings();
  const availableEditors = useServerAvailableEditors();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const primaryServerConfig = useServerConfig();
  const environmentRuntimeState = useSavedEnvironmentRuntimeStore((state) =>
    workspace ? (state.byId[workspace.environmentId] ?? null) : null,
  );
  const serverConfig =
    primaryEnvironmentId && workspace && workspace.environmentId === primaryEnvironmentId
      ? primaryServerConfig
      : (environmentRuntimeState?.serverConfig ?? primaryServerConfig);
  const headerThreadId = useMemo<ThreadId>(
    () => ThreadIdSchema.make(workspace?.aiThreadId ?? `atelier-${atelierId}`),
    [atelierId, workspace?.aiThreadId],
  );
  const gitCwd = useMemo(
    () =>
      project
        ? projectScriptCwd({
            project: { cwd: project.cwd },
            worktreePath: workspace?.worktreePath ?? null,
          })
        : null,
    [project, workspace?.worktreePath],
  );
  const gitStatusQuery = useGitStatus({
    environmentId: workspace?.environmentId ?? null,
    cwd: gitCwd,
  });
  const isGitRepo = gitStatusQuery.data?.isRepo ?? true;

  useEffect(() => {
    if (workspace) return;
    void navigate({ to: "/", replace: true });
  }, [workspace, navigate]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const message = validateAtelierIframeMessage(event, frameWindowRegistryRef.current);
      if (!message) return;
      if (message.type === "atelier:nav") {
        updateFrame(atelierId, message.frameId, { url: message.url });
        atelierEventBus.emit({
          kind: "frame.navigated",
          frameId: message.frameId,
          url: message.url,
        });
        return;
      }
      if (message.type === "atelier:element-click") {
        atelierEventBus.emit({
          kind: "frame.elementClicked",
          frameId: message.frameId,
          selector: message.selector,
          rect: message.rect,
          ...(message.point ? { point: message.point } : {}),
          tagName: message.tagName,
          ...(message.text ? { text: message.text } : {}),
          ...(message.outerHTML ? { outerHTML: message.outerHTML } : {}),
        });
      }
    };
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [atelierId, updateFrame]);

  const handleFrameWindowLoad = useCallback(
    (frameId: FrameId, frameWindow: Window, origin: string) => {
      frameWindowRegistryRef.current.set(frameWindow, { frameId, origin });
    },
    [],
  );

  const activeTarget = useMemo<ThreadTabTarget | null>(() => {
    if (!workspace) return null;
    return {
      kind: "atelier",
      atelierId: workspace.id,
      projectRef: workspace.projectRef,
    };
  }, [workspace]);

  const persistProjectScripts = useCallback(
    async (
      nextScripts: ProjectScript[],
      input: { keybinding?: string | null; command: KeybindingCommand },
    ) => {
      if (!workspace || !project) return;
      const api = readEnvironmentApi(workspace.environmentId);
      if (!api) return;

      await api.orchestration.dispatchCommand({
        type: "project.meta.update",
        commandId: newCommandId(),
        projectId: project.id,
        scripts: nextScripts,
      });

      const keybindingRule = decodeProjectScriptKeybindingRule({
        keybinding: input.keybinding,
        command: input.command,
      });
      if (isElectron && keybindingRule) {
        const localApi = readLocalApi();
        if (!localApi) {
          throw new Error("Local API unavailable.");
        }
        await localApi.server.upsertKeybinding(keybindingRule);
      }
    },
    [project, workspace],
  );

  const runProjectScript = useCallback(
    async (script: ProjectScript) => {
      if (!workspace || !project) return;
      const api = readEnvironmentApi(workspace.environmentId);
      if (!api) return;

      const cwd = projectScriptCwd({
        project: { cwd: project.cwd },
        worktreePath: workspace.worktreePath ?? null,
      });
      const env = projectScriptRuntimeEnv({
        project: { cwd: project.cwd },
        worktreePath: workspace.worktreePath ?? null,
      });

      await api.terminal.open({
        threadId: headerThreadId,
        terminalId: "default",
        cwd,
        ...(workspace.worktreePath ? { worktreePath: workspace.worktreePath } : {}),
        env,
      });
      await api.terminal.write({
        threadId: headerThreadId,
        terminalId: "default",
        data: `${script.command}\r`,
      });
    },
    [headerThreadId, project, workspace],
  );

  const saveProjectScript = useCallback(
    async (input: NewProjectScriptInput) => {
      if (!project) return;
      const nextId = nextProjectScriptId(
        input.name,
        project.scripts.map((script) => script.id),
      );
      const nextScript: ProjectScript = {
        id: nextId,
        name: input.name,
        command: input.command,
        icon: input.icon,
        runOnWorktreeCreate: input.runOnWorktreeCreate,
      };
      const nextScripts = input.runOnWorktreeCreate
        ? [
            ...project.scripts.map((script) =>
              script.runOnWorktreeCreate ? { ...script, runOnWorktreeCreate: false } : script,
            ),
            nextScript,
          ]
        : [...project.scripts, nextScript];

      await persistProjectScripts(nextScripts, {
        keybinding: input.keybinding,
        command: commandForProjectScript(nextId),
      });
    },
    [persistProjectScripts, project],
  );

  const updateProjectScript = useCallback(
    async (scriptId: string, input: NewProjectScriptInput) => {
      if (!project) return;
      const existingScript = project.scripts.find((script) => script.id === scriptId);
      if (!existingScript) {
        throw new Error("Script not found.");
      }
      const nextScripts = project.scripts.map((script) =>
        script.id === scriptId
          ? {
              ...script,
              name: input.name,
              command: input.command,
              icon: input.icon,
              runOnWorktreeCreate: input.runOnWorktreeCreate,
            }
          : input.runOnWorktreeCreate
            ? { ...script, runOnWorktreeCreate: false }
            : script,
      );

      await persistProjectScripts(nextScripts, {
        keybinding: input.keybinding,
        command: commandForProjectScript(scriptId),
      });
    },
    [persistProjectScripts, project],
  );

  const deleteProjectScript = useCallback(
    async (scriptId: string) => {
      if (!project) return;
      await persistProjectScripts(
        project.scripts.filter((script) => script.id !== scriptId),
        {
          keybinding: null,
          command: commandForProjectScript(scriptId),
        },
      );
    },
    [persistProjectScripts, project],
  );

  if (!workspace || !activeTarget) {
    return null;
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
      <header
        className={cn(
          "border-b border-border",
          isElectron
            ? "drag-region flex h-[52px] items-center px-3 sm:px-5 wco:h-[env(titlebar-area-height)]"
            : "pb-2 pl-[calc(env(safe-area-inset-left)+0.75rem)] pr-[calc(env(safe-area-inset-right)+0.75rem)] pt-2 sm:pb-3 sm:pl-[calc(env(safe-area-inset-left)+1.25rem)] sm:pr-[calc(env(safe-area-inset-right)+1.25rem)] sm:pt-3",
        )}
      >
        <ChatHeader
          activeThreadEnvironmentId={workspace.environmentId}
          activeThreadId={headerThreadId}
          activeProjectName={project?.name}
          activeBranchName={workspace.branch}
          isGitRepo={isGitRepo}
          openInCwd={gitCwd}
          activeProjectScripts={project?.scripts}
          preferredScriptId={null}
          keybindings={serverConfig?.keybindings ?? keybindings}
          availableEditors={availableEditors}
          diffToggleShortcutLabel={null}
          gitCwd={gitCwd}
          diffOpen={false}
          workspaceSidebarOpen={false}
          onRunProjectScript={runProjectScript}
          onAddProjectScript={saveProjectScript}
          onUpdateProjectScript={updateProjectScript}
          onDeleteProjectScript={deleteProjectScript}
          onToggleDiff={() => undefined}
          onToggleWorkspaceSidebar={() => undefined}
          showUtilityToggles={false}
        />
      </header>
      <ThreadTabs activeTarget={activeTarget} />
      <AtelierCanvas workspace={workspace} onFrameWindowLoad={handleFrameWindowLoad} />
    </div>
  );
}

export default AtelierView;
