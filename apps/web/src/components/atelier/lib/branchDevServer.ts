import { scopedProjectKey, scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime";
import type { EnvironmentApi, ProjectScript } from "@t3tools/contracts";
import { projectScriptRuntimeEnv } from "@t3tools/shared/projectScripts";

import type { AtelierWorkspace } from "../../../stores/atelierStore";
import { selectThreadTerminalState, useTerminalStateStore } from "../../../terminalStateStore";
import type { Project } from "../../../types";
import {
  extractLoopbackOriginsFromText,
  joinOriginAndPath,
  normalizeLoopbackOrigin,
} from "./frameUrl";

const DEV_SERVER_TERMINAL_COLS = 120;
const DEV_SERVER_TERMINAL_ROWS = 30;
const DEV_SERVER_START_TIMEOUT_MS = 15_000;

export class BranchDevServerError extends Error {
  constructor(
    message: string,
    readonly code:
      | "missing-context"
      | "missing-project"
      | "missing-script"
      | "launch-failed"
      | "no-url",
  ) {
    super(message);
    this.name = "BranchDevServerError";
  }
}

function branchCwd(workspace: AtelierWorkspace, project: Project | null): string | null {
  return workspace.worktreePath ?? workspace.cwd ?? project?.cwd ?? null;
}

function isMatchingWorkspacePath(input: {
  readonly cwd: string | null;
  readonly worktreePath: string | null;
  readonly workspace: AtelierWorkspace;
}): boolean {
  if (input.workspace.worktreePath) {
    return (
      input.worktreePath === input.workspace.worktreePath ||
      input.cwd === input.workspace.worktreePath
    );
  }
  if (input.workspace.cwd) {
    return input.cwd === input.workspace.cwd || input.worktreePath === input.workspace.cwd;
  }
  return true;
}

export function selectBranchLaunchScript(scripts: readonly ProjectScript[]): ProjectScript | null {
  const regularScripts = scripts.filter((script) => !script.runOnWorktreeCreate);
  return regularScripts.find((script) => script.icon === "play") ?? regularScripts[0] ?? null;
}

export function branchDevServerTerminalId(workspaceId: string): string {
  return `atelier-dev-${workspaceId}`;
}

export function terminalLoopbackOriginsForWorkspace(workspace: AtelierWorkspace): string[] {
  if (!workspace.sourceThreadId) return [];

  const origins = new Set<string>();
  const terminalContextById = new Map<string, boolean>();
  const entriesByKey = useTerminalStateStore.getState().terminalEventEntriesByKey;

  for (const entries of Object.values(entriesByKey)) {
    for (const entry of entries) {
      const event = entry.event;
      if (event.threadId !== workspace.sourceThreadId) continue;

      if (event.type === "started" || event.type === "restarted") {
        const matches = isMatchingWorkspacePath({
          cwd: event.snapshot.cwd,
          worktreePath: event.snapshot.worktreePath,
          workspace,
        });
        terminalContextById.set(event.terminalId, matches);
        if (matches) {
          for (const origin of extractLoopbackOriginsFromText(event.snapshot.history)) {
            origins.add(origin);
          }
        }
        continue;
      }

      if (event.type === "output" && terminalContextById.get(event.terminalId)) {
        for (const origin of extractLoopbackOriginsFromText(event.data)) {
          origins.add(origin);
        }
      }
    }
  }

  return [...origins];
}

function currentAppOrigins(): string[] {
  if (typeof window === "undefined") return [];
  return [window.location.origin].flatMap((origin) => {
    const normalized = normalizeLoopbackOrigin(origin);
    return normalized ? [normalized] : [];
  });
}

async function discoverServerOrigin(input: {
  readonly api: EnvironmentApi;
  readonly workspace: AtelierWorkspace;
  readonly cwd: string;
}): Promise<string | null> {
  const terminalOrigins = terminalLoopbackOriginsForWorkspace(input.workspace);
  if (terminalOrigins.length > 0) {
    return terminalOrigins[0] ?? null;
  }

  const result = await input.api.atelier.discoverDevServers({
    environmentId: input.workspace.environmentId,
    cwd: input.cwd,
    ...(input.workspace.worktreePath ? { worktreePath: input.workspace.worktreePath } : {}),
    excludeOrigins: currentAppOrigins(),
  });
  return result.servers[0]?.origin ?? null;
}

function waitForTerminalOrigin(workspace: AtelierWorkspace): Promise<string | null> {
  const immediate = terminalLoopbackOriginsForWorkspace(workspace)[0] ?? null;
  if (immediate) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      unsubscribe();
      resolve(null);
    }, DEV_SERVER_START_TIMEOUT_MS);

    const unsubscribe = useTerminalStateStore.subscribe(() => {
      const origin = terminalLoopbackOriginsForWorkspace(workspace)[0] ?? null;
      if (!origin) return;
      window.clearTimeout(timeout);
      unsubscribe();
      resolve(origin);
    });
  });
}

