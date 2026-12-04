-- AlterTable
-- Added in place: Prisma's default here rebuilds "User" (DROP TABLE), which on Turso would cascade-delete
-- every user's data if foreign keys stay on inside the batch.
ALTER TABLE "User" ADD COLUMN "dailyGoal" INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE "RecentOpen" (
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("userId", "kind", "itemId"),
    CONSTRAINT "RecentOpen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "RecentOpen_userId_kind_openedAt_idx" ON "RecentOpen"("userId", "kind", "openedAt");
