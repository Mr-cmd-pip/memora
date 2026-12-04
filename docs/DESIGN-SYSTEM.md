# Card.io design system

Phase 2 of the plan in [AUDIT-2026-12.md](AUDIT-2026-12.md). This is the written guide. The live
version, which every component renders into, is at **`/design-system`**. It is open in development
and to admins in production, and it is not indexed.

## Identity

**The index card and the ballpoint.** Card.io is a study tool, so it should feel like a good
desk: quiet, legible and tidy. It should not look like a dashboard or a landing-page template.
There is one signature element, the index card: a red rule under the header and blue ruled lines
spaced to the text. It appears on flashcard faces and in the logo, and nowhere else. Everything
around it stays neutral, so a student's attention stays on the card.

Principles:

1. **Content first.** The chrome uses neutral surfaces and one accent colour. Colour carries
   meaning (due, correct, danger), not decoration.
2. **Calm for long sessions.** Use low shadows, no gradients, no glass or blur, and modest
   headings. The dark scheme is a real palette, not an inversion.
3. **One primary action per screen.** Secondary actions go in a "More" menu.
4. **Native first.** Use `<dialog>`, `popover`, radios and links before custom widgets. The browser
   handles focus, Escape and the top layer better than our own code would.
5. **Motion explains, never decorates.** Keep it under 260 ms and limited to opacity and
   translate, and turn it off for reduced-motion users.

Things to avoid: gradients on surfaces, `backdrop-blur`, headings above `text-5xl`, radius above
`2xl` on containers, cards nested in cards, all-caps labels, and dot-separated meta (use
`MetaList`).

## Tokens

All tokens live in `src/app/globals.css` under `@theme`, so every one is also a Tailwind utility
(`bg-surface`, `text-muted`, `border-line`). **Components use semantic tokens only.** No raw hex,
and no `slate-500` or `text-white`.

### Colour

| Role | Tokens |
|---|---|
| Surfaces | `canvas` (the page), `surface` (cards, inputs), `sunken` (wells, chips, hover), `raised` (menus, toasts, dialogs) |
| Text | `ink` (primary), `ink-soft` (secondary), `muted` (meta, descriptions), `faint` (placeholders and input borders only) |
| Lines | `line` (dividers, card borders), `line-strong` (control borders, emphasis) |
| Brand | `accent`, `accent-hover`, `accent-soft`, `on-accent`; `margin` and `rule` (index card only); `highlight` and `on-highlight` (due cards) |
| Status | `danger`, `warning`, `success`, each with `-soft` (fill), `-line` (border) and `-ink` (text on soft, for warning and success); `on-danger` |
| Data | `chart-correct`, `chart-incorrect` |
| Other | `scrim` (dialog backdrop), `code` and `on-code`, `shimmer` |

Each colour is defined with `light-dark(light, dark)`. Tailwind's compiler turns that into
fallback variables, so browsers without `light-dark()` still get both schemes.

**Contrast is tested, not assumed.** `npm run check:contrast` (part of `npm run check`) checks
every text pair at 4.5:1 and every UI pair at 3:1, in both schemes. If you add a token, add its
pairs to `scripts/check-contrast.mjs`.

### Light and dark

- The default follows the system (`color-scheme: light dark`).
- **Settings → Appearance** pins Light or Dark. The choice is saved in the `cardio_theme` cookie.
  The root layout renders it as `<meta name="color-scheme">` from `generateViewport`, and
  `globals.css` maps that meta back onto the root `color-scheme`. The right palette therefore
  paints on the first frame, with no inline script and so no change to the CSP. See
  `src/lib/theme.ts`.
- Tokens resolve once, at the root: setting `color-scheme` on a single element does **not** switch
  the tokens inside it, because of the way Tailwind compiles `light-dark()`. For a surface that must
  look the same in both schemes (code blocks, for example), add a dedicated token, as `code` and
  `on-code` do.

### Typography

| Use | Style |
|---|---|
| Landing hero (only) | `font-display text-4xl sm:text-5xl font-bold` |
| Page title (`h1`) | `text-2xl sm:text-3xl font-semibold` (in `PageHeader`) |
| Section (`h2`) | `text-lg` or `text-xl font-semibold` |
| Card title (`h3`) | `text-base font-semibold` |
| Long-form reading | `text-read` (17px, line height 1.75), `.prose-note` for Markdown |
| UI text | `text-base`; `text-sm` for controls and meta; `text-xs` for hints |

