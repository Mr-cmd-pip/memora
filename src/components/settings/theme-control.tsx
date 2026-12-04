"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Monitor, Moon, Sun } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented";
import { THEME_COLOR, THEME_COOKIE, colorSchemeFor, type ThemePreference } from "@/lib/theme";

const query = "(prefers-color-scheme: dark)";
function subscribe(onChange: () => void) {
  const mql = window.matchMedia(query);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}
const systemScheme = () => (window.matchMedia(query).matches ? "dark" : "light");

/** Light, dark, or follow the system. Applies at once, and is remembered on this device. */
export function ThemeControl({ initial }: { initial: ThemePreference }) {
  const router = useRouter();
  const [pref, setPref] = useState(initial);
  // null on the server and during hydration, so the label can't mismatch.
  const system = useSyncExternalStore(subscribe, systemScheme, () => null);

  function choose(next: ThemePreference) {
    setPref(next);
    const secure = location.protocol === "https:" ? "; secure" : "";
    document.cookie =
      next === "system"
        ? `${THEME_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`
        : `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax${secure}`;
    // Apply now. The server renders the same values on the next navigation.
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", colorSchemeFor(next));
    const scheme = next === "system" ? (system ?? systemScheme()) : next;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      if (next === "system") {
        const media = m.getAttribute("media") ?? "";
        m.setAttribute("content", media.includes("dark") ? THEME_COLOR.dark : THEME_COLOR.light);
      } else m.setAttribute("content", THEME_COLOR[scheme]);
    });
    // Drop cached pages rendered with the old cookie, so Back/Forward can't restore the old scheme.
    router.refresh();
  }

  return (
    <SegmentedControl
      name="theme"
      legend="Theme"
      value={pref}
      onChange={choose}
      options={[
        { value: "system", label: system ? `System (${system})` : "System", icon: <Monitor /> },
        { value: "light", label: "Light", icon: <Sun /> },
        { value: "dark", label: "Dark", icon: <Moon /> },
      ]}
    />
  );
}
