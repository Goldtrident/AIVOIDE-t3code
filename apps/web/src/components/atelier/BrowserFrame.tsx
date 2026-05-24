import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEventHandler,
  type WheelEvent as ReactWheelEvent,
} from "react";

import type { BrowserFrameNode, BrowserFramePatch } from "../../stores/atelierStore";
import { isElectron } from "../../env";
import { cn } from "../../lib/utils";
import { usePointerDrag } from "./hooks/usePointerDrag";
import type { FrameId } from "./lib/atelierIds";
import { atelierEventBus } from "./lib/atelierEventBus";
import { useAtelierEventBus } from "./hooks/useAtelierEventBus";
import {
  type AtelierElementClickPayload,
  originFromUrl,
  parseAtelierWebviewMessage,
} from "./lib/iframeProtocol";
import { FrameHeader } from "./FrameHeader";
import { ResizeHandles } from "./ResizeHandles";
import type { AtelierTool } from "./lib/atelierTool";

const IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads";

interface BrowserFrameProps {
  activeTool: AtelierTool;
  frame: BrowserFrameNode;
  selected: boolean;
  scale: number;
  spacePressed: boolean;
  onBringToFront: (frameId: FrameId) => void;
  onFrameWindowLoad: (frameId: FrameId, frameWindow: Window, origin: string) => void;
  onElementClicked: (frame: BrowserFrameNode, element: AtelierElementClickPayload) => void;
  onPanStart: PointerEventHandler<HTMLElement>;
  onRename: (frameId: FrameId, name: string) => boolean;
  onRemove: (frameId: FrameId) => void;
  onSelect: (frameId: FrameId) => void;
  onUpdate: (frameId: FrameId, patch: BrowserFramePatch) => void;
  onWheel: (event: ReactWheelEvent<HTMLElement>) => void;
}

