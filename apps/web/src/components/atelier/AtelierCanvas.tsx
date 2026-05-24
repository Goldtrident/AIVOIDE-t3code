import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime";
import { useShallow } from "zustand/react/shallow";

import {
  type AtelierWorkspace,
  type BrowserFramePatch,
  type BrowserFrameNode,
  makeUniqueFrameName,
  useAtelierStore,
} from "../../stores/atelierStore";
import { readEnvironmentApi } from "../../environmentApi";
import { isElectron } from "../../env";
import { cn } from "../../lib/utils";
import { selectProjectsAcrossEnvironments, useStore } from "../../store";
import { AddFrameDialog } from "./AddFrameDialog";
import { AtelierAISidebar } from "./AtelierAISidebar";
import { AtelierBottomToolbar } from "./AtelierBottomToolbar";
import { AtelierToolbar } from "./AtelierToolbar";
import { BrowserFrame } from "./BrowserFrame";
import { ClickEditPopover, type ClickEditTarget } from "./ClickEditPopover";
import type { FrameId } from "./lib/atelierIds";
import { atelierEventBus } from "./lib/atelierEventBus";
import type { AtelierPendingRefreshRef } from "./lib/atelierThread";
import type { AtelierTool } from "./lib/atelierTool";
import { resolveBranchPageUrl } from "./lib/branchDevServer";
import { fitWorldRectToScreen, frameBounds, screenToWorld, worldToScreen } from "./lib/coords";
import { useCanvasViewport } from "./hooks/useCanvasViewport";

const NEW_FRAME_WIDTH = 960;
const NEW_FRAME_HEIGHT = 640;
const FRAME_HEADER_HEIGHT = 40;

interface AtelierCanvasProps {
  workspace: AtelierWorkspace;
  onFrameWindowLoad: (frameId: FrameId, frameWindow: Window, origin: string) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function isInteractiveCanvasControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(
      target.closest(
        "button,input,textarea,select,a,[role='button'],[data-atelier-control='true']",
      ),
    )
  );
}

