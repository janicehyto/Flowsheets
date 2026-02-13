-- CreateTable
CREATE TABLE "CustomDocumentType" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "parentType" TEXT,
    "keyIndicators" TEXT NOT NULL,
    "examples" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "extractionSchema" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomDocumentType_code_key" ON "CustomDocumentType"("code");

-- CreateIndex
CREATE INDEX "CustomDocumentType_isActive_idx" ON "CustomDocumentType"("isActive");

-- CreateIndex
CREATE INDEX "CustomDocumentType_parentType_idx" ON "CustomDocumentType"("parentType");

-- CreateIndex
CREATE INDEX "CustomDocumentType_code_idx" ON "CustomDocumentType"("code");
