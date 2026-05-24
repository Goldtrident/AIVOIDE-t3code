import {
  Maximize2Icon,
  MinusIcon,
  MousePointer2Icon,
  SquarePlusIcon,
  ZoomInIcon,
} from "lucide-react";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

interface AtelierToolbarProps {
  frameCount: number;
  scale: number;
  spacePressed: boolean;
  title: string;
  onAddFrame: () => void;
  onFitToScreen: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

export function AtelierToolbar({
  frameCount,
  onAddFrame,
  onFitToScreen,
  onZoomIn,
  onZoomOut,
  scale,
  spacePressed,
  title,
}: AtelierToolbarProps) {
  return (
    <div
      className="pointer-events-none absolute left-4 top-4 z-40 flex items-center gap-2"
      onPointerDown={(event) => {
        event.stopPropagation();
      }}
    >
      <div className="pointer-events-auto flex h-10 items-center gap-1 rounded-lg border border-border bg-popover/95 px-1 shadow-lg/5 backdrop-blur">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Add browser frame"
                size="icon-sm"
                variant="ghost"
                onClick={onAddFrame}
              />
            }
          >
            <SquarePlusIcon className="size-4" />
          </TooltipTrigger>
          <TooltipPopup>Add browser frame</TooltipPopup>
        </Tooltip>
        <div className="h-5 w-px bg-border" />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button aria-label="Zoom out" size="icon-sm" variant="ghost" onClick={onZoomOut} />
            }
          >
            <MinusIcon className="size-4" />
          </TooltipTrigger>
          <TooltipPopup>Zoom out</TooltipPopup>
        </Tooltip>
        <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">
          {Math.round(scale * 100)}%
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button aria-label="Zoom in" size="icon-sm" variant="ghost" onClick={onZoomIn} />
            }
          >
            <ZoomInIcon className="size-4" />
          </TooltipTrigger>
          <TooltipPopup>Zoom in</TooltipPopup>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label="Fit to screen"
                size="icon-sm"
                variant="ghost"
                onClick={onFitToScreen}
              />
            }
          >
            <Maximize2Icon className="size-4" />
          </TooltipTrigger>
          <TooltipPopup>Fit to screen</TooltipPopup>
        </Tooltip>
      </div>
      <div className="pointer-events-auto hidden h-10 items-center gap-2 rounded-lg border border-border bg-popover/95 px-3 shadow-lg/5 backdrop-blur sm:flex">
        <MousePointer2Icon className="size-4 text-muted-foreground" />
        <span className="max-w-44 truncate text-xs font-medium text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{frameCount}</span>
        {spacePressed ? (
          <>
            <span className="h-4 w-px bg-border" />
            <span className="text-xs text-muted-foreground">Pan</span>
          </>
        ) : null}
      </div>
      {frameCount > 10 ? (
        <div className="pointer-events-auto hidden rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-foreground shadow-lg/5 md:block">
          {frameCount} frames
        </div>
      ) : null}
    </div>
  );
}
