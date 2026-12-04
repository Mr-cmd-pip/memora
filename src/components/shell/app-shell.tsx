"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  Bookmark,
  Brain,
  Sparkles,
  BookOpenText,
  Compass,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { logout } from "@/actions/auth";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { VerifyEmailBanner } from "@/components/auth/verify-email-banner";

export type ShellUser = { id: string; name: string; username: string; email: string; avatarVersion: number; dueCount?: number; isAdmin?: boolean; emailVerified?: boolean };

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/notes", label: "My Notes", icon: BookOpenText },
  { href: "/decks", label: "My Flashcards", icon: Layers },
  { href: "/review", label: "Review", icon: Brain, badge: true },
  { href: "/ai", label: "AI Studio", icon: Sparkles },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/explore", label: "Explore", icon: Compass, also: ["/n/", "/d/", "/u/"] },
  { href: "/saved", label: "Saved Materials", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

function SidebarContent({ user, onNavigate }: { user: ShellUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5">
        <Link href="/dashboard" onClick={onNavigate} aria-label="Cardio dashboard">
          <Logo />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 px-3">
        <Link
          href="/notes/new"
          onClick={onNavigate}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-accent px-2 py-2 text-xs font-medium text-white hover:bg-accent-hover"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden /> Note
        </Link>
        <Link
          href="/decks/new"
          onClick={onNavigate}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-2 text-xs font-medium text-ink hover:bg-stone-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden /> Deck
        </Link>
      </div>

      <nav className="mt-5 flex-1 space-y-0.5 px-3" aria-label="Main">
        {(user.isAdmin ? [...nav, { href: "/admin/ai", label: "AI Admin", icon: ShieldCheck }] : nav).map((item) => {
          const active =
            pathname === item.href ||
            pathname.startsWith(item.href + "/") ||
            (item.also?.some((p) => pathname.startsWith(p)) ?? false);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-accent-soft text-accent" : "text-stone-600 hover:bg-stone-100 hover:text-ink",
              )}
            >
              <item.icon className="h-4 w-4" aria-hidden />
              {item.label}
              {"badge" in item && !!user.dueCount && (
                <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white tabular-nums" aria-label={`${user.dueCount} due`}>
                  {user.dueCount > 99 ? "99+" : user.dueCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <Link href="/profile" onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar user={user} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{user.name}</p>
              <p className="truncate text-xs text-muted">@{user.username}</p>
            </div>
          </Link>
          <form action={logout}>
            <button
              type="submit"
              className="rounded-md p-1.5 text-muted hover:bg-stone-100 hover:text-ink"
              aria-label="Log out"
              title="Log out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Close the drawer on Escape; lock page scroll while it's open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  const focusMode = /^\/((decks|d)\/[^/]+\/study|review\/session)/.test(pathname);

  return (
    <div className="min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-canvas lg:block">
        <SidebarContent user={user} />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
        <Link href="/dashboard" aria-label="Cardio dashboard">
          <Logo />
        </Link>
        <button
          onClick={() => setOpen(true)}
          className="rounded-md p-2 text-ink hover:bg-stone-100"
          aria-label="Open navigation"
          aria-expanded={open}
          aria-controls="mobile-nav"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile drawer */}
      <div className={cn("fixed inset-0 z-40 lg:hidden", open ? "" : "pointer-events-none")} aria-hidden={!open}>
        <div
          className={cn("absolute inset-0 bg-stone-900/40 transition-opacity", open ? "opacity-100" : "opacity-0")}
          onClick={() => setOpen(false)}
        />
        <aside
          id="mobile-nav"
          inert={!open}
          className={cn(
            "absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-canvas shadow-xl transition-transform duration-200",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <button
            onClick={() => setOpen(false)}
            className="absolute top-4 right-3 rounded-md p-1.5 text-muted hover:bg-stone-100"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
          <SidebarContent user={user} onNavigate={() => setOpen(false)} />
        </aside>
      </div>

      <main id="main" tabIndex={-1} className="outline-none lg:pl-60">
        <div className={cn("mx-auto w-full px-4 py-6 sm:px-6 lg:px-10 lg:py-10", focusMode ? "max-w-3xl" : "max-w-6xl")}>
          {user.emailVerified === false && !focusMode && <VerifyEmailBanner email={user.email} />}
          {children}
        </div>
      </main>
    </div>
  );
}
