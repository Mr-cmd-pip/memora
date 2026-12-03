-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_StudySession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "deckId" TEXT,
    "deckTitle" TEXT NOT NULL DEFAULT '',
    "totalCards" INTEGER NOT NULL,
    "knownCount" INTEGER NOT NULL,
    "practiceCount" INTEGER NOT NULL,
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "completedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StudySession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudySession_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "Deck" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StudySession" ("completedAt", "deckId", "durationSec", "id", "knownCount", "practiceCount", "totalCards", "userId") SELECT "completedAt", "deckId", "durationSec", "id", "knownCount", "practiceCount", "totalCards", "userId" FROM "StudySession";
DROP TABLE "StudySession";
ALTER TABLE "new_StudySession" RENAME TO "StudySession";
CREATE INDEX "StudySession_userId_completedAt_idx" ON "StudySession"("userId", "completedAt");
CREATE INDEX "StudySession_deckId_idx" ON "StudySession"("deckId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
