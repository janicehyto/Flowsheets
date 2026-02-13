-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fileName" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileHash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "processedAt" DATETIME,
    "deletedAt" DATETIME,
    "batchId" TEXT,
    CONSTRAINT "Document_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Classification" (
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "documentId" TEXT NOT NULL,
    CONSTRAINT "Classification_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Extraction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "extractedData" TEXT NOT NULL,
    "fieldConfidence" TEXT,
    "schemaUsed" TEXT,
    "validationResult" TEXT,
    "isValid" BOOLEAN NOT NULL DEFAULT true,
    "modelUsed" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    "processingTimeMs" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "documentId" TEXT NOT NULL,
    CONSTRAINT "Extraction_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExtractionField" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fieldPath" TEXT NOT NULL,
    "fieldValue" TEXT NOT NULL,
    "fieldType" TEXT NOT NULL,
    "confidence" REAL,
    "hasError" BOOLEAN NOT NULL DEFAULT false,
    "extractionId" TEXT NOT NULL,
    CONSTRAINT "ExtractionField_extractionId_fkey" FOREIGN KEY ("extractionId") REFERENCES "Extraction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Batch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "totalItems" INTEGER NOT NULL,
    "completedItems" INTEGER NOT NULL DEFAULT 0,
    "failedItems" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PROCESSING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME
);

-- CreateTable
CREATE TABLE "ProcessingLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "stage" TEXT,
    "status" TEXT NOT NULL,
    "message" TEXT,
    "errorDetails" TEXT,
    "durationMs" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "documentId" TEXT NOT NULL,
    CONSTRAINT "ProcessingLog_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Document_status_idx" ON "Document"("status");

-- CreateIndex
CREATE INDEX "Document_createdAt_idx" ON "Document"("createdAt");

-- CreateIndex
CREATE INDEX "Document_batchId_idx" ON "Document"("batchId");

-- CreateIndex
CREATE INDEX "Document_fileHash_idx" ON "Document"("fileHash");

-- CreateIndex
CREATE UNIQUE INDEX "Classification_documentId_key" ON "Classification"("documentId");

-- CreateIndex
CREATE INDEX "Classification_documentType_idx" ON "Classification"("documentType");

-- CreateIndex
CREATE INDEX "Classification_confidence_idx" ON "Classification"("confidence");

-- CreateIndex
CREATE UNIQUE INDEX "Extraction_documentId_key" ON "Extraction"("documentId");

-- CreateIndex
CREATE INDEX "Extraction_schemaUsed_idx" ON "Extraction"("schemaUsed");

-- CreateIndex
CREATE INDEX "Extraction_isValid_idx" ON "Extraction"("isValid");

-- CreateIndex
CREATE INDEX "ExtractionField_fieldPath_idx" ON "ExtractionField"("fieldPath");

-- CreateIndex
CREATE INDEX "ExtractionField_extractionId_idx" ON "ExtractionField"("extractionId");

-- CreateIndex
CREATE INDEX "Batch_status_idx" ON "Batch"("status");

-- CreateIndex
CREATE INDEX "Batch_createdAt_idx" ON "Batch"("createdAt");

-- CreateIndex
CREATE INDEX "ProcessingLog_documentId_idx" ON "ProcessingLog"("documentId");

-- CreateIndex
CREATE INDEX "ProcessingLog_action_idx" ON "ProcessingLog"("action");

-- CreateIndex
CREATE INDEX "ProcessingLog_createdAt_idx" ON "ProcessingLog"("createdAt");
