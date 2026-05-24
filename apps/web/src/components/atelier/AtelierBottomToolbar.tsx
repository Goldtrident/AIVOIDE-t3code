import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { ATELIER_TOOLS, type AtelierTool } from "./lib/atelierTool";

interface AtelierBottomToolbarProps {
  activeTool: AtelierTool;
  aiEditAvailable: boolean;
  onToolChange: (tool: AtelierTool) => void;
}

export function AtelierBottomToolbar({
  activeTool,
  aiEditAvailable,
  onToolChange,
}: AtelierBottomToolbarProps) {
  return (
    <div
      className="pointer-events-none absolute bottom-4 left-1/2 z-[1000] -translate-x-1/2"
      data-atelier-control="true"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-border/60 bg-background/80 px-1.5 py-1 shadow-xl/10 backdrop-blur-xl">
        {ATELIER_TOOLS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.value;
          const unavailable = tool.value === "aiEdit" && !aiEditAvailable;
          const tooltip = unavailable ? "Available in the desktop app" : tool.label;

          return (
            <Tooltip key={tool.value}>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={tool.label}
                    aria-disabled={unavailable}
                    className={cn(
                      active && "shadow-sm",
                      unavailable && "cursor-not-allowed opacity-64 hover:bg-transparent",
                    )}
                    size="icon"
                    variant={active ? "default" : "ghost"}
                    onClick={(event) => {
                      if (unavailable) {
                        event.preventDefault();
                        return;
                      }
                      onToolChange(tool.value);
                    }}
                  />
                }
              >
                <Icon className="size-4" />
              </TooltipTrigger>
              <TooltipPopup side="top">{tooltip}</TooltipPopup>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