export function AtelierCanvas({ onFrameWindowLoad, workspace }: AtelierCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pendingRefreshRef = useRef<AtelierPendingRefreshRef["current"]>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<AtelierTool>("select");
  const [clickEditTarget, setClickEditTarget] = useState<ClickEditTarget | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<FrameId | null>(null);
  const projects = useStore(useShallow(selectProjectsAcrossEnvironments));
  const addFrame = useAtelierStore((state) => state.addFrame);
  const updateFrame = useAtelierStore((state) => state.updateFrame);
  const renameFrame = useAtelierStore((state) => state.renameFrame);
  const removeFrame = useAtelierStore((state) => state.removeFrame);
  const bringFrameToFront = useAtelierStore((state) => state.bringFrameToFront);
  const persistViewport = useAtelierStore((state) => state.setViewport);
  const persistCanvasViewport = useCallback(
    (nextViewport: AtelierWorkspace["viewport"]) => {
      persistViewport(workspace.id, nextViewport);
    },
    [persistViewport, workspace.id],
  );

  const { handleWheel, setViewport, spacePressed, startPan, viewport, zoomBy } = useCanvasViewport({
    initialViewport: workspace.viewport,
    onPersistViewport: persistCanvasViewport,
    viewportElementRef: viewportRef,
  });

  const orderedFrames = useMemo(
    () =>
      workspace.frameOrder
        .map((frameId) => workspace.frames[frameId])
        .filter((frame): frame is BrowserFrameNode => Boolean(frame)),
    [workspace.frameOrder, workspace.frames],
  );
  const project = useMemo(
    () =>
      projects.find(
        (candidate) =>
          scopedProjectKey(scopeProjectRef(candidate.environmentId, candidate.id)) ===
          workspace.projectKey,
      ) ?? null,
    [projects, workspace.projectKey],
  );
  const canAddBranchFrame = Boolean(
    workspace.sourceThreadId && (workspace.worktreePath ?? workspace.cwd ?? project?.cwd),
  );
  const branchLabel = workspace.branch
    ? `Path on ${workspace.branch}`
    : workspace.worktreePath
      ? "Path on this worktree"
      : "Path on this branch";

  const isFrameNameAvailable = useCallback(
    (name: string) => {
      const key = name.trim().toLocaleLowerCase();
      if (!key) return false;
      return !Object.values(workspace.frames).some(
        (frame) => frame.name.trim().toLocaleLowerCase() === key,
      );
    },
    [workspace.frames],
  );
  const makeFrameNameUnique = useCallback(
    (name: string) => makeUniqueFrameName(name, Object.values(workspace.frames)),
    [workspace.frames],
  );

  useEffect(() => {
    if (selectedFrameId && !workspace.frames[selectedFrameId]) {
      setSelectedFrameId(null);
    }
  }, [selectedFrameId, workspace.frames]);

  useEffect(() => {
    if (clickEditTarget && !workspace.frames[clickEditTarget.frame.id]) {
      setClickEditTarget(null);
    }
  }, [clickEditTarget, workspace.frames]);

  useEffect(() => {
    if (activeTool === "select") {
      setClickEditTarget(null);
    }
  }, [activeTool]);

  useEffect(() => {
    if (!isElectron && activeTool === "aiEdit") {
      setActiveTool("select");
    }
  }, [activeTool]);

  const fitToScreen = useCallback(() => {
    const bounds = frameBounds(orderedFrames);
    const viewportElement = viewportRef.current;
    if (!viewportElement) return;
    if (!bounds) {
      setViewport({ tx: 0, ty: 0, scale: 1 });
      return;
    }
    setViewport(
      fitWorldRectToScreen(bounds, {
        width: viewportElement.clientWidth,
        height: viewportElement.clientHeight,
      }),
    );
  }, [orderedFrames, setViewport]);

  const addBrowserFrame = useCallback(
    (input: {
      url: string;
      name: string;
      source?: BrowserFrameNode["source"];
      branchOrigin?: string;
      branchPath?: string;
    }) => {
      const viewportElement = viewportRef.current;
      const center = viewportElement
        ? screenToWorld(
            { x: viewportElement.clientWidth / 2, y: viewportElement.clientHeight / 2 },
            viewport,
          )
        : { x: NEW_FRAME_WIDTH / 2, y: NEW_FRAME_HEIGHT / 2 };
      const frameId = addFrame(workspace.id, input.url, {
        name: input.name,
        source: input.source ?? "localhost",
        ...(input.branchOrigin ? { branchOrigin: input.branchOrigin } : {}),
        ...(input.branchPath ? { branchPath: input.branchPath } : {}),
        x: Math.round(center.x - NEW_FRAME_WIDTH / 2),
        y: Math.round(center.y - NEW_FRAME_HEIGHT / 2),
        w: NEW_FRAME_WIDTH,
        h: NEW_FRAME_HEIGHT,
      });
      if (frameId) {
        setSelectedFrameId(frameId);
        atelierEventBus.emit({ kind: "frame.added", frameId });
      }
    },
    [addFrame, viewport, workspace.id],
  );

  const addBranchFrame = useCallback(
    async (input: { path: string; name: string }) => {
      const url = await resolveBranchPageUrl({
        api: readEnvironmentApi(workspace.environmentId),
        workspace,
        project,
        path: input.path,
      });
      const parsed = new URL(url);
      addBrowserFrame({
        url,
        name: input.name,
        source: "branch",
        branchOrigin: parsed.origin,
        branchPath: parsed.pathname || "/",
      });
    },
    [addBrowserFrame, project, workspace],
  );

  const removeBrowserFrame = useCallback(
    (frameId: FrameId) => {
      removeFrame(workspace.id, frameId);
      atelierEventBus.emit({ kind: "frame.removed", frameId });
      setSelectedFrameId((current) => (current === frameId ? null : current));
    },
    [removeFrame, workspace.id],
  );

  const updateBrowserFrame = useCallback(
    (frameId: FrameId, patch: BrowserFramePatch) => {
      const frame = workspace.frames[frameId];
      if (!frame || !patch.url) {
        updateFrame(workspace.id, frameId, patch);
        return;
      }
      const parsed = new URL(patch.url);
      const isSameBranchOrigin = frame.source === "branch" && frame.branchOrigin === parsed.origin;
      const nextPatch: BrowserFramePatch = {
        ...patch,
        source: isSameBranchOrigin ? "branch" : "localhost",
      };
      if (isSameBranchOrigin) {
        nextPatch.branchPath = parsed.pathname || "/";
        nextPatch.branchOrigin = parsed.origin;
      } else {
        nextPatch.branchPath = undefined;
        nextPatch.branchOrigin = undefined;
      }
      updateFrame(workspace.id, frameId, nextPatch);
    },
    [updateFrame, workspace.frames, workspace.id],
  );

  const renameBrowserFrame = useCallback(
    (frameId: FrameId, name: string) => renameFrame(workspace.id, frameId, name),
    [renameFrame, workspace.id],
  );

  const bringBrowserFrameToFront = useCallback(
    (frameId: FrameId) => {
      bringFrameToFront(workspace.id, frameId);
    },
    [bringFrameToFront, workspace.id],
  );

  const handleElementClicked = useCallback(
    (frame: BrowserFrameNode, element: ClickEditTarget["element"]) => {
      const localPoint = element.point ?? {
        x: element.rect.x + Math.min(element.rect.w / 2, 32),
        y: element.rect.y + Math.min(element.rect.h / 2, 32),
      };
      const anchor = worldToScreen(
        {
          x: frame.x + localPoint.x,
          y: frame.y + FRAME_HEADER_HEIGHT + localPoint.y,
        },
        viewport,
      );
      setClickEditTarget({ frame, element, anchor });
    },
    [viewport],
  );

  const handleCanvasPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const target = event.target;
      if (!(target instanceof Node) || !event.currentTarget.contains(target)) {
        return;
      }
      if (isInteractiveCanvasControl(target)) {
        return;
      }
      if (event.target instanceof Element && event.target.closest("[data-atelier-frame='true']")) {
        return;
      }
      setSelectedFrameId(null);
      startPan(event);
    },
    [startPan],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) return;

      if ((event.metaKey || event.ctrlKey) && event.key === "0") {
        event.preventDefault();
        fitToScreen();
        return;
      }

      const viewportElement = viewportRef.current;
      const centerPoint = viewportElement
        ? { x: viewportElement.clientWidth / 2, y: viewportElement.clientHeight / 2 }
        : { x: 0, y: 0 };

      if ((event.metaKey || event.ctrlKey) && (event.key === "=" || event.key === "+")) {
        event.preventDefault();
        zoomBy(1.2, centerPoint);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === "-") {
        event.preventDefault();
        zoomBy(1 / 1.2, centerPoint);
        return;
      }

      if ((event.key === "Delete" || event.key === "Backspace") && selectedFrameId) {
        event.preventDefault();
        removeBrowserFrame(selectedFrameId);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [fitToScreen, removeBrowserFrame, selectedFrameId, zoomBy]);

  return (
    <div
      ref={viewportRef}
      className={cn(
        "relative min-h-0 min-w-0 flex-1 overflow-hidden bg-background",
        spacePressed ? "cursor-grab active:cursor-grabbing" : "cursor-default",
      )}
      onPointerDown={handleCanvasPointerDown}
      onWheel={handleWheel}
    >
      <div
        className="absolute inset-0 opacity-[0.28]"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
          backgroundPosition: `${viewport.tx}px ${viewport.ty}px`,
          backgroundSize: `${32 * viewport.scale}px ${32 * viewport.scale}px`,
        }}
      />
      <div
        className="absolute left-0 top-0 size-px origin-top-left will-change-transform"
        style={{
          transform: `translate(${viewport.tx}px, ${viewport.ty}px) scale(${viewport.scale})`,
        }}
      >
        {orderedFrames.map((frame) => (
          <BrowserFrame
            key={frame.id}
            activeTool={activeTool}
            frame={frame}
            scale={viewport.scale}
            selected={selectedFrameId === frame.id}
            spacePressed={spacePressed}
            onBringToFront={bringBrowserFrameToFront}
            onElementClicked={handleElementClicked}
            onFrameWindowLoad={onFrameWindowLoad}
            onPanStart={startPan}
            onRename={renameBrowserFrame}
            onRemove={removeBrowserFrame}
            onSelect={setSelectedFrameId}
            onUpdate={updateBrowserFrame}
            onWheel={handleWheel}
          />
        ))}
      </div>
      <AtelierToolbar
        frameCount={orderedFrames.length}
        scale={viewport.scale}
        spacePressed={spacePressed}
        title={workspace.title}
        onAddFrame={() => setAddDialogOpen(true)}
        onFitToScreen={fitToScreen}
        onZoomIn={() => {
          const viewportElement = viewportRef.current;
          zoomBy(
            1.2,
            viewportElement
              ? { x: viewportElement.clientWidth / 2, y: viewportElement.clientHeight / 2 }
              : { x: 0, y: 0 },
          );
        }}
        onZoomOut={() => {
          const viewportElement = viewportRef.current;
          zoomBy(
            1 / 1.2,
            viewportElement
              ? { x: viewportElement.clientWidth / 2, y: viewportElement.clientHeight / 2 }
              : { x: 0, y: 0 },
          );
        }}
      />
      <AtelierBottomToolbar
        activeTool={activeTool}
        aiEditAvailable={isElectron}
        onToolChange={setActiveTool}
      />
      <AtelierAISidebar
        pendingRefreshRef={pendingRefreshRef}
        selectedFrameId={selectedFrameId}
        workspace={workspace}
      />
      {clickEditTarget ? (
        <ClickEditPopover
          pendingRefreshRef={pendingRefreshRef}
          selectedFrameId={selectedFrameId}
          target={clickEditTarget}
          workspace={workspace}
          onClose={() => setClickEditTarget(null)}
          onSent={() => {
            setClickEditTarget(null);
            setActiveTool("select");
          }}
        />
      ) : null}
      <AddFrameDialog
        branchLabel={branchLabel}
        canAddBranchFrame={canAddBranchFrame}
        isFrameNameAvailable={isFrameNameAvailable}
        makeFrameNameUnique={makeFrameNameUnique}
        open={addDialogOpen}
        onAddBranchFrame={addBranchFrame}
        onAddCustomFrame={(input) => addBrowserFrame({ ...input, source: "localhost" })}
        onOpenChange={setAddDialogOpen}
      />
    </div>
  );
}
