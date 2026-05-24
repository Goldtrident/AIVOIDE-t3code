import type { AtelierViewport } from "../../../stores/atelierStore";

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasRect extends CanvasPoint {
  w: number;
  h: number;
}

export function screenToWorld(point: CanvasPoint, viewport: AtelierViewport): CanvasPoint {
  return {
    x: (point.x - viewport.tx) / viewport.scale,
    y: (point.y - viewport.ty) / viewport.scale,
  };
}

export function worldToScreen(point: CanvasPoint, viewport: AtelierViewport): CanvasPoint {
  return {
    x: point.x * viewport.scale + viewport.tx,
    y: point.y * viewport.scale + viewport.ty,
  };
}

export function clampScale(scale: number): number {
  return Math.min(3, Math.max(0.15, scale));
}

export function zoomViewportAtScreenPoint(
  viewport: AtelierViewport,
  screenPoint: CanvasPoint,
  nextScaleInput: number,
): AtelierViewport {
  const nextScale = clampScale(nextScaleInput);
  const worldPoint = screenToWorld(screenPoint, viewport);
  return {
    scale: nextScale,
    tx: screenPoint.x - worldPoint.x * nextScale,
    ty: screenPoint.y - worldPoint.y * nextScale,
  };
}

export function frameBounds(frames: CanvasRect[]): CanvasRect | null {
  if (frames.length === 0) return null;
  const left = Math.min(...frames.map((frame) => frame.x));
  const top = Math.min(...frames.map((frame) => frame.y));
  const right = Math.max(...frames.map((frame) => frame.x + frame.w));
  const bottom = Math.max(...frames.map((frame) => frame.y + frame.h));
  return {
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
  };
}

export function fitWorldRectToScreen(
  rect: CanvasRect,
  screenSize: { width: number; height: number },
  padding = 96,
): AtelierViewport {
  const availableWidth = Math.max(1, screenSize.width - padding * 2);
  const availableHeight = Math.max(1, screenSize.height - padding * 2);
  const scale = clampScale(Math.min(availableWidth / rect.w, availableHeight / rect.h, 1));
  return {
    scale,
    tx: (screenSize.width - rect.w * scale) / 2 - rect.x * scale,
    ty: (screenSize.height - rect.h * scale) / 2 - rect.y * scale,
  };
}
