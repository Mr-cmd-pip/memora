"use client";

import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactElement,
} from "react";
import { placeFallback } from "./anchor";
import { anchorName } from "./menu";

/**
 * A short label shown when a control is hovered or focused with the keyboard: mostly for icon-only
 * buttons. Keep it to a few words; anything the user needs belongs on the page, not in a tooltip.
 *
 * Meets WCAG 1.4.13: Escape dismisses it, the pointer can move onto it without it closing, and it
 * stays until hover or focus leaves. It is a `popover="manual"` opened by script: the declarative
 * version (`interestfor` with `popover="hint"`) only works in Chromium so far.
 *
 *   <Tooltip content="Log out"><Button size="icon" aria-label="Log out">…</Button></Tooltip>
 */

// Only one tooltip shows at a time, and moving between triggers shows the next one at once.
const hiders = new Map<string, () => void>();
let currentId: string | null = null;
let lastHiddenAt = 0;

const SHOW_DELAY = 450;
const HIDE_DELAY = 120;

export function Tooltip({
  content,
  children,
  side = "top",
}: {
  content: string;
  /** One focusable element: a button or a link. */
  children: ReactElement<{ "aria-label"?: string; "aria-describedby"?: string }>;
  side?: "top" | "bottom";
}) {
  const id = useId();
  const tipId = `${id}-tip`;
  const name = anchorName(id, "tip");
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    const tip = tipRef.current;
    if (tip?.matches(":popover-open")) {
      tip.hidePopover();
      lastHiddenAt = Date.now();
    }
    if (currentId === tipId) currentId = null;
  }, [tipId]);

  const show = useCallback(() => {
    clearTimeout(timer.current);
    const tip = tipRef.current;
    const anchor = anchorRef.current;
    if (!tip || !anchor || tip.matches(":popover-open")) return;
    if (currentId && currentId !== tipId) hiders.get(currentId)?.();
    tip.showPopover();
    placeFallback(tip, anchor, { side, align: "center" });
    currentId = tipId;
  }, [tipId, side]);

  const showSoon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(show, Date.now() - lastHiddenAt < 300 ? 0 : SHOW_DELAY);
  };
  const hideSoon = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(hide, HIDE_DELAY);
  };

  useEffect(() => {
    hiders.set(tipId, hide);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && currentId === tipId && hide();
    document.addEventListener("keydown", onKey);
    const t = timer;
    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(t.current);
      hiders.delete(tipId);
      if (currentId === tipId) currentId = null;
    };
  }, [hide, tipId]);

  // A tooltip that repeats the control's accessible name would be read twice, so it is only
  // wired as a description when it adds something.
  const repeatsName = children.props["aria-label"]?.trim() === content.trim();
  const trigger = repeatsName
    ? children
    : cloneElement(children, {
        "aria-describedby": [children.props["aria-describedby"], tipId].filter(Boolean).join(" "),
      });

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-flex"
        style={{ anchorName: name } as CSSProperties}
        onPointerEnter={(e) => e.pointerType !== "touch" && showSoon()}
        onPointerLeave={hideSoon}
        onPointerDown={hide}
        onFocus={(e) => {
          // Keyboard focus only: a click also focuses the button, and shouldn't pop a tooltip.
          if ((e.target as HTMLElement).matches(":focus-visible")) show();
        }}
        onBlur={hide}
      >
        {trigger}
      </span>
      <div
        ref={tipRef}
        id={tipId}
        popover="manual"
        role="tooltip"
        data-side={side}
        className="tooltip"
        style={{ positionAnchor: name } as CSSProperties}
        onPointerEnter={() => clearTimeout(timer.current)}
        onPointerLeave={hideSoon}
      >
        {content}
      </div>
    </>
  );
}
