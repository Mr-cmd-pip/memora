/**
 * Script fallback for popovers in browsers without CSS anchor positioning. Where the browser
 * supports `position-area`, globals.css places menus and tooltips against their trigger and this
 * does nothing. Elsewhere a popover would sit centred in the viewport, detached from its trigger,
 * so it is placed here instead: below (or above) the anchor, flipped and clamped to stay on screen.
 */
let supported: boolean | undefined;
export function anchorPositioningSupported() {
  if (supported === undefined) supported = typeof CSS !== "undefined" && CSS.supports("position-area: block-end");
  return supported;
}

const GAP = 6;
const EDGE = 8;

export function placeFallback(
  popover: HTMLElement,
  anchor: HTMLElement,
  { side = "bottom", align = "start" }: { side?: "top" | "bottom"; align?: "start" | "center" | "end" } = {},
) {
  if (anchorPositioningSupported()) return;
  const a = anchor.getBoundingClientRect();
  Object.assign(popover.style, { position: "fixed", inset: "auto", margin: "0" });
  const p = popover.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;

  let top = side === "bottom" ? a.bottom + GAP : a.top - p.height - GAP;
  if (side === "bottom" && top + p.height > vh - EDGE && a.top - p.height - GAP >= EDGE) top = a.top - p.height - GAP;
  if (side === "top" && top < EDGE) top = a.bottom + GAP;

  let left = align === "start" ? a.left : align === "end" ? a.right - p.width : a.left + a.width / 2 - p.width / 2;
  left = Math.min(Math.max(left, EDGE), vw - p.width - EDGE);

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(Math.max(top, EDGE))}px`;
}
