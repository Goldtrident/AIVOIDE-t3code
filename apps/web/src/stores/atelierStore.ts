import { scopedProjectKey } from "@t3tools/client-runtime";
import type { EnvironmentId, ScopedProjectRef, ThreadId } from "@t3tools/contracts";
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

import { AtelierId, FrameId, newAtelierId, newFrameId } from "../components/atelier/lib/atelierIds";

const ATELIER_STORAGE_KEY = "t3code:atelier:v1";
const ATELIER_STORAGE_VERSION = 3;

export interface BrowserFrameNode {
  id: FrameId;
  url: string;
  name: string;
  source: BrowserFrameSource;
  branchOrigin?: string | undefined;
  branchPath?: string | undefined;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  title?: string;
}

export type BrowserFrameSource = "branch" | "localhost";
export type BrowserFramePatch = Partial<Omit<BrowserFrameNode, "id">>;

export interface AtelierViewport {
  tx: number;
  ty: number;
  scale: number;
}

export interface AtelierWorkspace {
  id: AtelierId;
  environmentId: EnvironmentId;
  projectRef: ScopedProjectRef;
  projectKey: string;
  sourceThreadId: ThreadId | null;
  branch: string | null;
  worktreePath: string | null;
  cwd: string | null;
  aiThreadId: ThreadId | null;
  title: string;
  frames: Record<FrameId, BrowserFrameNode>;
  frameOrder: FrameId[];
  viewport: AtelierViewport;
  createdAt: number;
  updatedAt: number;
}

interface AtelierState {
  workspaces: Record<AtelierId, AtelierWorkspace>;
  createWorkspace: (projectRef: ScopedProjectRef, context?: AtelierWorkspaceContext) => AtelierId;
  deleteWorkspace: (id: AtelierId) => void;
  renameWorkspace: (id: AtelierId, title: string) => void;
  setAiThreadId: (id: AtelierId, threadId: ThreadId) => void;
  addFrame: (
    id: AtelierId,
    url: string,
    options?: Partial<
      Pick<
        BrowserFrameNode,
        "x" | "y" | "w" | "h" | "title" | "name" | "source" | "branchOrigin" | "branchPath"
      >
    >,
  ) => FrameId | null;
  renameFrame: (id: AtelierId, frameId: FrameId, name: string) => boolean;
  updateFrame: (id: AtelierId, frameId: FrameId, patch: BrowserFramePatch) => void;
  removeFrame: (id: AtelierId, frameId: FrameId) => void;
  bringFrameToFront: (id: AtelierId, frameId: FrameId) => void;
  setViewport: (id: AtelierId, viewport: AtelierViewport) => void;
}

export interface AtelierWorkspaceContext {
  sourceThreadId?: ThreadId | null;
  branch?: string | null;
  worktreePath?: string | null;
  cwd?: string | null;
}

const noopStorage: StateStorage = {
  getItem: () => null,
  removeItem: () => undefined,
  setItem: () => undefined,
};

function createAtelierStorage(): StateStorage {
  return typeof window === "undefined" ? noopStorage : window.localStorage;
}

const DEFAULT_VIEWPORT: AtelierViewport = { tx: 0, ty: 0, scale: 1 };
const DEFAULT_FRAME_WIDTH = 960;
const DEFAULT_FRAME_HEIGHT = 640;
const FRAME_STAGGER = 48;

function deriveDefaultTitle(
  projectKey: string,
  workspaces: Record<string, AtelierWorkspace>,
): string {
  let count = 0;
  for (const workspace of Object.values(workspaces)) {
    if (workspace.projectKey === projectKey) count += 1;
  }
  return count === 0 ? "Atelier" : `Atelier ${count + 1}`;
}

function normalizeFrameOrder(
  frames: Record<FrameId, BrowserFrameNode>,
  frameOrder: FrameId[],
): FrameId[] {
  const seen = new Set<FrameId>();
  const ordered: FrameId[] = [];
  for (const frameId of frameOrder) {
    if (frames[frameId] && !seen.has(frameId)) {
      seen.add(frameId);
      ordered.push(frameId);
    }
  }
  for (const frameId of Object.keys(frames) as FrameId[]) {
    if (!seen.has(frameId)) {
      ordered.push(frameId);
    }
  }
  return ordered;
}

