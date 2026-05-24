import type { FrameId } from "./atelierIds";
import type { AtelierElementPoint, AtelierElementRect } from "./atelierEventBus";

export interface RegisteredFrameWindow {
  frameId: FrameId;
  origin: string;
}

export type FrameWindowRegistry = WeakMap<Window, RegisteredFrameWindow>;

export type AtelierIframeMessage =
  | { type: "atelier:ready"; frameId: FrameId; origin: string }
  | { type: "atelier:nav"; frameId: FrameId; url: string }
  | {
      type: "atelier:element-click";
      frameId: FrameId;
      selector: string;
      rect: AtelierElementRect;
      point?: AtelierElementPoint;
      tagName: string;
      text?: string;
      outerHTML?: string;
    }
  | { type: "atelier:element-hover"; frameId: FrameId; selector: string };

export type AtelierFrameCommand = { type: "atelier:set-mode"; mode: "select" | "aiEdit" };

export interface AtelierElementClickPayload {
  type: "atelier:element-click";
  selector: string;
  rect: AtelierElementRect;
  point?: AtelierElementPoint;
  tagName: string;
  text?: string;
  outerHTML?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parsePoint(value: unknown): AtelierElementPoint | null {
  if (!isRecord(value) || typeof value.x !== "number" || typeof value.y !== "number") {
    return null;
  }
  return { x: value.x, y: value.y };
}

export function parseAtelierFrameMessage(data: unknown): AtelierIframeMessage | null {
  if (!isRecord(data) || typeof data.type !== "string") return null;
  if (typeof data.frameId !== "string") return null;

  switch (data.type) {
    case "atelier:ready":
      return typeof data.origin === "string"
        ? {
            type: "atelier:ready",
            frameId: data.frameId as FrameId,
            origin: data.origin,
          }
        : null;
    case "atelier:nav":
      return typeof data.url === "string"
        ? {
            type: "atelier:nav",
            frameId: data.frameId as FrameId,
            url: data.url,
          }
        : null;
    case "atelier:element-click": {
      if (
        typeof data.selector !== "string" ||
        typeof data.tagName !== "string" ||
        !isRecord(data.rect) ||
        typeof data.rect.x !== "number" ||
        typeof data.rect.y !== "number" ||
        typeof data.rect.w !== "number" ||
        typeof data.rect.h !== "number"
      ) {
        return null;
      }
      const point = parsePoint(data.point);
      return {
        type: "atelier:element-click",
        frameId: data.frameId as FrameId,
        selector: data.selector,
        rect: {
          x: data.rect.x,
          y: data.rect.y,
          w: data.rect.w,
          h: data.rect.h,
        },
        ...(point ? { point } : {}),
        tagName: data.tagName,
        ...(typeof data.text === "string" ? { text: data.text } : {}),
        ...(typeof data.outerHTML === "string" ? { outerHTML: data.outerHTML } : {}),
      };
    }
    case "atelier:element-hover":
      return typeof data.selector === "string"
        ? {
            type: "atelier:element-hover",
            frameId: data.frameId as FrameId,
            selector: data.selector,
          }
        : null;
    default:
      return null;
  }
}

export function parseAtelierWebviewMessage(
  channel: string,
  args: readonly unknown[],
): AtelierElementClickPayload | null {
  if (channel !== "atelier:element-click") return null;
  const payload = args[0];
  if (!isRecord(payload) || payload.type !== "atelier:element-click") return null;
  if (
    typeof payload.selector !== "string" ||
    typeof payload.tagName !== "string" ||
    !isRecord(payload.rect) ||
    typeof payload.rect.x !== "number" ||
    typeof payload.rect.y !== "number" ||
    typeof payload.rect.w !== "number" ||
    typeof payload.rect.h !== "number"
  ) {
    return null;
  }
  const point = parsePoint(payload.point);
  return {
    type: "atelier:element-click",
    selector: payload.selector,
    rect: {
      x: payload.rect.x,
      y: payload.rect.y,
      w: payload.rect.w,
      h: payload.rect.h,
    },
    ...(point ? { point } : {}),
    tagName: payload.tagName,
    ...(typeof payload.text === "string" ? { text: payload.text } : {}),
    ...(typeof payload.outerHTML === "string" ? { outerHTML: payload.outerHTML } : {}),
  };
}

export function validateAtelierIframeMessage(
  event: MessageEvent,
  registry: FrameWindowRegistry,
): AtelierIframeMessage | null {
  if (!event.source) return null;
  const registered = registry.get(event.source as Window);
  if (!registered || event.origin !== registered.origin) return null;
  const message = parseAtelierFrameMessage(event.data);
  if (!message || message.frameId !== registered.frameId) return null;
  return message;
}

export function originFromUrl(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
