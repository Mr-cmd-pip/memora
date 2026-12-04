"use client";

import { useEffect } from "react";

/**
 * Motion for the landing page. Renders nothing; it enhances the server-rendered page:
 *
 * - Reveals: elements marked `data-reveal` (or the children of `data-reveal-group`) fade and rise
 *   into place the first time they scroll into view, a few at a time. Anything already on screen
 *   (or above it) at load is left alone, so nothing flashes or hides.
 * - Section links (`href="#id"` pointing at a section of <main>): a view transition slides the
 *   page to the section, upward when going down the page and downward when going back up, and
 *   the section's content arrives in sequence. The URL hash and history work as before.
 * - Scrollspy: the nav link for the section in view gets aria-current="true", which also moves
 *   the nav's underline.
 *
 * With reduced motion there are no reveals or slides: links jump to the section and focus it.
 * Without view transitions, links smooth-scroll instead.
 */

const REVEAL = "[data-reveal], [data-reveal-group] > *";
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Per-element animation, stagger step and cap (so long grids don't take seconds). */
const ITEM_MS = 450;
const STAGGER_MS = 70;
const MAX_STEPS = 6;

const distance = () => (window.innerWidth < 640 ? 14 : 24);

export function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".landing");
    const main = document.getElementById("main");
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!root || !main) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const running = new Set<Animation>();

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
        if (hit) setActive(hit.target.id || null);
      },
      { rootMargin: "-40% 0px -55% 0px", threshold: 0 },
    );
    sections.forEach((s) => spy.observe(s));

    /* ---------------- section links */

    let seq = 0;
    const html = document.documentElement;

    function closeMenu() {
      const menu = document.getElementById("site-menu");
      if (!menu?.matches(":popover-open") || !header) return;
      // Close without its exit fade, so the fade isn't captured in the transition's snapshot.
      header.classList.add("is-measuring");
      menu.hidePopover();
      requestAnimationFrame(() => header.classList.remove("is-measuring"));
    }

    function go(target: HTMLElement) {
      const id = target.id;
      const token = ++seq;
      running.forEach((a) => a.cancel());
      if (location.hash !== `#${id}`) history.pushState(history.state, "", `#${id}`);

      const top = target.getBoundingClientRect().top;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      // Already there: nothing to animate.
      if (Math.abs(top - margin) < 4) {
        setActive(id);
        target.focus({ preventScroll: true });
        return;
      }
      const dir: 1 | -1 = top > 0 ? 1 : -1;

      if (reduce.matches || typeof document.startViewTransition !== "function") {
        target.scrollIntoView({ block: "start", behavior: reduce.matches ? "instant" : "smooth" });
        setActive(id);
        target.focus({ preventScroll: true });
        return;
      }

      html.dataset.landingNav = dir === 1 ? "down" : "up";
      const items = [...target.querySelectorAll<HTMLElement>(REVEAL)];
      const transition = document.startViewTransition(() => {
        // Explicitly instant: the new snapshot must be taken at the destination, not mid-scroll.
        target.scrollIntoView({ block: "start", behavior: "instant" });
        setActive(id);
        items.forEach((el) => observer?.unobserve(el));
        // The section's content arrives in sequence while the page slides in.
        play(items, dir, 120);
      });
      transition.updateCallbackDone.then(() => target.focus({ preventScroll: true })).catch(() => {});
      transition.finished.finally(() => {
        if (token === seq) delete html.dataset.landingNav;
      });
    }

    // Capture phase: runs before the menu's own click handler, so the menu closes instantly.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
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
      running.forEach((a) => a.cancel());
      root.classList.remove("motion-ready");
      delete html.dataset.landingNav;
    };
  }, []);

  return null;
}
