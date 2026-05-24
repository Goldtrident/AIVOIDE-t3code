import type { FrameId } from "./atelierIds";

export interface AtelierElementRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtelierElementPoint {
  x: number;
  y: number;
}

export type AtelierEvent =
  | { kind: "frame.added"; frameId: FrameId }
  | { kind: "frame.removed"; frameId: FrameId }
  | { kind: "frame.reloadRequested"; frameId: FrameId }
  | { kind: "frame.navigated"; frameId: FrameId; url: string }
  | {
      kind: "frame.elementClicked";
      frameId: FrameId;
      selector: string;
      rect: AtelierElementRect;
      point?: AtelierElementPoint;
      tagName: string;
      text?: string;
      outerHTML?: string;
    };

type AtelierEventListener = (event: AtelierEvent) => void;

const listeners = new Set<AtelierEventListener>();

export const atelierEventBus = {
  emit(event: AtelierEvent) {
    for (const listener of listeners) {
      listener(event);
    }
  },
  subscribe(listener: AtelierEventListener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