function isDedicatedTerminalRunning(workspace: AtelierWorkspace): boolean {
  if (!workspace.sourceThreadId) return false;
  const threadRef = scopeThreadRef(workspace.environmentId, workspace.sourceThreadId);
  const state = selectThreadTerminalState(
    useTerminalStateStore.getState().terminalStateByThreadKey,
    threadRef,
  );
  return state.runningTerminalIds.includes(branchDevServerTerminalId(workspace.id));
}

async function launchBranchApp(input: {
  readonly api: EnvironmentApi;
  readonly workspace: AtelierWorkspace;
  readonly project: Project;
  readonly cwd: string;
  readonly script: ProjectScript;
}): Promise<void> {
  if (!input.workspace.sourceThreadId) {
    throw new BranchDevServerError(
      "This Atelier is not attached to a source thread, so it cannot launch the branch app.",
      "missing-context",
    );
  }

  if (isDedicatedTerminalRunning(input.workspace)) {
    return;
  }

  const terminalId = branchDevServerTerminalId(input.workspace.id);
  try {
    await input.api.terminal.open({
      threadId: input.workspace.sourceThreadId,
      terminalId,
      cwd: input.cwd,
      ...(input.workspace.worktreePath ? { worktreePath: input.workspace.worktreePath } : {}),
      cols: DEV_SERVER_TERMINAL_COLS,
      rows: DEV_SERVER_TERMINAL_ROWS,
      env: projectScriptRuntimeEnv({
        project: { cwd: input.project.cwd },
        worktreePath: input.workspace.worktreePath,
      }),
    });
    await input.api.terminal.write({
      threadId: input.workspace.sourceThreadId,
      terminalId,
      data: `${input.script.command}\r`,
    });
  } catch (error) {
    throw new BranchDevServerError(
      error instanceof Error ? error.message : `Failed to run "${input.script.name}".`,
      "launch-failed",
    );
  }
}

export async function resolveBranchPageUrl(input: {
  readonly api: EnvironmentApi | undefined;
  readonly workspace: AtelierWorkspace;
  readonly project: Project | null;
  readonly path: string;
}): Promise<string> {
  if (!input.api) {
    throw new BranchDevServerError("Environment API is not available.", "missing-context");
  }
  if (
    !input.project ||
    scopedProjectKey(input.workspace.projectRef) !==
      scopedProjectKey(scopeProjectRef(input.project.environmentId, input.project.id))
  ) {
    throw new BranchDevServerError("Project metadata is not available.", "missing-project");
  }

  const cwd = branchCwd(input.workspace, input.project);
  if (!cwd) {
    throw new BranchDevServerError(
      "This Atelier does not have a branch working directory.",
      "missing-context",
    );
  }

  const existingOrigin = await discoverServerOrigin({
    api: input.api,
    workspace: input.workspace,
    cwd,
  });
  const existingUrl = existingOrigin ? joinOriginAndPath(existingOrigin, input.path) : null;
  if (existingUrl) return existingUrl;

  const script = selectBranchLaunchScript(input.project.scripts);
  if (!script) {
    throw new BranchDevServerError(
      "No runnable project script is configured for this project.",
      "missing-script",
    );
  }

  await launchBranchApp({
    api: input.api,
    workspace: input.workspace,
    project: input.project,
    cwd,
    script,
  });

  const terminalOrigin = await waitForTerminalOrigin(input.workspace);
  const terminalUrl = terminalOrigin ? joinOriginAndPath(terminalOrigin, input.path) : null;
  if (terminalUrl) return terminalUrl;

  const discoveredOrigin = await discoverServerOrigin({
    api: input.api,
    workspace: input.workspace,
    cwd,
  });
  const discoveredUrl = discoveredOrigin ? joinOriginAndPath(discoveredOrigin, input.path) : null;
  if (discoveredUrl) return discoveredUrl;

  throw new BranchDevServerError(
    `Started "${script.name}", but no localhost URL was detected for this branch.`,
    "no-url",
  );
}
