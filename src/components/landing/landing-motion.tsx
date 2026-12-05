"use client";

import { useEffect } from "react";

/**
 * Motion for the landing page. Renders nothing; it enhances the server-rendered page. The timings
 * follow the portfolio this was modelled on: a short rise-and-fade (400ms, 10px), small staggers,
 * and real smooth scrolling, so you watch the page travel to the section instead of jumping.
 *
 * - Reveals: elements marked `data-reveal` (or the children of `data-reveal-group`) fade and rise
 *   into place the first time they scroll into view, a few at a time. Anything already on screen
 *   (or above it) at load is left alone, so nothing flashes or hides.
 * - The logo and section links (`href="#id"` pointing at a section of <main>): smooth-scroll to the top or the section, with
 *   the URL hash and history working as before. Repeated clicks just retarget the scroll.
 * - Scrollspy: the nav link for the section in view gets aria-current="true", which also moves the
 *   nav's underline. During a link-initiated scroll it stays on the destination instead of
 *   flickering through the sections the page passes.
 *
 * With reduced motion there are no reveals or smooth scrolling: links jump to the section and focus it.
 */

const REVEAL = "[data-reveal], [data-reveal-group] > *";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Per-element animation, stagger step and cap (so long grids don't take seconds). */
const ITEM_MS = 400;
const STAGGER_MS = 60;
const MAX_STEPS = 6;

const distance = () => (window.innerWidth < 640 ? 8 : 10);

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".landing");
    const main = document.getElementById("main");
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!root || !main) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const running = new Set<Animation>();
    /** Set while a link-initiated scroll runs ("" = heading for the top): the nav highlight stays put. */
    let lockedId: string | null = null;

    /** Fade and rise each element into place, one after another. `dir` 1 = from below, -1 = from above. */
    function play(items: HTMLElement[], dir: 1 | -1, lead = 0) {
      const d = distance() * dir;
      items.forEach((el, i) => {
        el.classList.add("is-revealed");
        const a = el.animate(
          [
            { opacity: 0, translate: `0 ${d}px` },
            { opacity: 1, translate: "0 0" },
          ],
          { duration: ITEM_MS, delay: lead + Math.min(i, MAX_STEPS) * STAGGER_MS, easing: EASE, fill: "backwards" },
        );
        running.add(a);
        a.finished.catch(() => {}).finally(() => running.delete(a));
      });
    }

    /* ---------------- reveals on scroll (once per element) */

    let observer: IntersectionObserver | null = null;
    if (!reduce.matches) {
      const items = [...main.querySelectorAll<HTMLElement>(REVEAL)];
      // On screen or above it already: shown as is. Only what's still below gets the hidden start state.
      const below = items.filter((el) => el.getBoundingClientRect().top >= window.innerHeight);
      items.forEach((el) => !below.includes(el) && el.classList.add("is-revealed"));
      root.classList.add("motion-ready");
      observer = new IntersectionObserver(
        (entries) => {
          const batch = entries.filter((e) => e.isIntersecting);
          if (!batch.length) return;
          // Entering through the top edge means the reader is scrolling back up.
          const fromAbove = batch[0]!.boundingClientRect.top < (batch[0]!.rootBounds?.top ?? 0);
          batch.forEach((e) => observer!.unobserve(e.target));
          play(
            batch.map((e) => e.target as HTMLElement),
            fromAbove ? -1 : 1,
          );
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0 },
      );
      below.forEach((el) => observer!.observe(el));
    }

    /* ---------------- scrollspy */

    const links = header ? [...header.querySelectorAll<HTMLAnchorElement>('.site-menu a[href^="#"]')] : [];
    const sections = [...main.querySelectorAll<HTMLElement>(":scope > section")];
    function setActive(id: string | null) {
      for (const l of links) {
        if (l.getAttribute("href") === `#${id}`) l.setAttribute("aria-current", "true");
        else l.removeAttribute("aria-current");
      }
    }
    // The section crossing a band just above the middle of the screen is the current one.
    const spy = new IntersectionObserver(
      (entries) => {
        const hit = entries.find((e) => e.isIntersecting);
        if (hit && lockedId === null) setActive(hit.target.id || null);
      },
      { rootMargin: "-40% 0px -55% 0px", threshold: 0 },
    );
    sections.forEach((s) => spy.observe(s));

    /* ---------------- section links */

    let unlock: (() => void) | null = null;

    function closeMenu() {
      const menu = document.getElementById("site-menu");
      if (!menu?.matches(":popover-open") || !header) return;
      // Close without its exit fade, so the menu doesn't linger over the scrolling page.
      header.classList.add("is-measuring");
      menu.hidePopover();
      requestAnimationFrame(() => header.classList.remove("is-measuring"));
    }

    /** Scroll somewhere on this page: `id` is the section to highlight (null = none, as at the top). */
    function travel(id: string | null, scroll: (behavior: ScrollBehavior) => void, focus?: HTMLElement) {
      const hash = id ? `#${id}` : "";
      if (location.hash !== hash) history.pushState(history.state, "", location.pathname + location.search + hash);
      setActive(id);
      focus?.focus({ preventScroll: true });
      if (reduce.matches) return scroll("instant");
      // Hold the highlight on the destination until the scroll settles or the reader takes over.
      unlock?.();
      lockedId = id ?? "";
      const timer = window.setTimeout(() => unlock?.(), 1600);
      const events = ["scrollend", "wheel", "touchstart", "keydown"] as const;
      unlock = () => {
        window.clearTimeout(timer);
        events.forEach((n) => window.removeEventListener(n, unlock!));
        unlock = null;
        lockedId = null;
      };
      events.forEach((n) => window.addEventListener(n, unlock!, { passive: true }));
      scroll("smooth");
    }

    // Smooth: scroll-margin on the section keeps its heading clear of the sticky header.
    const go = (target: HTMLElement) => travel(target.id, (behavior) => target.scrollIntoView({ block: "start", behavior }), target);

    // Capture phase: runs before the menu's own click handler, so the menu closes instantly.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      // The logo ("/") on this page goes back to the top instead of reloading or staying put.
      if (location.pathname === "/" && (e.target as Element | null)?.closest?.('.site-header a[href="/"]')) {
        e.preventDefault();
        closeMenu();
        travel(null, (behavior) => window.scrollTo({ top: 0, behavior }));
        return;
      }
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
      const id = link ? decodeURIComponent(link.getAttribute("href")!.slice(1)) : "";
      const target = id ? document.getElementById(id) : null;
      // Only sections of the page: the skip link and anything else keep their native behaviour.
      if (!target || target.parentElement !== main || target.tagName !== "SECTION") return;
      e.preventDefault();
      closeMenu();
      go(target);
    };
    document.addEventListener("click", onClick, true);

    return () => {
      document.removeEventListener("click", onClick, true);
      observer?.disconnect();
      spy.disconnect();
      unlock?.();
      running.forEach((a) => a.cancel());
      root.classList.remove("motion-ready");
    };
  }, []);

  return null;
}
