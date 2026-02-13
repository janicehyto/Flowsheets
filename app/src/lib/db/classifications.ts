// Classification operations
import prisma from "./index";
import {
  CreateClassificationInput,
  OverrideClassificationInput,
  DocumentStatus,
  LogAction,
  LogStatus,
  ProcessingStage,
} from "./types";
import type { Classification } from "../../generated/prisma/client";

// Create classification for a document
export async function createClassification(
  input: CreateClassificationInput
): Promise<Classification> {
  const startTime = Date.now();

  // Log start
  await prisma.processingLog.create({
    data: {
      documentId: input.documentId,
      action: LogAction.CLASSIFY,
      stage: ProcessingStage.CLASSIFICATION,
      status: LogStatus.STARTED,
    },
  });

  try {
    const classification = await prisma.classification.create({
      data: {
        documentId: input.documentId,
        documentType: input.documentType,
        subtype: input.subtype,
        confidence: input.confidence,
        reasoning: input.reasoning,
        modelUsed: input.modelUsed || "gemini-2.5-flash-lite",
        processingTimeMs: input.processingTimeMs || Date.now() - startTime,
        pagesAnalyzed: input.pagesAnalyzed || 1,
      },
    });

    // Update document status based on confidence
    const newStatus =
      input.confidence > 0.7
        ? DocumentStatus.EXTRACTING
        : DocumentStatus.REVIEW;

    await prisma.document.update({
      where: { id: input.documentId },
      data: { status: newStatus },
    });

    // Log success
    await prisma.processingLog.create({
      data: {
        documentId: input.documentId,
        action: LogAction.CLASSIFY,
        stage: ProcessingStage.CLASSIFICATION,
        status: LogStatus.SUCCESS,
        durationMs: Date.now() - startTime,
        message: `Classified as ${input.documentType} with ${Math.round(input.confidence * 100)}% confidence`,
      },
    });

    return classification;
  } catch (error) {
    // Log failure
    await prisma.processingLog.create({
      data: {
        documentId: input.documentId,
        action: LogAction.CLASSIFY,
        stage: ProcessingStage.CLASSIFICATION,
        status: LogStatus.FAILURE,
        durationMs: Date.now() - startTime,
        errorDetails: JSON.stringify({ error: String(error) }),
      },
    });

    await prisma.document.update({
      where: { id: input.documentId },
      data: { status: DocumentStatus.ERROR },
    });

    throw error;
  }
}

// Override classification (manual correction)
export async function overrideClassification(
  input: OverrideClassificationInput
): Promise<Classification> {
  const existing = await prisma.classification.findUnique({
    where: { documentId: input.documentId },
  });

  if (!existing) {
    throw new Error("Classification not found for document");
  }

  const updated = await prisma.classification.update({
    where: { documentId: input.documentId },
    data: {
      documentType: input.newType,
      subtype: input.newSubtype,
      wasOverridden: true,
      originalType: existing.wasOverridden
        ? existing.originalType
        : existing.documentType,
      overriddenAt: new Date(),
    },
  });

  // Log the override
  await prisma.processingLog.create({
    data: {
      documentId: input.documentId,
      action: LogAction.OVERRIDE,
      stage: ProcessingStage.CLASSIFICATION,
      status: LogStatus.SUCCESS,
      message: `Classification overridden from ${existing.documentType} to ${input.newType}`,
    },
  });

  // Update document status to trigger re-extraction
  await prisma.document.update({
    where: { id: input.documentId },
    data: { status: DocumentStatus.EXTRACTING },
  });

  // Delete existing extraction (will be re-extracted)
  await prisma.extraction.deleteMany({
    where: { documentId: input.documentId },
  });

  return updated;
}

// Get classifications by document type
export async function getClassificationsByType(
  documentType: string,
  limit = 100
) {
  return prisma.classification.findMany({
    where: { documentType: documentType as never },
    include: { document: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// Get low-confidence classifications for review queue
export async function getLowConfidenceClassifications(
  threshold = 0.7,
  limit = 50
) {
  return prisma.classification.findMany({
    where: {
      confidence: { lte: threshold },
      document: { deletedAt: null },
    },
    include: { document: true },
    orderBy: { confidence: "asc" },
    take: limit,
  });
}