export function BrowserFrame({
  activeTool,
  frame,
  onBringToFront,
  onElementClicked,
  onFrameWindowLoad,
  onPanStart,
  onRename,
  onRemove,
  onSelect,
  onUpdate,
  onWheel,
  scale,
  selected,
  spacePressed,
}: BrowserFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const startFrameRef = useRef(frame);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [draggingFrame, setDraggingFrame] = useState(false);

  useAtelierEventBus(
    useCallback(
      (event) => {
        if (event.kind === "frame.reloadRequested" && event.frameId === frame.id) {
          if (isElectron && webviewRef.current) {
            webviewRef.current.reload();
          } else {
            setReloadNonce((value) => value + 1);
          }
        }
      },
      [frame.id],
    ),
  );

  const sendWebviewMode = useCallback(() => {
    webviewRef.current?.send("atelier:set-mode", activeTool);
  }, [activeTool]);

  useEffect(() => {
    if (!isElectron) return;
    sendWebviewMode();
  }, [sendWebviewMode]);

  useEffect(() => {
    if (!isElectron) return;
    const webview = webviewRef.current;
    if (!webview) return;

    const handleDomReady = () => {
      sendWebviewMode();
    };
    const handleIpcMessage = (event: Event) => {
      const ipcEvent = event as ElectronWebviewIpcMessageEvent;
      const message = parseAtelierWebviewMessage(ipcEvent.channel, ipcEvent.args);
      if (!message || activeTool !== "aiEdit") return;
      onSelect(frame.id);
      onBringToFront(frame.id);
      atelierEventBus.emit({
        kind: "frame.elementClicked",
        frameId: frame.id,
        selector: message.selector,
        rect: message.rect,
        ...(message.point ? { point: message.point } : {}),
        tagName: message.tagName,
        ...(message.text ? { text: message.text } : {}),
        ...(message.outerHTML ? { outerHTML: message.outerHTML } : {}),
      });
      onElementClicked(frame, message);
    };

    webview.addEventListener("dom-ready", handleDomReady);
    webview.addEventListener("ipc-message", handleIpcMessage);
    return () => {
      webview.removeEventListener("dom-ready", handleDomReady);
      webview.removeEventListener("ipc-message", handleIpcMessage);
    };
  }, [activeTool, frame, onBringToFront, onElementClicked, onSelect, sendWebviewMode]);

  const startFrameDrag = usePointerDrag<HTMLDivElement>({
    onStart: () => {
      setDraggingFrame(true);
      startFrameRef.current = frame;
      onSelect(frame.id);
      onBringToFront(frame.id);
    },
    onMove: ({ deltaX, deltaY }) => {
      const startFrame = startFrameRef.current;
      onUpdate(frame.id, {
        x: startFrame.x + deltaX / scale,
        y: startFrame.y + deltaY / scale,
      });
    },
    onEnd: () => {
      setDraggingFrame(false);
    },
  });

  const handleFramePointerDown = useCallback<PointerEventHandler<HTMLElement>>(
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      onSelect(frame.id);
      onBringToFront(frame.id);
    },
    [frame.id, onBringToFront, onSelect],
  );

  const handleIframeLoad = useCallback(() => {
    const frameWindow = iframeRef.current?.contentWindow;
    const origin = originFromUrl(frame.url);
    if (frameWindow && origin) {
      onFrameWindowLoad(frame.id, frameWindow, origin);
    }
    atelierEventBus.emit({ kind: "frame.navigated", frameId: frame.id, url: frame.url });
  }, [frame.id, frame.url, onFrameWindowLoad]);

  const overlayActive = spacePressed || (!selected && activeTool !== "aiEdit");
  const shieldFrameContent = overlayActive || draggingFrame;

  return (
    <section
      className={cn(
        "absolute flex overflow-hidden rounded-md border bg-background shadow-lg/10 outline outline-2 outline-transparent transition-[outline-color,box-shadow]",
        selected
          ? "border-primary/60 shadow-primary/10 outline-primary/40"
          : "border-border hover:border-border/80",
      )}
      data-atelier-frame="true"
      onPointerDown={handleFramePointerDown}
      style={{
        height: frame.h,
        left: frame.x,
        top: frame.y,
        width: frame.w,
        zIndex: frame.zIndex,
      }}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <FrameHeader
          name={frame.name}
          selected={selected}
          source={frame.source}
          title={frame.title}
          url={frame.url}
          onClose={() => onRemove(frame.id)}
          onRename={(name) => onRename(frame.id, name)}
          onReload={() => setReloadNonce((value) => value + 1)}
          onStartDrag={startFrameDrag}
          onUrlChange={(url) => onUpdate(frame.id, { url })}
        />
        <div className="relative min-h-0 flex-1 bg-muted/20">
          {isElectron ? (
            <webview
              ref={webviewRef}
              allowpopups
              className={cn(
                "size-full border-0 bg-background",
                draggingFrame && "pointer-events-none",
                activeTool === "aiEdit" && "cursor-crosshair",
              )}
              src={frame.url}
              title={frame.title || frame.url}
              webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
            />
          ) : (
            <iframe
              key={`${frame.id}:${reloadNonce}:${frame.url}`}
              ref={iframeRef}
              className={cn(
                "size-full border-0 bg-background",
                draggingFrame && "pointer-events-none",
              )}
              sandbox={IFRAME_SANDBOX}
              src={frame.url}
              title={frame.title || frame.url}
              onLoad={handleIframeLoad}
            />
          )}
          {shieldFrameContent ? (
            <div
              className={cn(
                "absolute inset-0 z-10",
                spacePressed
                  ? "cursor-grab active:cursor-grabbing"
                  : draggingFrame
                    ? "cursor-grabbing"
                    : "cursor-default",
              )}
              onPointerDown={spacePressed ? onPanStart : handleFramePointerDown}
              onWheel={onWheel}
            />
          ) : null}
        </div>
      </div>
      {selected ? (
        <ResizeHandles
          frame={frame}
          scale={scale}
          onBringToFront={onBringToFront}
          onResize={onUpdate}
        />
      ) : null}
    </section>
  );
}
