/**
 * Colour-scheme preference. No cookie means "follow the system"; otherwise the cookie pins
 * "light" or "dark". The root layout renders it as <meta name="color-scheme">, and globals.css maps
 * that meta back onto the root's `color-scheme`, so the right palette paints on the first frame.
 * Kept in a cookie rather than localStorage so the server can render it: no inline script is
 * needed, which keeps the nonce-based CSP strict.
 */
export const THEME_COOKIE = "cardio_theme";
export type ThemePreference = "system" | "light" | "dark";

export function parseTheme(value: string | undefined): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

/** The value for <meta name="color-scheme">. */
export function colorSchemeFor(pref: ThemePreference): "light" | "dark" | "light dark" {
  return pref === "system" ? "light dark" : pref;
}

/** Browser chrome colours: the canvas token in each scheme. */
export const THEME_COLOR = { light: "#f4f6f9", dark: "#10141d" } as const;
