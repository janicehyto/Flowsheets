-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Classification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentType" TEXT NOT NULL,
    "subtype" TEXT,
    "confidence" REAL NOT NULL,
    "reasoning" TEXT NOT NULL,
    "wasOverridden" BOOLEAN NOT NULL DEFAULT false,
    "originalType" TEXT,
    "overriddenAt" DATETIME,
    "modelUsed" TEXT NOT NULL DEFAULT 'gemini-2.5-flash-lite',
    "processingTimeMs" INTEGER,
    "pagesAnalyzed" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "documentId" TEXT NOT NULL,
    CONSTRAINT "Classification_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Classification" ("confidence", "createdAt", "documentId", "documentType", "id", "modelUsed", "originalType", "overriddenAt", "processingTimeMs", "reasoning", "subtype", "updatedAt", "wasOverridden") SELECT "confidence", "createdAt", "documentId", "documentType", "id", "modelUsed", "originalType", "overriddenAt", "processingTimeMs", "reasoning", "subtype", "updatedAt", "wasOverridden" FROM "Classification";
DROP TABLE "Classification";
ALTER TABLE "new_Classification" RENAME TO "Classification";
CREATE UNIQUE INDEX "Classification_documentId_key" ON "Classification"("documentId");
CREATE INDEX "Classification_documentType_idx" ON "Classification"("documentType");
CREATE INDEX "Classification_confidence_idx" ON "Classification"("confidence");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
