# Cardio (card.io)

A full-stack notes and flashcards app built with Next.js 16 (App Router), Prisma and SQLite.

## Getting started

Requirements: Node.js 20.9 or newer (22 LTS recommended) and npm.

```bash
npm install
cp .env.example .env        # DATABASE_URL="file:./dev.db"
npm run setup               # applies migrations and generates the Prisma client
npm run dev                 # http://localhost:3000
```

Open http://localhost:3000, create an account, and you're in. There is no demo data: everything you see is what you create.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build (standalone server in `.next/standalone`) |
| `npm start` | Runs the production build (`node .next/standalone/server.js`). Needs an absolute `DATABASE_URL`, e.g. `DATABASE_URL="file:$PWD/prisma/dev.db" npm start` |
| `npm test` | Unit tests (Vitest): spaced repetition, validation, rate limiting, uploads, AI output cleaning, redirects |
| `npm run check` | Typecheck + lint + tests |
| `npm run db:migrate` | Create/apply a migration in development |
| `npm run db:deploy` | Apply pending migrations (production; never resets data) |
| `npm run db:backup` | Online SQLite backup to `./backups` |

To deploy to a server with HTTPS, see **[DEPLOYMENT.md](DEPLOYMENT.md)**.

**AI features** need Claude API credentials on the server. For local development, sign in once with the `ant` CLI (`ant auth login`), which the SDK picks up automatically. On a server, set `ANTHROPIC_API_KEY` in the environment instead (create the key in the Claude Console). Without credentials, everything else works and the AI buttons show "AI features aren't set up on this server yet".

## Phase 1: core learning

| Area | Details |
| --- | --- |
| Auth | Register, log in, log out, profile and password editing. Passwords are hashed with bcrypt. Sessions are random tokens stored hashed in the DB, sent as an httpOnly, SameSite=Lax cookie. The cookie is renewed for 30 days on each page load, and the DB session is extended as it nears expiry. |
| Protected routes | `src/proxy.ts` redirects requests that have no session cookie. Every page and server action also calls `requireUser()` and filters queries by `userId`, so users can only see and change their own data. |
| Dashboard | Note, deck and card totals, cards reviewed, accuracy, day streak, minutes studied, a 7-day activity chart, recent notes, recently studied decks, and quick actions. |
| Notes | Title, description, subject, tags and a Markdown body. The editor has write, preview and split modes and a formatting toolbar. Edits autosave to the DB (debounced, and ⌘/Ctrl+S saves immediately). New notes stay drafts until you save them. Notes are grouped and filtered by subject, with search and tag filters. |
| Flashcards | Decks have a title, description and subject. Cards can be added, edited, duplicated, deleted and reordered (arrows or drag). |
| Study mode | One card at a time with a 3D flip, previous/next, a card counter, a progress bar, shuffle and restart. You mark each card "Know it" or "Need practice", and a completion summary lets you practise the missed cards. Results are saved as `StudySession` and `CardResult` rows. Keyboard: Space flips, ←/→ navigate; rating keys are listed under Phase 3. |

## Phase 2: community and sharing

| Area | Details |
| --- | --- |
| Publishing | Notes and decks are **Private** by default. Owners switch them to **Public** from the note or deck page, or from Profile → Manage your materials. Drafts and empty decks can't be published. `publishedAt` is set the first time an item is published. |
| Public pages | `/n/[id]` (note) and `/d/[id]` (deck) work without logging in and can be shared as plain URLs. They show the author's avatar and username, the published and updated dates, and like, save and view counts. Private items return 404 to everyone except their owner. |
| Explore | `/explore` searches public notes and decks (title, description, subject, tags, note body, card text). Filters: type, subject, category and tag. Sorts: recently published, most popular (views), most liked, most saved. Signed-in users see "Recommended for you" (matches the subjects, categories and tags they use), and everyone sees "Trending this week" (likes, saves and views from the last 7 days). |
| Interactions | Likes, bookmarks (Saved Materials), views and reports are stored as DB rows. Views count once per viewer per item per day (user id, or a hash of IP + user agent), and owners' own views don't count. Reports store a reason and optional details, one per user per item. There's no moderation UI yet: reports go to the `Report` table with status `OPEN`. |
| Public decks | Anyone can preview a public deck. Signed-in users can study it, which saves the session to *their own* stats and never touches the deck or its owner's `lastStudiedAt`. "Copy to my decks" makes a private copy with attribution (`sourceDeck`, `sourceAuthor`, plus title and author snapshots that survive deletion of the original). |
| Profiles | `/u/[username]` shows the avatar, bio, join date, contribution stats (public notes and decks, likes, saves, views, copies) and the user's public materials. `/profile` is your own management view. `/settings` has the profile picture (resized in the browser, served from `/avatars/[userId]`), name, username, bio, email and password. |
| Navigation | Dashboard · My Notes · My Flashcards · Review · AI Studio · Analytics · Explore · Saved Materials · Profile · Settings |

