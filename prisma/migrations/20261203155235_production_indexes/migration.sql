-- CreateIndex
CREATE INDEX "CardSchedule_cardId_idx" ON "CardSchedule"("cardId");

-- CreateIndex
CREATE INDEX "Deck_sourceDeckId_idx" ON "Deck"("sourceDeckId");

-- CreateIndex
CREATE INDEX "Deck_sourceAuthorId_idx" ON "Deck"("sourceAuthorId");

-- CreateIndex
CREATE INDEX "NoteSummary_documentId_idx" ON "NoteSummary"("documentId");

-- CreateIndex
CREATE INDEX "Report_noteId_idx" ON "Report"("noteId");

-- CreateIndex
CREATE INDEX "Report_deckId_idx" ON "Report"("deckId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");
