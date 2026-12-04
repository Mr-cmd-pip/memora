"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Menu as MenuIcon } from "lucide-react";
import { Logo } from "@/components/logo";
import { ButtonLink } from "@/components/ui/button";
import { BrandMark, FORWARD } from "@/components/page-transition";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#ai", label: "AI Studio" },
  { href: "#review", label: "Spaced repetition" },
  { href: "#community", label: "Community" },
  { href: "#faq", label: "FAQ" },
];

/**
 * The landing page's navigation. One list of links at every width: inline when the whole row fits,
 * otherwise a popover behind a "Menu" button. The fit is measured, not set by a breakpoint, so
 * longer labels or larger text collapse it at the right point. Without script it stays collapsed,
 * which still works. Links, not a menu widget: they stay in the Tab order, with no menu roles.
 */
export function SiteNav() {
  const headerRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const header = headerRef.current;
    const row = rowRef.current;
    const list = listRef.current;
    if (!header || !row || !list) return;
    let lastWidth = 0;

    const layout = () => {
      const width = header.clientWidth;
      const wide = header.classList.contains("is-wide");
      // While collapsed, only re-measure when there is more room than before (avoids thrashing).
      if (!wide && width <= lastWidth) return;
      lastWidth = width;
      const wasOpen = list.matches(":popover-open");
      header.classList.add("is-wide", "is-measuring");
      list.removeAttribute("popover");
      const fits = row.scrollWidth <= row.clientWidth;
      if (!fits) {
        header.classList.remove("is-wide");
        list.setAttribute("popover", "auto");
        if (wasOpen) list.showPopover();
      }
      requestAnimationFrame(() => header.classList.remove("is-measuring"));
    };

    const ro = new ResizeObserver(layout);
    ro.observe(header);
    ro.observe(list);
    return () => ro.disconnect();
  }, []);

  // In-page links close the popover; light dismiss only covers clicks outside it.
  const close = () => {
    if (listRef.current?.matches(":popover-open")) listRef.current.hidePopover();
  };

  return (
    <header ref={headerRef} className="site-header sticky top-0 z-40 border-b border-line bg-canvas">
      <div ref={rowRef} className="header-row mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="Card.io home" className="mr-auto rounded-md">
          <BrandMark>
            <Logo />
          </BrandMark>
        </Link>
        <nav aria-label="Primary" className="site-nav">
          <button type="button" className="menu-button" popoverTarget="site-menu" aria-controls="site-menu">
            <MenuIcon className="h-4 w-4" aria-hidden />
            <span>Menu</span>
          </button>
          <ul ref={listRef} id="site-menu" className="site-menu" popover="auto">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={close}>
                  {l.label}
                </a>
              </li>
            ))}
            <li className="menu-only">
              <Link href="/login" onClick={close} transitionTypes={FORWARD}>Log in</Link>
            </li>
          </ul>
          {/* Underline under the current section's link (set by LandingMotion). Decorative. */}
          <span className="nav-indicator" aria-hidden />
        </nav>
        <div className="flex items-center gap-2">
          {/* The wrapper takes .wide-only: on the button itself, its inline-flex utility would win and keep it shown. */}
          <span className="wide-only">
            <ButtonLink href="/login" variant="ghost" size="sm" transitionTypes={FORWARD}>
              Log in
            </ButtonLink>
          </span>
          <ButtonLink href="/register" size="sm" transitionTypes={FORWARD}>
            Sign up
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}
