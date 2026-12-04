-- AlterTable
ALTER TABLE "Report" ADD COLUMN "resolvedAt" DATETIME;

-- CreateTable
CREATE TABLE "NoteRating" (
    "userId" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "noteId"),
    CONSTRAINT "NoteRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "NoteRating_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeckRating" (
    "userId" TEXT NOT NULL,
    "deckId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "deckId"),
    CONSTRAINT "DeckRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeckRating_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable: new columns only (no table rebuild, so existing rows and their cards are never touched)
ALTER TABLE "Deck" ADD COLUMN "ratingCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Deck" ADD COLUMN "ratingSum" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Deck" ADD COLUMN "ratingAvg" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Deck" ADD COLUMN "ratingScore" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Deck" ADD COLUMN "featuredAt" DATETIME;
ALTER TABLE "Deck" ADD COLUMN "removedAt" DATETIME;
ALTER TABLE "Note" ADD COLUMN "ratingCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Note" ADD COLUMN "ratingSum" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Note" ADD COLUMN "ratingAvg" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Note" ADD COLUMN "ratingScore" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Note" ADD COLUMN "featuredAt" DATETIME;
ALTER TABLE "Note" ADD COLUMN "removedAt" DATETIME;

-- CreateIndex
CREATE INDEX "NoteRating_noteId_idx" ON "NoteRating"("noteId");

-- CreateIndex
CREATE INDEX "DeckRating_deckId_idx" ON "DeckRating"("deckId");
