"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { buttonClass } from "./button";
import { placeFallback } from "./anchor";

/**
 * A dropdown menu of actions or links: one Tab stop, arrow keys inside, Escape to close.
 *
 * Built on a native `popover="auto"`, so the browser handles the top layer, light dismiss
 * (click outside, Escape) and returning focus to the trigger. Positioned with CSS anchor
 * positioning (globals.css, `.menu-popover`), with a script fallback where that is missing.
 * The arrow-key handling below is the pattern from the WAI-ARIA menu button; when native
 * `focusgroup` is widely supported it can replace it.
 *
 *   <Menu label="More actions" icon={<MoreHorizontal />}>
 *     <MenuItem icon={<Copy />} onSelect={copy}>Copy link</MenuItem>
 *     <MenuSeparator />
 *     <MenuItem tone="danger" onSelect={confirmDelete.open}>Delete</MenuItem>
 *   </Menu>
 */

type MenuContext = { close: () => void };
const Ctx = createContext<MenuContext | null>(null);

const ITEMS = '[role="menuitem"]:not([aria-disabled="true"])';

/** CSS anchor names must be dashed idents, and React's ids contain characters that aren't allowed. */
export function anchorName(id: string, prefix: string) {
  return `--${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

export function Menu({
  label,
  icon,
  children,
  align = "start",
  variant = "secondary",
  size = "md",
  showLabel = !icon,
  triggerClassName,
}: {
  /** The trigger's text, and the menu's accessible name. */
  label: string;
  icon?: ReactNode;
  children: ReactNode;
  /** Which edge of the trigger the menu lines up with. Use "end" for triggers near the right edge. */
  align?: "start" | "end";
  variant?: "secondary" | "ghost";
  size?: "sm" | "md";
  /** Icon-only triggers keep the label as their accessible name. */
  showLabel?: boolean;
  triggerClassName?: string;
}) {
  const id = useId();
  const triggerId = `${id}-trigger`;
  const menuId = `${id}-menu`;
  const name = anchorName(id, "menu");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // Only keyboard opens move focus into the menu; a pointer open leaves it on the trigger.
  const enterOnOpen = useRef<"first" | "last" | null>(null);

  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const onToggle = (e: Event) => {
      const isOpen = (e as ToggleEvent).newState === "open";
      setOpen(isOpen);
      if (!isOpen) return;
      if (triggerRef.current) placeFallback(menu, triggerRef.current, { align });
      const which = enterOnOpen.current;
      enterOnOpen.current = null;
      if (which) {
        const list = items();
        (which === "first" ? list[0] : list.at(-1))?.focus({ preventScroll: true });
      }
    };
    menu.addEventListener("toggle", onToggle);
    return () => menu.removeEventListener("toggle", onToggle);
  }, [align]);

  const close = useCallback(() => {
    menuRef.current?.hidePopover();
  }, []);

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const which = e.key === "ArrowDown" ? "first" : "last";
    if (open) {
      const list = items();
      (which === "first" ? list[0] : list.at(-1))?.focus();
    } else {
      enterOnOpen.current = which;
      triggerRef.current?.click(); // the popovertarget invoker is the one way the menu opens
    }
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const current = list.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = (current + 1) % list.length;
    else if (e.key === "ArrowUp") next = (current - 1 + list.length) % list.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = list.length - 1;
    else if (e.key === "Tab") close(); // leave the menu; focus continues from the trigger
    if (next !== null) {
      e.preventDefault();
      list[next]?.focus({ preventScroll: true });
    }
  }

  return (
    <Ctx.Provider value={{ close }}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        popoverTarget={menuId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={showLabel ? undefined : label}
        onPointerDown={() => (enterOnOpen.current = null)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") enterOnOpen.current = "first";
          onTriggerKeyDown(e);
        }}
        className={cn(
          buttonClass({ variant, size: showLabel ? size : size === "sm" ? "sm" : "icon", className: triggerClassName }),
          !showLabel && size === "sm" && "w-8 px-0",
          "aria-expanded:bg-sunken",
        )}
        style={{ anchorName: name } as CSSProperties}
      >
        {icon && <span className="[&_svg]:h-4 [&_svg]:w-4" aria-hidden>{icon}</span>}
        {showLabel && label}
      </button>
      <div
        ref={menuRef}
        id={menuId}
        popover="auto"
        data-align={align}
        className="menu-popover overlay"
        style={{ positionAnchor: name } as CSSProperties}
      >
        <div role="menu" aria-labelledby={triggerId} onKeyDown={onMenuKeyDown} className="flex flex-col">
          {children}
        </div>
      </div>
    </Ctx.Provider>
  );
}

const itemClass = (tone: "default" | "danger") =>
  cn(
    "touch-target flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm whitespace-nowrap outline-none select-none",
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
    "aria-disabled:pointer-events-none aria-disabled:opacity-50",
    tone === "danger" ? "text-danger hover:bg-danger-soft focus:bg-danger-soft" : "text-ink hover:bg-sunken focus:bg-sunken",
  );

function ItemIcon({ icon }: { icon?: ReactNode }) {
  // A fixed slot, so labels line up whether or not an item has an icon.
  return (
    <span className="flex w-4 shrink-0 justify-center text-muted [&_svg]:h-4 [&_svg]:w-4" aria-hidden>
      {icon}
    </span>
  );
}

/** Hover moves focus, so the pointer and the keyboard always agree on the current item. */
function focusOnHover(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType === "mouse") e.currentTarget.focus({ preventScroll: true });
}

export function MenuItem({
  children,
  icon,
  hint,
  onSelect,
  tone = "default",
  disabled,
}: {
  children: ReactNode;
  icon?: ReactNode;
  /** Trailing text, such as a keyboard shortcut. Hidden from screen readers. */
  hint?: string;
  onSelect: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
}) {
  const menu = useContext(Ctx);
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled || undefined}
      onPointerMove={focusOnHover}
      onClick={() => {
        if (disabled) return;
        // Close first: focus returns to the trigger, so a dialog opened by onSelect returns there too.
        menu?.close();
        onSelect();
      }}
      className={itemClass(tone)}
    >
      <ItemIcon icon={icon} />
      <span className="flex-1">{children}</span>
      {hint && <span className="ml-6 text-xs text-muted" aria-hidden>{hint}</span>}
    </button>
  );
}

export function MenuLink({ children, icon, ...rest }: ComponentProps<typeof Link> & { icon?: ReactNode }) {
  const menu = useContext(Ctx);
  return (
    <Link
      role="menuitem"
      tabIndex={-1}
      onPointerMove={focusOnHover}
      {...rest}
      onClick={(e) => {
        rest.onClick?.(e);
        menu?.close();
      }}
      className={itemClass("default")}
    >
      <ItemIcon icon={icon} />
      <span className="flex-1">{children}</span>
    </Link>
  );
}

export function MenuSeparator() {
  return <hr className="mx-1 my-1 border-line" />;
}

/** A small heading above a group of items. */
export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted" role="presentation">
      {children}
    </div>
  );
}
