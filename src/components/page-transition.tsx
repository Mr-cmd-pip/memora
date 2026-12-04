import { ViewTransition, type ReactNode } from "react";

/**
 * Page-to-page motion between the landing page and the public pages it links to (sign up, log in,
 * Explore). Links say which way they go with `transitionTypes`:
 *
 * - FORWARD: leaving the landing page for another page. The old page slides out to the left and
 *   the new one comes in from the right.
 * - BACK: returning to the landing page (the logo). The reverse.
 *
 * Navigations without a type (refreshes, form redirects, the browser's Back button) don't animate.
 * See the view transition rules at the end of globals.css.
 */
export const FORWARD = ["nav-forward"];
export const BACK = ["nav-back"];

const DIRECTIONS = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };

/** Wrap a page's content (in the page or in a layout that mounts with the page) so it slides in and out. */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={DIRECTIONS} exit={DIRECTIONS} default="none">
      {children}
    </ViewTransition>
  );
}

/** The logo is the same object on every page: it moves and resizes between pages instead of reappearing. */
export function BrandMark({ children }: { children: ReactNode }) {
  return (
    <ViewTransition name="brand-logo" share="brand-morph" default="none">
      {children}
    </ViewTransition>
  );
}