## Phase 3: AI and advanced learning

| Area | Details |
| --- | --- |
| AI integration | All Claude calls run on the server in `src/lib/ai.ts` (`server-only`) through server actions in `src/actions/ai.ts`. The key is read from the server environment and never reaches the browser. Model: `claude-opus-5-5` at `effort: "medium"`, with structured JSON output (zod schemas) and server-side refusal fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). Each attempt times out after 300 s, with one retry. Every request allows up to 16,000 output tokens, because thinking is always on for this model. SDK errors are mapped to clear messages (not configured, busy, timed out, declined, too long). |
| Responsible use | AI output is only ever a preview. Nothing is saved until you approve it, and nothing is published automatically: new decks are private, and adding cards to a deck that's already public needs an explicit confirmation. Source notes and files are never modified; summaries are stored separately (`NoteSummary`). Source text is reloaded on the server with an access check (your own notes, or public ones), wrapped in `<source_material>` tags, and the model is told to treat it as material, not instructions. |
| Flashcard generation | From your notes, public community notes, uploaded files or saved summaries (`/ai/generate?source=…`). Choose 5–30 cards and Easy, Medium or Hard. In the preview you can edit, remove, regenerate or add individual cards, or generate more. Before saving, cards are validated (lengths, no empty or self-answering cards, duplicates removed, including questions already in the target deck). Save to a new or an existing deck; AI cards are tagged and marked `aiGenerated`. If the model returns fewer cards than requested, the preview says so. |
| Summaries | `/ai/summarize?source=…` gives a concise Markdown summary, key points and key terms with definitions. You can edit it before saving and turn saved summaries into flashcards. |
| Uploads | PDF and TXT up to 10 MB (PDFs up to 300 pages), sent to the `/api/documents` route handler. Files are checked by content, not just name: `%PDF-` magic bytes, strict UTF-8 with no NUL bytes for TXT. Text is extracted with `unpdf` page by page (TXT is split into ~4,000-character sections) and only the text is stored. Scanned, encrypted, damaged or oversized files get a specific error. Shows upload progress, then a processing state, then a preview of the extracted text. |
| Limits | Each request can send up to 60,000 characters of source text. Longer documents are processed by page range, never silently truncated. Each user gets 20 AI requests per hour and 100 per day, with at most 2 at once, counted in `AiUsage` together with token usage. Uploads: 20 per hour, 50 files kept. |
| Spaced repetition | An SM-2 variant (`src/lib/srs.ts`) with four confidence ratings: Not at all, Shaky, Fairly sure, Confident. Every rating updates a per-user `CardSchedule` (ease, interval, repetitions, lapses, due date) and adds a `ReviewLog` row. The **Review** section (`/review`) lists due cards hardest first (lapses, low ease, miss rate, overdue), followed by up to 20 new cards, plus a 7-day forecast and due counts per deck. Studying someone else's public deck only ever writes to your own schedule. If the owner deletes a card, your schedule for it goes too, but your review history rows are kept. |
| Study modes | Flashcard (deck order), Randomized (shuffled), Review (due cards) and Difficult cards (missed or low-confidence cards, including "Need practice" marks from before Phase 3). After each card you pick a confidence level grouped under **Need practice** or **Know it**. Keys: 1–4 for confidence, P/K for need practice/know it. (This changed from Phase 1, where 1 meant "Know it" and 2 meant "Need practice".) Each session ends with a summary of correct and incorrect answers and the confidence breakdown, recorded with its mode. |
| Analytics | `/analytics` shows total sessions, cards reviewed, correct vs incorrect, daily (14 days) and weekly (8 weeks) activity, current and longest streak, progress by deck and by subject (sessions from deleted decks are grouped separately), confidence ratings, a review forecast, accuracy by study mode, and recommendations based on your performance. |

