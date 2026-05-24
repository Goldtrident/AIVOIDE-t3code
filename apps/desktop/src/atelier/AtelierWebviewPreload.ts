import { ipcRenderer } from "electron";

import {
  buildAtelierElementSelector,
  truncateAtelierOuterHtml,
} from "./AtelierElementSelection.ts";

type AtelierTool = "select" | "aiEdit";

interface ElementClickPayload {
  type: "atelier:element-click";
  selector: string;
  rect: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  point: {
    x: number;
    y: number;
  };
  tagName: string;
  text?: string;
  outerHTML?: string;
}

let currentMode: AtelierTool = "select";
let overlay: HTMLDivElement | null = null;
let previousCursor: string | null = null;
let listenersAttached = false;

function ensureOverlay(): HTMLDivElement {
  if (overlay?.isConnected) return overlay;
  const nextOverlay = document.createElement("div");
  nextOverlay.setAttribute("data-atelier-hover-overlay", "true");
  Object.assign(nextOverlay.style, {
    position: "fixed",
    left: "0px",
    top: "0px",
    width: "0px",
    height: "0px",
    border: "2px solid rgba(59, 130, 246, 0.92)",
    background: "rgba(59, 130, 246, 0.12)",
    boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.9)",
    borderRadius: "4px",
    pointerEvents: "none",
    zIndex: "2147483647",
    transition: "transform 80ms ease, width 80ms ease, height 80ms ease",
  } satisfies Partial<CSSStyleDeclaration>);
  document.documentElement.appendChild(nextOverlay);
  overlay = nextOverlay;
  return nextOverlay;
}

function hideOverlay(): void {
  if (!overlay) return;
  overlay.style.width = "0px";
  overlay.style.height = "0px";
}

function cleanupOverlay(): void {
  overlay?.remove();
  overlay = null;
}

function elementFromPoint(event: MouseEvent): Element | null {
  const element = document.elementFromPoint(event.clientX, event.clientY);
  if (!element || element === document.documentElement || element === document.body) {
    return null;
  }
  return element.closest("[data-atelier-hover-overlay]") ? null : element;
}

function updateOverlayFor(element: Element | null): void {
  if (!element) {
    hideOverlay();
    return;
  }
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    hideOverlay();
    return;
  }
  const nextOverlay = ensureOverlay();
  nextOverlay.style.transform = `translate(${Math.round(rect.left)}px, ${Math.round(rect.top)}px)`;
  nextOverlay.style.width = `${Math.round(rect.width)}px`;
  nextOverlay.style.height = `${Math.round(rect.height)}px`;
}

function normalizedText(element: Element): string | undefined {
  const text = element.textContent?.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 240) : undefined;
}

function payloadForElement(element: Element, event: MouseEvent): ElementClickPayload {
  const rect = element.getBoundingClientRect();
  const text = normalizedText(element);
  const outerHTML = truncateAtelierOuterHtml(
    element instanceof HTMLElement || element instanceof SVGElement ? element.outerHTML : "",
  );
  return {
    type: "atelier:element-click",
    selector: buildAtelierElementSelector(element),
    rect: {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      w: Math.round(rect.width),
      h: Math.round(rect.height),
    },
    point: {
      x: Math.round(event.clientX),
      y: Math.round(event.clientY),
    },
    tagName: element.tagName.toLocaleLowerCase(),
    ...(text ? { text } : {}),
    ...(outerHTML ? { outerHTML } : {}),
  };
}

function handleMouseMove(event: MouseEvent): void {
  if (currentMode !== "aiEdit") return;
  updateOverlayFor(elementFromPoint(event));
}

function handleClick(event: MouseEvent): void {
  if (currentMode !== "aiEdit") return;
  const element = elementFromPoint(event);
  if (!element) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  ipcRenderer.sendToHost("atelier:element-click", payloadForElement(element, event));
}

function attachListeners(): void {
  if (listenersAttached) return;
  listenersAttached = true;
  document.addEventListener("mousemove", handleMouseMove, { capture: true, passive: true });
  document.addEventListener("click", handleClick, { capture: true });
}

function detachListeners(): void {
  if (!listenersAttached) return;
  listenersAttached = false;
  document.removeEventListener("mousemove", handleMouseMove, { capture: true });
  document.removeEventListener("click", handleClick, { capture: true });
}

function setMode(nextMode: unknown): void {
  currentMode = nextMode === "aiEdit" ? "aiEdit" : "select";
  if (currentMode === "aiEdit") {
    attachListeners();
    if (previousCursor === null) {
      previousCursor = document.documentElement.style.cursor;
    }
    document.documentElement.style.cursor = "crosshair";
    return;
  }
  detachListeners();
  cleanupOverlay();
  if (previousCursor !== null) {
    document.documentElement.style.cursor = previousCursor;
    previousCursor = null;
  }
}

ipcRenderer.on("atelier:set-mode", (_event, nextMode) => {
  setMode(nextMode);
});

window.addEventListener("beforeunload", () => {
  setMode("select");
});
