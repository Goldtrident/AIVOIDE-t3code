import { CheckIcon, GripHorizontalIcon, RotateCwIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { PointerEventHandler } from "react";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { BrowserFrameSource } from "../../stores/atelierStore";
import { cn } from "../../lib/utils";
import { displayFrameUrl, normalizeLoopbackFrameUrl } from "./lib/frameUrl";

interface FrameHeaderProps {
  name: string;
  selected: boolean;
  source: BrowserFrameSource;
  title?: string | undefined;
  url: string;
  onClose: () => void;
  onRename: (name: string) => boolean;
  onReload: () => void;
  onStartDrag: PointerEventHandler<HTMLDivElement>;
  onUrlChange: (url: string) => void;
}

export function FrameHeader({
  name,
  onClose,
  onRename,
  onReload,
  onStartDrag,
  onUrlChange,
  selected,
  source,
  title,
  url,
}: FrameHeaderProps) {
  const [editingUrl, setEditingUrl] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(name);
  const [urlInput, setUrlInput] = useState(url);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!editingUrl) {
      setUrlInput(url);
      setInvalid(false);
    }
  }, [editingUrl, url]);

  useEffect(() => {
    if (!editingName) {
      setNameInput(name);
      setInvalid(false);
    }
  }, [editingName, name]);

  const submitUrl = () => {
    const normalizedUrl = normalizeLoopbackFrameUrl(urlInput);
    if (!normalizedUrl) {
      setInvalid(true);
      return;
    }
    onUrlChange(normalizedUrl);
    setEditingUrl(false);
  };

  const submitName = () => {
    if (!onRename(nameInput)) {
      setInvalid(true);
      return;
    }
    setEditingName(false);
  };

  return (
    <div
      className="flex h-10 shrink-0 cursor-grab items-center gap-2 border-b border-border/70 bg-card px-2 active:cursor-grabbing"
      title="Drag to move frame"
      onPointerDown={onStartDrag}
    >
      <GripHorizontalIcon className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {editingName ? (
          <div
            className="flex items-center gap-1"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <Input
              aria-label="Frame name"
              className="h-6 min-w-0 text-xs"
              value={nameInput}
              onChange={(event) => {
                setNameInput(event.target.value);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitName();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setEditingName(false);
                }
              }}
            />
            <Button
              aria-label="Apply frame name"
              size="icon-xs"
              variant="ghost"
              onClick={submitName}
            >
              <CheckIcon className="size-3.5" />
            </Button>
          </div>
        ) : editingUrl ? (
          <div
            className="flex items-center gap-1"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <Input
              aria-label="Frame URL"
              className="h-6 min-w-0 text-xs"
              value={urlInput}
              onChange={(event) => {
                setUrlInput(event.target.value);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  submitUrl();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  setEditingUrl(false);
                }
              }}
            />
            <Button aria-label="Apply URL" size="icon-xs" variant="ghost" onClick={submitUrl}>
              <CheckIcon className="size-3.5" />
            </Button>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="min-w-0 truncate rounded px-1 text-xs font-semibold text-foreground/90"
              onDoubleClick={(event) => {
                event.stopPropagation();
                setEditingName(true);
              }}
              title="Double-click to rename frame"
            >
              {name}
            </span>
            <span
              className={cn(
                "shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide",
                source === "branch"
                  ? "border-success/30 bg-success/10 text-success-foreground"
                  : "border-border bg-muted/60 text-muted-foreground",
              )}
            >
              {source === "branch" ? "Branch" : "Localhost"}
            </span>
            <span
              className="min-w-0 truncate text-[10px] text-muted-foreground"
              onDoubleClick={(event) => {
                event.stopPropagation();
                setEditingUrl(true);
              }}
              title="Double-click to edit URL"
            >
              {title || displayFrameUrl(url)}
            </span>
          </div>
        )}
        {invalid ? (
          <p className="px-1 text-[10px] text-destructive-foreground">Invalid or duplicate</p>
        ) : null}
      </div>
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full bg-muted-foreground/40 data-[selected=true]:bg-success"
        data-selected={selected}
      />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label="Reload frame"
              size="icon-xs"
              variant="ghost"
              onClick={onReload}
              onPointerDown={(event) => event.stopPropagation()}
            />
          }
        >
          <RotateCwIcon className="size-3.5" />
        </TooltipTrigger>
        <TooltipPopup>Reload frame</TooltipPopup>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label="Close frame"
              size="icon-xs"
              variant="ghost"
              onClick={onClose}
              onPointerDown={(event) => event.stopPropagation()}
            />
          }
        >
          <XIcon className="size-3.5" />
        </TooltipTrigger>
        <TooltipPopup>Close frame</TooltipPopup>
      </Tooltip>
    </div>
  );
}
