import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from "react";

interface PointerDragSnapshot {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  clientX: number;
  clientY: number;
  deltaX: number;
  deltaY: number;
}

interface PointerDragHandlers<TElement extends HTMLElement> {
  onStart?: (snapshot: PointerDragSnapshot, event: ReactPointerEvent<TElement>) => void;
  onMove: (snapshot: PointerDragSnapshot, event: PointerEvent) => void;
  onEnd?: (snapshot: PointerDragSnapshot) => void;
}

interface ActivePointer {
  pointerId: number;
  startClientX: number;
  startClientY: number;
}

export function usePointerDrag<TElement extends HTMLElement>({
  onStart,
  onMove,
  onEnd,
}: PointerDragHandlers<TElement>) {
  const activePointerRef = useRef<ActivePointer | null>(null);

  return useCallback(
    (event: ReactPointerEvent<TElement>) => {
      if (event.button !== 0 && event.button !== 1) return;
      if (activePointerRef.current) return;
      event.preventDefault();
      event.stopPropagation();

      const element = event.currentTarget;
      const activePointer: ActivePointer = {
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
      };
      activePointerRef.current = activePointer;
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Window listeners below still keep the drag lifecycle bounded.
      }

      const createSnapshot = (clientX: number, clientY: number): PointerDragSnapshot => ({
        pointerId: activePointer.pointerId,
        startClientX: activePointer.startClientX,
        startClientY: activePointer.startClientY,
        clientX,
        clientY,
        deltaX: clientX - activePointer.startClientX,
        deltaY: clientY - activePointer.startClientY,
      });

      onStart?.(createSnapshot(event.clientX, event.clientY), event);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== activePointer.pointerId) return;
        moveEvent.preventDefault();
        onMove(createSnapshot(moveEvent.clientX, moveEvent.clientY), moveEvent);
      };

      const cleanup = (snapshot: PointerDragSnapshot) => {
        if (activePointerRef.current?.pointerId !== activePointer.pointerId) {
          return;
        }
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerEnd);
        window.removeEventListener("mouseup", handleMouseEnd);
        window.removeEventListener("blur", handleWindowBlur);
        element.removeEventListener("lostpointercapture", handleLostPointerCapture);
        try {
          if (element.hasPointerCapture(activePointer.pointerId)) {
            element.releasePointerCapture(activePointer.pointerId);
          }
        } catch {
          // The element can disappear while dragging a live frame; cleanup remains valid.
        }
        activePointerRef.current = null;
        onEnd?.(snapshot);
      };

      const handlePointerEnd = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== activePointer.pointerId) return;
        cleanup(createSnapshot(endEvent.clientX, endEvent.clientY));
      };

      const handleMouseEnd = (endEvent: MouseEvent) => {
        cleanup(createSnapshot(endEvent.clientX, endEvent.clientY));
      };

      const handleWindowBlur = () => {
        cleanup(createSnapshot(activePointer.startClientX, activePointer.startClientY));
      };

      const handleLostPointerCapture = (lostCaptureEvent: PointerEvent) => {
        if (lostCaptureEvent.pointerId !== activePointer.pointerId) return;
        cleanup(createSnapshot(lostCaptureEvent.clientX, lostCaptureEvent.clientY));
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
      window.addEventListener("mouseup", handleMouseEnd);
      window.addEventListener("blur", handleWindowBlur);
      element.addEventListener("lostpointercapture", handleLostPointerCapture);
    },
    [onEnd, onMove, onStart],
  );
}