Headings use **Bricolage Grotesque** (`font-display`, applied to `h1`–`h3` by default). All other
text uses **Atkinson Hyperlegible Next**, which was designed for legibility, with a fallback
matched to its metrics. Use `tabular-nums` for any number that changes.

### Spacing, radius, elevation and motion

- **Spacing:** Tailwind's 4px scale. Use 2 inside controls, 3–4 between related items, 5–6 inside
  cards, and 8 between page sections. Page gutters are `px-4 sm:px-6 lg:px-10`.
- **Radius:** `lg` (8px) for controls, `xl` (10px) for cards and containers, `2xl` (14px) for
  dialogs and the study card, and `full` for avatars and pills. These steps are tighter than
  Tailwind's defaults, so existing classes became tighter app-wide.
- **Elevation:** `shadow-xs` on cards, `shadow-lg` on menus and toasts, `shadow-2xl` on dialogs.
  Overlays use the `.overlay` class (raised surface + 1px line + shadow) so they still separate
  from the page in dark mode.
- **Motion:** `--motion-fast` (120 ms, hover and menus), `--motion-base` (180 ms, dialogs),
  `--motion-slow` (260 ms, drawers), with the easing `ease-out-soft`. Everything is disabled under
  `prefers-reduced-motion`.

## Components

All components live in `src/components/ui/`.

| Need | Use | Notes |
|---|---|---|
| Action | `Button`, `ButtonLink`, `buttonClass()` | Variants: primary, secondary, ghost, danger, danger-ghost. Sizes: sm, md, lg, icon. `loading` shows a spinner and sets `aria-busy`. |
| Form field | `Field` + `Input` / `Textarea`, `inputClass` | Label above the field, hint or error below. Set `aria-invalid` and `aria-describedby` on error. |
| Form error | `FormError` | A form-level failure, shown above the submit button. |
| One of a few options | `SegmentedControl` | Native radios, so arrow keys work. |
| Switch view within a page | `SegmentedNav` | Links with `aria-current`. |
| Container | `Card`, `PageHeader`, `MetaList`, `StatStrip` / `Stat`, `Badge` | |
| Modal | `Dialog` + `useDialog()` | Native `<dialog>`. Set `dismissible={false}` for forms that hold user input. |
| Confirm a destructive step | `ConfirmButton`, or `ConfirmDialog` when another control opens it | Focus starts on Cancel. |
| Secondary actions | `Menu`, `MenuItem`, `MenuLink`, `MenuSeparator`, `MenuLabel` | Popover with arrow keys, Home and End. Use `align="end"` near the right edge. |
| Name an icon-only control | `Tooltip` | Shows on hover or keyboard focus, and Escape dismisses it. Its content should match the button's `aria-label`. Don't use `title=`. |
| Transient feedback | `useToast()` with `.success` / `.info` / `.warning` / `.error` | One line. Errors are announced assertively. |
| Persistent notice | `Alert` (tones info, success, warning, danger) | Add `live` when it appears in response to an action. |
| Nothing here yet | `EmptyState` | Say what goes here, and give the one action that adds it. |
| Load or save failed | `ErrorState` | Say what failed, and give a way forward. |
| Task finished | `SuccessState` | Confirm it, and point to what's next. |
| Loading | `Skeleton` and the page skeletons in `skeletons.tsx`; `Spinner` inside buttons | Skeletons take the shape of the content. |
| Keyboard hint | `Kbd` | |

Popovers (menus and tooltips) are placed with CSS anchor positioning. In browsers without it,
`anchor.ts` places them from script, so they never end up stranded in the middle of the screen.

## Checklist for new UI

- Use only semantic tokens. Check the page in light and dark (Settings → Appearance, or the
  switch on `/design-system`).
- Give each screen one primary button, with everything else secondary or in a menu.
- Name every icon-only button with `aria-label`, and add a `Tooltip`.
- Design the empty, loading and error states along with the main state.
- Make touch targets at least 40px (`h-10`), and inputs 16px on phones.
- Run `npm run check`, which includes the contrast test.
