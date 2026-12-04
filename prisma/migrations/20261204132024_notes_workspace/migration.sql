-- Written by hand: Prisma's default here rebuilds "Note" (DROP TABLE), which on Turso could cascade-delete
-- tags, likes, saves, views, reports and summaries. Every change below adds in place.

-- CreateTable
CREATE TABLE "Folder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Folder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Folder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Folder" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "Note" ADD COLUMN "folderId" TEXT REFERENCES "Folder" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Note" ADD COLUMN "pinnedAt" DATETIME;
ALTER TABLE "Note" ADD COLUMN "favoritedAt" DATETIME;
ALTER TABLE "Note" ADD COLUMN "deletedAt" DATETIME;

-- CreateIndex
CREATE INDEX "Note_userId_deletedAt_idx" ON "Note"("userId", "deletedAt");
CREATE INDEX "Note_folderId_idx" ON "Note"("folderId");
CREATE INDEX "Folder_userId_parentId_idx" ON "Folder"("userId", "parentId");
