import { scopeThreadRef } from "@t3tools/client-runtime";
import { DEFAULT_INTERACTION_MODE, DEFAULT_RUNTIME_MODE } from "../../types";
import { SendIcon, WandSparklesIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { AtelierWorkspace, BrowserFrameNode } from "../../stores/atelierStore";
import { selectProjectByRef, selectThreadByRef, useStore } from "../../store";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverCreateHandle, PopoverPopup } from "../ui/popover";
import type { FrameId } from "./lib/atelierIds";
import type { AtelierElementClickPayload } from "./lib/iframeProtocol";
import {
  dispatchAtelierElementEdit,
  fallbackAtelierModelSelection,
  type AtelierPendingRefreshRef,
} from "./lib/atelierThread";
import { useAtelierStore } from "../../stores/atelierStore";

export interface ClickEditTarget {
  anchor: {
    x: number;
    y: number;
  };
  element: AtelierElementClickPayload;
  frame: BrowserFrameNode;
}

interface ClickEditPopoverProps {
  pendingRefreshRef: AtelierPendingRefreshRef;
  selectedFrameId: FrameId | null;
  target: ClickEditTarget;
  workspace: AtelierWorkspace;
  onClose: () => void;
  onSent: () => void;
}

function truncatedText(value: string | undefined): string {
  if (!value) return "";
  return value.length > 80 ? `${value.slice(0, 80)}...` : value;
}

export function ClickEditPopover({
  onClose,
  onSent,
  pendingRefreshRef,
  selectedFrameId,
  target,
  workspace,
}: ClickEditPopoverProps) {
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const setAiThreadId = useAtelierStore((state) => state.setAiThreadId);
  const project = useStore((state) => selectProjectByRef(state, workspace.projectRef));
  const threadRef = useMemo(
    () =>
      workspace.aiThreadId ? scopeThreadRef(workspace.environmentId, workspace.aiThreadId) : null,
    [workspace.aiThreadId, workspace.environmentId],
  );
  const thread = useStore((state) => selectThreadByRef(state, threadRef ?? undefined));
  const popoverHandle = useMemo(() => PopoverCreateHandle(), []);
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () => ({
        x: target.anchor.x,
        y: target.anchor.y,
        left: target.anchor.x,
        top: target.anchor.y,
        right: target.anchor.x + 1,
        bottom: target.anchor.y + 1,
        width: 1,
        height: 1,
      }),
    }),
    [target.anchor.x, target.anchor.y],
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, [target]);

  const submit = async () => {
    if (sending) return;
    if (!project) {
      setError("No project is available for this Atelier.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await dispatchAtelierElementEdit({
        workspace,
        project,
        thread,
        clickedElement: {
          frame: target.frame,
          tagName: target.element.tagName,
          selector: target.element.selector,
          rect: target.element.rect,
          ...(target.element.text ? { text: target.element.text } : {}),
          outerHtmlExcerpt: target.element.outerHTML ?? "",
        },
        userPrompt: prompt,
        selectedFrameId,
        modelSelection: thread?.modelSelection ?? fallbackAtelierModelSelection(project),
        runtimeMode: thread?.runtimeMode ?? DEFAULT_RUNTIME_MODE,
        interactionMode: thread?.interactionMode ?? DEFAULT_INTERACTION_MODE,
        pendingRefreshRef,
        setAiThreadId,
      });
      onSent();
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Failed to send edit.");
    } finally {
      setSending(false);
    }
  };

  const previewText = truncatedText(target.element.text);

  return (
    <Popover
      handle={popoverHandle}
      modal={false}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <PopoverPopup
        align="start"
        anchor={anchor}
        className="w-[min(360px,calc(100vw-2rem))] overflow-hidden border-border/70 bg-background/88 p-0 shadow-xl/15 backdrop-blur-xl"
        side="bottom"
        sideOffset={10}
      >
        <form
          className="space-y-3"
          data-atelier-control="true"
          onPointerDown={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex h-6 items-center rounded-md border border-border/70 bg-muted/50 px-1.5 font-mono text-[10px] font-semibold uppercase text-foreground">
              {target.element.tagName}
            </span>
            <span className="min-w-0 flex-1 truncate">
              {previewText ? `"${previewText}"` : target.element.selector}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Input
              ref={inputRef}
              nativeInput
              placeholder="Describe the edit..."
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  onClose();
                }
              }}
            />
            <Button
              aria-label="Send AI edit"
              disabled={sending || prompt.trim().length === 0}
              size="icon"
              type="submit"
            >
              {sending ? (
                <WandSparklesIcon className="size-4 animate-pulse" />
              ) : (
                <SendIcon className="size-4" />
              )}
            </Button>
          </div>
          {error ? (
            <p className={cn("text-xs leading-snug text-destructive-foreground")}>{error}</p>
          ) : null}
        </form>
      </PopoverPopup>
    </Popover>
  );
}