function assignZIndexes(
  frames: Record<FrameId, BrowserFrameNode>,
  frameOrder: FrameId[],
): Record<FrameId, BrowserFrameNode> {
  return frameOrder.reduce<Record<FrameId, BrowserFrameNode>>((nextFrames, frameId, index) => {
    const frame = frames[frameId];
    if (frame) {
      nextFrames[frameId] = { ...frame, zIndex: index + 1 };
    }
    return nextFrames;
  }, {});
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function normalizeFrameName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function frameNameKey(value: string): string {
  return normalizeFrameName(value).toLocaleLowerCase();
}

export function makeUniqueFrameName(
  requestedName: string,
  existingFrames: Iterable<Pick<BrowserFrameNode, "id" | "name">>,
  currentFrameId?: FrameId,
): string {
  const fallback = "Browser frame";
  const base = normalizeFrameName(requestedName) || fallback;
  const used = new Set<string>();
  for (const frame of existingFrames) {
    if (currentFrameId && frame.id === currentFrameId) continue;
    used.add(frameNameKey(frame.name));
  }
  if (!used.has(frameNameKey(base))) {
    return base;
  }
  for (let index = 2; ; index += 1) {
    const candidate = `${base} ${index}`;
    if (!used.has(frameNameKey(candidate))) {
      return candidate;
    }
  }
}

function normalizeFrameSource(
  value: unknown,
  frame: Partial<BrowserFrameNode>,
): BrowserFrameSource {
  if (value === "branch") return "branch";
  return typeof frame.branchOrigin === "string" && typeof frame.branchPath === "string"
    ? "branch"
    : "localhost";
}

function normalizePersistedFrames(value: unknown): Record<FrameId, BrowserFrameNode> | null {
  if (typeof value !== "object" || value === null) return null;
  const frames: Record<FrameId, BrowserFrameNode> = {};
  let index = 0;
  for (const [rawFrameId, rawFrame] of Object.entries(value)) {
    if (typeof rawFrame !== "object" || rawFrame === null) continue;
    const frame = rawFrame as Partial<BrowserFrameNode>;
    if (
      typeof frame.id !== "string" ||
      typeof frame.url !== "string" ||
      typeof frame.x !== "number" ||
      typeof frame.y !== "number" ||
      typeof frame.w !== "number" ||
      typeof frame.h !== "number" ||
      typeof frame.zIndex !== "number"
    ) {
      continue;
    }
    index += 1;
    const frameId = frame.id as FrameId;
    const requestedName =
      typeof frame.name === "string" && frame.name.trim()
        ? frame.name
        : typeof frame.title === "string" && frame.title.trim()
          ? frame.title
          : `Browser frame ${index}`;
    frames[rawFrameId as FrameId] = {
      id: frameId,
      url: frame.url,
      name: makeUniqueFrameName(requestedName, Object.values(frames), frameId),
      source: normalizeFrameSource(frame.source, frame),
      ...(typeof frame.branchOrigin === "string" && frame.branchOrigin
        ? { branchOrigin: frame.branchOrigin }
        : {}),
      ...(typeof frame.branchPath === "string" && frame.branchPath
        ? { branchPath: frame.branchPath }
        : {}),
      x: frame.x,
      y: frame.y,
      w: frame.w,
      h: frame.h,
      zIndex: frame.zIndex,
      ...(typeof frame.title === "string" && frame.title ? { title: frame.title } : {}),
    };
  }
  return frames;
}

function normalizePersistedWorkspace(value: unknown): AtelierWorkspace | null {
  if (typeof value !== "object" || value === null) return null;
  const workspace = value as Partial<AtelierWorkspace>;
  if (
    typeof workspace.id !== "string" ||
    typeof workspace.projectKey !== "string" ||
    typeof workspace.projectRef !== "object" ||
    workspace.projectRef === null ||
    typeof workspace.title !== "string" ||
    !Array.isArray(workspace.frameOrder) ||
    typeof workspace.viewport !== "object" ||
    workspace.viewport === null
  ) {
    return null;
  }
  const frames = normalizePersistedFrames(workspace.frames);
  if (!frames) return null;

  const projectRef = workspace.projectRef;
  const environmentId =
    typeof workspace.environmentId === "string"
      ? workspace.environmentId
      : projectRef.environmentId;

  return {
    ...workspace,
    id: workspace.id,
    environmentId,
    projectRef,
    projectKey: workspace.projectKey,
    sourceThreadId: nullableString(workspace.sourceThreadId) as ThreadId | null,
    branch: nullableString(workspace.branch),
    worktreePath: nullableString(workspace.worktreePath),
    cwd: nullableString(workspace.cwd),
    aiThreadId: nullableString(workspace.aiThreadId) as ThreadId | null,
    title: workspace.title,
    frames,
    frameOrder: workspace.frameOrder as FrameId[],
    viewport: workspace.viewport as AtelierViewport,
    createdAt: typeof workspace.createdAt === "number" ? workspace.createdAt : Date.now(),
    updatedAt: typeof workspace.updatedAt === "number" ? workspace.updatedAt : Date.now(),
  };
}

export interface PersistedAtelierState {
  workspaces: Record<AtelierId, AtelierWorkspace>;
}

export function migratePersistedAtelierState(persistedState: unknown): PersistedAtelierState {
  const candidateWorkspaces = (persistedState as { workspaces?: unknown } | null)?.workspaces;
  if (typeof candidateWorkspaces !== "object" || candidateWorkspaces === null) {
    return { workspaces: {} };
  }
  const workspaces: Record<AtelierId, AtelierWorkspace> = {};
  for (const value of Object.values(candidateWorkspaces)) {
    const workspace = normalizePersistedWorkspace(value);
    if (workspace) {
      workspaces[workspace.id] = workspace;
    }
  }
  return { workspaces };
}

export const useAtelierStore = create<AtelierState>()(
  persist(
    (set) => ({
      workspaces: {},
      createWorkspace: (projectRef, context) => {
        const id = newAtelierId();
        const projectKey = scopedProjectKey(projectRef);
        const now = Date.now();
        set((state) => ({
          workspaces: {
            ...state.workspaces,
            [id]: {
              id,
              environmentId: projectRef.environmentId,
              projectRef,
              projectKey,
              sourceThreadId: context?.sourceThreadId ?? null,
              branch: context?.branch ?? null,
              worktreePath: context?.worktreePath ?? null,
              cwd: context?.cwd ?? null,
              aiThreadId: null,
              title: deriveDefaultTitle(projectKey, state.workspaces),
              frames: {},
              frameOrder: [],
              viewport: { ...DEFAULT_VIEWPORT },
              createdAt: now,
              updatedAt: now,
            },
          },
        }));
        return id;
      },
      deleteWorkspace: (id) =>
        set((state) => {
          if (!state.workspaces[id]) return state;
          const { [id]: _removed, ...rest } = state.workspaces;
          return { workspaces: rest };
        }),
      renameWorkspace: (id, title) =>
        set((state) => {
          const workspace = state.workspaces[id];
          if (!workspace) return state;
          const trimmed = title.trim();
          if (!trimmed || trimmed === workspace.title) return state;
          return {
            workspaces: {
              ...state.workspaces,
              [id]: { ...workspace, title: trimmed, updatedAt: Date.now() },
            },
          };
        }),
      setAiThreadId: (id, threadId) =>
        set((state) => {
          const workspace = state.workspaces[id];
          if (!workspace || workspace.aiThreadId === threadId) return state;
          return {
            workspaces: {
              ...state.workspaces,
              [id]: { ...workspace, aiThreadId: threadId, updatedAt: Date.now() },
            },
          };
        }),
      addFrame: (id, url, options) => {
        const frameId = newFrameId();
        set((state) => {
          const workspace = state.workspaces[id];
          if (!workspace) return state;
          const nextOrder = [...workspace.frameOrder, frameId];
          const offset = workspace.frameOrder.length * FRAME_STAGGER;
          const nextFrame: BrowserFrameNode = {
            id: frameId,
            url,
            name: makeUniqueFrameName(
              options?.name ?? "Browser frame",
              Object.values(workspace.frames),
            ),
            source: options?.source ?? "localhost",
            ...(options?.branchOrigin ? { branchOrigin: options.branchOrigin } : {}),
            ...(options?.branchPath ? { branchPath: options.branchPath } : {}),
            x: options?.x ?? offset,
            y: options?.y ?? offset,
            w: options?.w ?? DEFAULT_FRAME_WIDTH,
            h: options?.h ?? DEFAULT_FRAME_HEIGHT,
            zIndex: nextOrder.length,
            ...(options?.title ? { title: options.title } : {}),
          };
          return {
            workspaces: {
              ...state.workspaces,
              [id]: {
                ...workspace,
                frames: {
                  ...workspace.frames,
                  [frameId]: nextFrame,
                },
                frameOrder: nextOrder,
                updatedAt: Date.now(),
              },
            },
          };
        });
        return frameId;
      },
      renameFrame: (id, frameId, name) => {
        const normalizedName = normalizeFrameName(name);
        if (!normalizedName) return false;
        let renamed = false;
        set((state) => {
          const workspace = state.workspaces[id];
          const frame = workspace?.frames[frameId];
          if (!workspace || !frame) return state;
          const duplicate = Object.values(workspace.frames).some(
            (candidate) =>
              candidate.id !== frameId &&
              frameNameKey(candidate.name) === frameNameKey(normalizedName),
          );
          if (duplicate) return state;
          if (frame.name === normalizedName) {
            renamed = true;
            return state;
          }
          renamed = true;
          return {
            workspaces: {
              ...state.workspaces,
              [id]: {
                ...workspace,
                frames: {
                  ...workspace.frames,
                  [frameId]: { ...frame, name: normalizedName },
                },
                updatedAt: Date.now(),
              },
            },
          };
        });
        return renamed;
      },
      updateFrame: (id, frameId, patch) =>
        set((state) => {
          const workspace = state.workspaces[id];
          const frame = workspace?.frames[frameId];
          if (!workspace || !frame) return state;
          return {
            workspaces: {
              ...state.workspaces,
              [id]: {
                ...workspace,
                frames: {
                  ...workspace.frames,
                  [frameId]: { ...frame, ...patch, id: frame.id },
                },
                updatedAt: Date.now(),
              },
            },
          };
        }),
      removeFrame: (id, frameId) =>
        set((state) => {
          const workspace = state.workspaces[id];
          if (!workspace?.frames[frameId]) return state;
          const { [frameId]: _removed, ...remainingFrames } = workspace.frames;
          const nextOrder = normalizeFrameOrder(
            remainingFrames as Record<FrameId, BrowserFrameNode>,
            workspace.frameOrder.filter((candidate) => candidate !== frameId),
          );
          return {
            workspaces: {
              ...state.workspaces,
              [id]: {
                ...workspace,
                frames: assignZIndexes(
                  remainingFrames as Record<FrameId, BrowserFrameNode>,
                  nextOrder,
                ),
                frameOrder: nextOrder,
                updatedAt: Date.now(),
              },
            },
          };
        }),
      bringFrameToFront: (id, frameId) =>
        set((state) => {
          const workspace = state.workspaces[id];
          if (!workspace?.frames[frameId]) return state;
          const nextOrder = [
            ...workspace.frameOrder.filter((candidate) => candidate !== frameId),
            frameId,
          ];
          return {
            workspaces: {
              ...state.workspaces,
              [id]: {
                ...workspace,
                frames: assignZIndexes(workspace.frames, nextOrder),
                frameOrder: nextOrder,
                updatedAt: Date.now(),
              },
            },
          };
        }),
      setViewport: (id, viewport) =>
        set((state) => {
          const workspace = state.workspaces[id];
          if (!workspace) return state;
          return {
            workspaces: {
              ...state.workspaces,
              [id]: {
                ...workspace,
                viewport,
                updatedAt: Date.now(),
              },
            },
          };
        }),
    }),
    {
      name: ATELIER_STORAGE_KEY,
      version: ATELIER_STORAGE_VERSION,
      partialize: (state) => ({ workspaces: state.workspaces }),
      storage: createJSONStorage(createAtelierStorage),
      migrate: migratePersistedAtelierState,
    },
  ),
);
