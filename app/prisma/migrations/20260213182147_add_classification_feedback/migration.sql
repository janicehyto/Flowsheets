-- CreateTable
CREATE TABLE "ClassificationFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "feedbackType" TEXT NOT NULL,
    "correctType" TEXT,
    "correctSubtype" TEXT,
    "accuracyRating" INTEGER,
    "notes" TEXT,
    "originalType" TEXT NOT NULL,
    "originalSubtype" TEXT,
    "originalConfidence" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "classificationId" TEXT NOT NULL,
    CONSTRAINT "ClassificationFeedback_classificationId_fkey" FOREIGN KEY ("classificationId") REFERENCES "Classification" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ClassificationFeedback_feedbackType_idx" ON "ClassificationFeedback"("feedbackType");

-- CreateIndex
CREATE INDEX "ClassificationFeedback_originalType_idx" ON "ClassificationFeedback"("originalType");

-- CreateIndex
CREATE INDEX "ClassificationFeedback_correctType_idx" ON "ClassificationFeedback"("correctType");

-- CreateIndex
CREATE INDEX "ClassificationFeedback_createdAt_idx" ON "ClassificationFeedback"("createdAt");