Rough AI cost with Claude Opus 5.5 ($4 / $20 per million input / output tokens): a typical note costs a few cents per generation or summary. The worst case per request is about $0.06 of input (60,000 characters) plus up to $0.32 of output (the 16,000-token cap, thinking included), so under $0.40. Token usage for every request is recorded in `AiUsage`.

## Structure

```
prisma/schema.prisma      User, Session, Note, Tag, NoteTag, Deck, DeckTag, Card, StudySession, CardResult,
                          NoteLike, DeckLike, NoteSave, DeckSave, NoteView, DeckView, Report,
                          CardSchedule, ReviewLog, Document, NoteSummary, AiUsage
src/proxy.ts              per-request CSP nonce + optimistic auth redirect
src/instrumentation.ts    startup config checks, SQLite WAL, structured error logging
src/lib/                  db client, auth/session, zod validation, rate limiting, logger, queries
src/actions/              server actions (auth, profile, notes, decks/study, community)
src/app/(auth)/           login, register
src/app/(app)/            signed-in only: dashboard, notes, decks, review, ai, analytics, saved, profile, settings
src/app/api/documents/    PDF/TXT upload and text extraction
src/app/api/health/       health check (GET → {"status":"ok"}) for uptime monitors
src/app/(community)/      public: explore, /n/[id], /d/[id], /d/[id]/study, /u/[username]
src/app/avatars/          profile picture route
src/components/           ui primitives, shell, notes, decks, study, ai, charts
tests/                    Vitest unit tests
Dockerfile, docker-compose.yml, deploy/Caddyfile, scripts/   deployment (see DEPLOYMENT.md)
```

Deleting a user cascades to their sessions, notes, decks, cards and study history.

## Phase 4: production readiness

| Area | What's in place |
| --- | --- |
| Security headers | Per-request nonce Content-Security-Policy (`strict-dynamic`, no inline scripts, `frame-ancestors 'none'`), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, COOP. No `X-Powered-By`. HSTS is set by Caddy. |
| Sessions | Random 256-bit tokens, stored only as SHA-256 hashes; `HttpOnly`, `SameSite=Lax`, `Secure` in production; 30-day sliding expiry. Changing your password signs out every other device. Expired sessions are pruned at login. |
| Rate limiting | Sign-in: 8 attempts per account and 40 per IP per 15 min (same message whether or not the account exists). Sign-up: 10 per IP per hour. Also limits on password changes, profile and avatar updates, saves, likes/bookmarks, reports, deck copies, visibility changes, study ratings, Explore paging, AI (20/hour, 100/day, 2 at once) and uploads (20/hour). |
| Validation | Every server action and route validates input with zod on the server (lengths, enums, id sizes). Redirect targets after login are checked against open-redirect tricks. Uploads are checked by content (magic bytes, UTF-8), not by name, and cross-site uploads are rejected. |
| Authorization | Every page and action re-checks the session and ownership; the proxy redirect is only a convenience. Private notes and decks return "Not found" to everyone but the owner. |
| Database | Indexes for every foreign key that is filtered or cascaded on; feeds and note lists no longer load full note bodies (a stored `excerpt` column); SQLite runs in WAL mode. |
| Explore | "Load more" appends the next page without reloading; the URL keeps the page so results are shareable, and it still works without JavaScript. |
| Errors and logging | One JSON line per event on stdout/stderr (`server.start`, `request.error`, `auth.login_rate_limited`, `ai.*`, `upload.failed`, …), never containing note text, emails or passwords. Error pages show a reference digest that matches the log line. |
| UI | Consistent focus ring, skip link, page-shaped loading skeletons, smoother card flip, reduced-motion support throughout. |
