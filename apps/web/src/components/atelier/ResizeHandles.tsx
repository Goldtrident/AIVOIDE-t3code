import { useRef } from "react";

import type { BrowserFrameNode } from "../../stores/atelierStore";
import type { FrameId } from "./lib/atelierIds";
import { cn } from "../../lib/utils";
import { usePointerDrag } from "./hooks/usePointerDrag";

type ResizeDirection = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw";

const MIN_FRAME_WIDTH = 240;
const MIN_FRAME_HEIGHT = 160;

const HANDLE_DEFS: Array<{
  direction: ResizeDirection;
  className: string;
}> = [
  { direction: "n", className: "left-3 right-3 top-0 h-2 -translate-y-1/2 cursor-ns-resize" },
  { direction: "e", className: "right-0 top-3 bottom-3 w-2 translate-x-1/2 cursor-ew-resize" },
  { direction: "s", className: "left-3 right-3 bottom-0 h-2 translate-y-1/2 cursor-ns-resize" },
  { direction: "w", className: "left-0 top-3 bottom-3 w-2 -translate-x-1/2 cursor-ew-resize" },
  {
    direction: "nw",
    className: "left-0 top-0 size-4 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize",
  },
  {
    direction: "ne",
    className: "right-0 top-0 size-4 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize",
  },
  {
    direction: "se",
    className: "right-0 bottom-0 size-4 translate-x-1/2 translate-y-1/2 cursor-nwse-resize",
  },
  {
    direction: "sw",
    className: "left-0 bottom-0 size-4 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize",
  },
];

interface ResizeHandlesProps {
  frame: BrowserFrameNode;
  scale: number;
  onBringToFront: (frameId: FrameId) => void;
  onResize: (
    frameId: FrameId,
    patch: Partial<Pick<BrowserFrameNode, "x" | "y" | "w" | "h">>,
  ) => void;
}

interface ResizeHandleProps extends ResizeHandlesProps {
  direction: ResizeDirection;
  className: string;
}

function ResizeHandle({
  className,
  direction,
  frame,
  onBringToFront,
  onResize,
  scale,
}: ResizeHandleProps) {
  const startFrameRef = useRef(frame);

  const handlePointerDown = usePointerDrag<HTMLDivElement>({
    onStart: () => {
      startFrameRef.current = frame;
      onBringToFront(frame.id);
    },
    onMove: ({ deltaX, deltaY }) => {
      const startFrame = startFrameRef.current;
      const dx = deltaX / scale;
      const dy = deltaY / scale;
      let nextX = startFrame.x;
      let nextY = startFrame.y;
      let nextW = startFrame.w;
      let nextH = startFrame.h;

      if (direction.includes("e")) {
        nextW = Math.max(MIN_FRAME_WIDTH, startFrame.w + dx);
      }
      if (direction.includes("s")) {
        nextH = Math.max(MIN_FRAME_HEIGHT, startFrame.h + dy);
      }
      if (direction.includes("w")) {
        nextW = Math.max(MIN_FRAME_WIDTH, startFrame.w - dx);
        nextX = startFrame.x + (startFrame.w - nextW);
      }
      if (direction.includes("n")) {
        nextH = Math.max(MIN_FRAME_HEIGHT, startFrame.h - dy);
        nextY = startFrame.y + (startFrame.h - nextH);
      }

      onResize(frame.id, { x: nextX, y: nextY, w: nextW, h: nextH });
    },
  });

  return (
    <div
      aria-label={`Resize ${direction}`}
      className={cn("absolute z-20 rounded-full", className)}
      onPointerDown={handlePointerDown}
      role="separator"
    />
  );
}

export function ResizeHandles(props: ResizeHandlesProps) {
  return (
    <>
      {HANDLE_DEFS.map((handle) => (
        <ResizeHandle key={handle.direction} {...props} {...handle} />
      ))}
    </>
  );
}
