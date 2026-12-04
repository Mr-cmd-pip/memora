import { BookOpenText, Globe, Layers, Link2, Users } from "lucide-react";
import { db } from "@/lib/db";
import { ownNote } from "@/lib/community";
import { ButtonLink } from "@/components/ui/button";
import { pluralize } from "@/lib/utils";

/**
 * Explore before anyone has published anything. Says so plainly: no sample items, no invented
 * activity. Signed-in people see what they could share themselves, counted from their library.
 */
export async function CommunityEmpty({ user }: { user: { id: string; emailVerifiedAt: Date | null } | null }) {
  const [decks, notes] = user
    ? await Promise.all([
        db.deck.count({ where: { userId: user.id, visibility: "PRIVATE", removedAt: null, cards: { some: {} } } }),
        db.note.count({ where: { ...ownNote(user.id), visibility: "PRIVATE", removedAt: null, isDraft: false, title: { not: "" } } }),
      ])
    : [0, 0];

  return (
    <section aria-labelledby="community-empty-h" className="mt-10 rounded-2xl border border-dashed border-line-strong px-5 py-10 sm:px-10">
      <div className="mx-auto max-w-xl text-center">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Users className="h-5 w-5" aria-hidden />
        </span>
        <h2 id="community-empty-h" className="mt-4 text-xl font-semibold tracking-tight text-balance">
          Nothing has been published yet
        </h2>
        <p className="mt-2 text-muted text-pretty">
          When people share notes and flashcard decks publicly, they appear here, searchable by subject, rated by learners and free to
          copy into your own library. Yours could be the first.
        </p>
      </div>

      <ol className="mx-auto mt-8 grid max-w-3xl gap-3 text-sm sm:grid-cols-3">
        {[
          [BookOpenText, "Open a note or deck", "Anything you've written or made from your files."],
          [Globe, "Choose Public", "It's listed here and on your profile, with your name on it."],
          [Link2, "Or choose Unlisted", "Only people you send the link to can open it."],
        ].map(([Icon, title, text], i) => {
          const I = Icon as typeof Globe;
          return (
            <li key={i} className="rounded-xl border border-line bg-surface p-4">
              <p className="flex items-center gap-2 font-medium text-ink">
                <I className="h-4 w-4 text-accent" aria-hidden /> {title as string}
              </p>
              <p className="mt-1 text-muted">{text as string}</p>
            </li>
          );
        })}
      </ol>

      <div className="mx-auto mt-8 flex max-w-xl flex-col items-center gap-3 text-center">
        {user ? (
          <>
            {decks + notes > 0 ? (
              <p className="text-sm text-ink-soft">
                You have {decks > 0 && pluralize(decks, "deck")}
                {decks > 0 && notes > 0 && " and "}
                {notes > 0 && pluralize(notes, "note")} that you could share.
              </p>
            ) : (
              <p className="text-sm text-ink-soft">Create a note or a deck first, then share it from its page.</p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href="/decks">
                <Layers className="h-4 w-4" aria-hidden /> Share a deck
              </ButtonLink>
              <ButtonLink href="/notes" variant="secondary">
                <BookOpenText className="h-4 w-4" aria-hidden /> Share a note
              </ButtonLink>
            </div>
            {!user.emailVerifiedAt && (
              <p className="text-xs text-muted">Sharing needs a confirmed email address. Check your inbox, or send a new link from Settings.</p>
            )}
          </>
        ) : (
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink href="/register">Create a free account</ButtonLink>
            <ButtonLink href="/login?next=/explore" variant="secondary">
              Log in
            </ButtonLink>
          </div>
        )}
      </div>
    </section>
  );
}
