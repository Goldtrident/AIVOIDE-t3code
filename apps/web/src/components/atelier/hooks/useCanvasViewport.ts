import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";

import type { AtelierViewport } from "../../../stores/atelierStore";
import { clampScale, zoomViewportAtScreenPoint } from "../lib/coords";

const VIEWPORT_SAVE_DELAY_MS = 250;

interface UseCanvasViewportOptions {
  initialViewport: AtelierViewport;
  onPersistViewport: (viewport: AtelierViewport) => void;
  viewportElementRef: RefObject<HTMLElement | null>;
}

export function useCanvasViewport({
  initialViewport,
  onPersistViewport,
  viewportElementRef,
}: UseCanvasViewportOptions) {
  const [viewport, setViewportState] = useState(initialViewport);
  const [spacePressed, setSpacePressed] = useState(false);
  const persistTimeoutRef = useRef<number | null>(null);
  const latestViewportRef = useRef(viewport);

  useEffect(() => {
    setViewportState(initialViewport);
    latestViewportRef.current = initialViewport;
  }, [initialViewport]);

  const persistViewportSoon = useCallback(
    (nextViewport: AtelierViewport) => {
      latestViewportRef.current = nextViewport;
      if (persistTimeoutRef.current !== null) {
        window.clearTimeout(persistTimeoutRef.current);
      }
      persistTimeoutRef.current = window.setTimeout(() => {
        persistTimeoutRef.current = null;
        onPersistViewport(latestViewportRef.current);
      }, VIEWPORT_SAVE_DELAY_MS);
    },
    [onPersistViewport],
  );

  const setViewport = useCallback(
    (nextViewport: AtelierViewport) => {
      latestViewportRef.current = nextViewport;
      setViewportState(nextViewport);
      persistViewportSoon(nextViewport);
    },
    [persistViewportSoon],
  );

  useEffect(
    () => () => {
      if (persistTimeoutRef.current !== null) {
        window.clearTimeout(persistTimeoutRef.current);
        onPersistViewport(latestViewportRef.current);
      }
    },
    [onPersistViewport],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !event.repeat) {
        const target = event.target;
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement ||
          (target instanceof HTMLElement && target.isContentEditable)
        ) {
          return;
        }
        setSpacePressed(true);
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        setSpacePressed(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, []);

  const panBy = useCallback(
    (deltaX: number, deltaY: number) => {
      const nextViewport = {
        ...latestViewportRef.current,
        tx: latestViewportRef.current.tx + deltaX,
        ty: latestViewportRef.current.ty + deltaY,
      };
      setViewport(nextViewport);
    },
    [setViewport],
  );

  const startPan = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 && event.button !== 1) return;
      event.preventDefault();
      event.stopPropagation();

      const element = event.currentTarget;
      const startClientX = event.clientX;
      const startClientY = event.clientY;
      const startViewport = latestViewportRef.current;
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Window listeners below still keep the pan lifecycle bounded.
      }
      let cleanedUp = false;

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (moveEvent.pointerId !== event.pointerId) return;
        moveEvent.preventDefault();
        setViewport({
          ...startViewport,
          tx: startViewport.tx + moveEvent.clientX - startClientX,
          ty: startViewport.ty + moveEvent.clientY - startClientY,
        });
      };

      const cleanup = () => {
        if (cleanedUp) return;
        cleanedUp = true;
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerEnd);
        window.removeEventListener("mouseup", handleMouseEnd);
        window.removeEventListener("blur", cleanup);
        element.removeEventListener("lostpointercapture", handleLostPointerCapture);
        try {
          if (element.hasPointerCapture(event.pointerId)) {
            element.releasePointerCapture(event.pointerId);
          }
        } catch {
          // The pointer can be gone by the time fallback cleanup runs.
        }
      };

      const handlePointerEnd = (endEvent: PointerEvent) => {
        if (endEvent.pointerId !== event.pointerId) return;
        cleanup();
      };

      const handleMouseEnd = () => {
        cleanup();
      };

      const handleLostPointerCapture = (lostCaptureEvent: PointerEvent) => {
        if (lostCaptureEvent.pointerId !== event.pointerId) return;
        cleanup();
      };

      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
      window.addEventListener("mouseup", handleMouseEnd);
      window.addEventListener("blur", cleanup);
      element.addEventListener("lostpointercapture", handleLostPointerCapture);
    },
    [setViewport],
  );

  const zoomBy = useCallback(
    (factor: number, screenPoint: { x: number; y: number }) => {
      setViewport(
        zoomViewportAtScreenPoint(
          latestViewportRef.current,
          screenPoint,
          latestViewportRef.current.scale * factor,
        ),
      );
    },
    [setViewport],
  );

  const setScale = useCallback(
    (scale: number, screenPoint: { x: number; y: number }) => {
      setViewport(zoomViewportAtScreenPoint(latestViewportRef.current, screenPoint, scale));
    },
    [setViewport],
  );

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLElement>) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect =
        viewportElementRef.current?.getBoundingClientRect() ??
        event.currentTarget.getBoundingClientRect();
      const point = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const factor = Math.exp(-event.deltaY * 0.002);
      setViewport(
        zoomViewportAtScreenPoint(
          latestViewportRef.current,
          point,
          latestViewportRef.current.scale * factor,
        ),
      );
    },
    [setViewport, viewportElementRef],
  );

  return useMemo(
    () => ({
      handleWheel,
      panBy,
      setScale,
      setViewport,
      spacePressed,
      startPan,
      viewport: {
        ...viewport,
        scale: clampScale(viewport.scale),
      },
      zoomBy,
    }),
    [handleWheel, panBy, setScale, setViewport, spacePressed, startPan, viewport, zoomBy],
  );
}
