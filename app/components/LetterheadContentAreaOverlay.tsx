"use client";

import React, { useCallback, useRef } from "react";
import {
  type LetterheadContentInset,
  translateLetterheadContentInset,
} from "@/app/utils/letterheadContentInset";

type LetterheadContentAreaOverlayProps = {
  inset: LetterheadContentInset;
  onChange: (next: LetterheadContentInset) => void;
  /** When false, show the box but ignore drag (read-only preview). Default true. */
  draggable?: boolean;
};

/**
 * Fixed-size blue content box over an A4 letterhead preview.
 * Drag moves the box; size does not change.
 */
const LetterheadContentAreaOverlay: React.FC<
  LetterheadContentAreaOverlayProps
> = ({ inset, onChange, draggable = true }) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startInset: LetterheadContentInset;
  } | null>(null);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggable) return;
      e.preventDefault();
      e.stopPropagation();
      const frame = frameRef.current;
      if (!frame) return;
      frame.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startInset: inset,
      };
    },
    [draggable, inset]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const frame = frameRef.current;
      if (!frame) return;
      const rect = frame.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const deltaLeftPct =
        ((e.clientX - drag.startX) / rect.width) * 100;
      const deltaTopPct =
        ((e.clientY - drag.startY) / rect.height) * 100;
      onChange(
        translateLetterheadContentInset(
          drag.startInset,
          deltaTopPct,
          deltaLeftPct
        )
      );
    },
    [onChange]
  );

  const endDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      frameRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  }, []);

  return (
    <div
      ref={frameRef}
      className="absolute inset-0 z-10"
      style={{ touchAction: draggable ? "none" : undefined }}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div
        role="presentation"
        className="absolute rounded-xl border-2 border-blue-400 bg-blue-50/40 shadow-[0_0_0_1px_rgba(59,130,246,0.25)]"
        style={{
          top: `${inset.topPct}%`,
          bottom: `${inset.bottomPct}%`,
          left: `${inset.leftPct}%`,
          right: `${inset.rightPct}%`,
          cursor: draggable ? "move" : "default",
          userSelect: "none",
        }}
        onPointerDown={onPointerDown}
      >
        <div className="absolute top-2 left-2 rounded bg-blue-500/90 px-2 py-0.5 text-[11px] font-semibold text-white pointer-events-none">
          Content Area — drag to place
        </div>
      </div>
    </div>
  );
};

export default LetterheadContentAreaOverlay;
