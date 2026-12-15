"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ScanLine,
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
  Flag,
  UserRound,
  X,
} from "lucide-react";
import { Avatar } from "@/components/avatar";
import { logout } from "@/actions/auth";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { VerifyEmailBanner } from "@/components/auth/verify-email-banner";
import { Tooltip } from "@/components/ui/tooltip";

export type ShellUser = {
  id: string;
  name: string;
  username: string;
  email: string;
  avatarVersion: number;
  dueCount?: number;
  isAdmin?: boolean;
  emailVerified?: boolean;
};

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: boolean;
  also?: string[];
};

// Grouped by what they're for: your own study material, other people's, and your account.
const study: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/notes", label: "Notes", icon: BookOpenText },
  { href: "/scan", label: "Scan notes", icon: ScanLine },
  { href: "/decks", label: "Flashcards", icon: Layers },
  { href: "/review", label: "Review", icon: Brain, badge: true },
  { href: "/ai", label: "AI Studio", icon: Sparkles },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];
const community: NavItem[] = [
  {
    href: "/explore",
    label: "Explore",
    icon: Compass,
    also: ["/n/", "/d/", "/u/"],
  },
  { href: "/saved", label: "Saved Materials", icon: Bookmark },
];
const account: NavItem[] = [
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/settings", label: "Settings", icon: Settings },
];

function NavLink({
  item,
  pathname,
  dueCount,
  onNavigate,
}: {
  item: NavItem;
  pathname: string;
  dueCount?: number;
  onNavigate?: () => void;
}) {
  const active =
    pathname === item.href ||
    pathname.startsWith(item.href + "/") ||
    (item.also?.some((p) => pathname.startsWith(p)) ?? false);
  return (
    <li>
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "touch-target group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[0.9375rem] transition-colors lg:h-9 lg:text-sm",
          active
            ? "bg-ink font-semibold text-canvas"
            : "text-ink-soft hover:bg-sunken hover:text-ink",
        )}
      >
        <item.icon
          className={cn(
            "h-4 w-4 shrink-0",
            active ? "text-canvas" : "text-muted group-hover:text-ink-soft",
          )}
          aria-hidden
        />
        {item.label}
        {item.badge && !!dueCount && (
          <span
            className="ml-auto rounded-md bg-highlight px-1.5 text-xs font-semibold text-on-highlight tabular-nums"
            aria-label={`${dueCount} due`}
          >
            {dueCount > 99 ? "99+" : dueCount}
          </span>
        )}
      </Link>
    </li>
  );
}

function SidebarContent({
  user,
  onNavigate,
}: {
  user: ShellUser;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const groups: { label: string; items: NavItem[] }[] = [
    { label: "Study", items: study },
    { label: "Community", items: community },
    {
      label: "Account",
      items: user.isAdmin
        ? [
            ...account,
            { href: "/admin/ai", label: "AI Admin", icon: ShieldCheck },
            { href: "/admin/reports", label: "Moderation", icon: Flag },
          ]
        : account,
    },
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5 pb-4">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          aria-label="Memora dashboard"
          className="inline-flex rounded-md"
        >
          <Logo />
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-2 px-3">
        <Link
          href="/notes/new"
          onClick={onNavigate}
          className="touch-target flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent px-2 text-sm font-medium text-on-accent shadow-xs hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" aria-hidden /> Note
        </Link>
        <Link
          href="/decks/new"
          onClick={onNavigate}
          className="touch-target flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2 text-sm font-medium text-ink shadow-xs hover:border-faint"
        >
          <Plus className="h-4 w-4" aria-hidden /> Deck
        </Link>
      </div>

      <nav className="mt-5 flex-1 space-y-4 overflow-y-auto px-3 pb-3" aria-label="Main">
        {groups.map((group) => {
          const labelId = `nav-group-${group.label.toLowerCase()}${onNavigate ? "-drawer" : ""}`;
          return (
            <div key={group.label}>
              <p id={labelId} className="mb-1 px-3 text-xs font-semibold text-muted">
                {group.label}
              </p>
              <ul className="space-y-0.5" aria-labelledby={labelId}>
                {group.items.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    pathname={pathname}
                    dueCount={user.dueCount}
                    onNavigate={onNavigate}
                  />
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-1">
          <Link
            href="/profile"
            onClick={onNavigate}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 hover:bg-sunken"
          >
            <Avatar user={user} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">
                {user.name}
              </p>
              <p className="truncate text-xs text-muted">@{user.username}</p>
            </div>
          </Link>
          <form action={logout}>
            <Tooltip content="Log out">
              <button
                type="submit"
                className="touch-target touch-target-x inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                aria-label="Log out"
              >
                <LogOut className="h-4 w-4" aria-hidden />
              </button>
            </Tooltip>
          </form>
        </div>
      </div>
    </div>
  );
}

export function AppShell({
  user,
  children,
}: {
  user: ShellUser;
  children: ReactNode;
}) {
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

  const focusMode = /^\/((decks|d)\/[^/]+\/study|review\/session)/.test(
    pathname,
  );

  return (
    <div className="min-h-dvh">
      {/* Study sessions take the whole screen; the session has its own way back. */}
      {!focusMode && (
        <>
          {/* Desktop sidebar */}
          <aside aria-label="Sidebar" data-app-chrome className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-sunken/60 lg:block">
            <SidebarContent user={user} />
          </aside>

          {/* Mobile top bar */}
          <header data-app-chrome className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas px-4 lg:hidden">
            <Link href="/dashboard" aria-label="Memora dashboard">
              <Logo />
            </Link>
            <button
              onClick={() => setOpen(true)}
              className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-ink hover:bg-sunken"
              aria-label="Open navigation"
              aria-expanded={open}
              aria-controls="mobile-nav"
            >
              <Menu className="h-5 w-5" aria-hidden />
            </button>
          </header>

          {/* Mobile drawer */}
          <div
            data-app-chrome
            className={cn(
              "fixed inset-0 z-40 lg:hidden",
              open ? "" : "pointer-events-none",
            )}
            aria-hidden={!open}
          >
            <div
              className={cn(
                "absolute inset-0 bg-scrim transition-opacity duration-200",
                open ? "opacity-100" : "opacity-0",
              )}
              onClick={() => setOpen(false)}
            />
            <aside
              id="mobile-nav"
              aria-label="Sidebar"
              inert={!open}
              className={cn(
                "absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-canvas shadow-xl transition-transform duration-250 ease-out-soft motion-reduce:transition-none",
                open ? "translate-x-0" : "-translate-x-full",
              )}
            >
              <button
                onClick={() => setOpen(false)}
                className="absolute top-3 right-3 inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                aria-label="Close navigation"
              >
                <X className="h-5 w-5" aria-hidden />
              </button>
              <SidebarContent user={user} onNavigate={() => setOpen(false)} />
            </aside>
          </div>
        </>
      )}

      <main
        id="main"
        tabIndex={-1}
        className={cn("outline-none", !focusMode && "lg:pl-60")}
      >
        <div
          className={cn(
            "mx-auto w-full px-4 py-6 sm:px-6 lg:px-10 lg:py-10",
            focusMode ? "max-w-3xl" : "max-w-6xl 2xl:max-w-7xl min-[120rem]:max-w-[96rem] min-[160rem]:max-w-[112rem]",
          )}
        >
          {user.emailVerified === false && !focusMode && (
            <div data-app-chrome>
              <VerifyEmailBanner email={user.email} />
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
