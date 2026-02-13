// Extraction operations
import prisma from "./index";
import {
  CreateExtractionInput,
  DocumentStatus,
  LogAction,
  LogStatus,
  ProcessingStage,
} from "./types";
import type { Extraction } from "../../generated/prisma/client";

// Create extraction for a document
export async function createExtraction(
  input: CreateExtractionInput
): Promise<Extraction> {
  const startTime = Date.now();

  // Log start
  await prisma.processingLog.create({
    data: {
      documentId: input.documentId,
      action: LogAction.EXTRACT,
      stage: ProcessingStage.EXTRACTION,
      status: LogStatus.STARTED,
    },
  });

  try {
    const isValid = input.validationResult?.valid ?? true;

    const extraction = await prisma.extraction.create({
      data: {
        documentId: input.documentId,
        extractedData: JSON.stringify(input.extractedData),
        fieldConfidence: input.fieldConfidence
          ? JSON.stringify(input.fieldConfidence)
          : null,
        schemaUsed: input.schemaUsed,
        validationResult: input.validationResult
          ? JSON.stringify(input.validationResult)
          : null,
        isValid,
        modelUsed: input.modelUsed || "gemini-2.5-flash",
        processingTimeMs: input.processingTimeMs || Date.now() - startTime,
      },
    });

    // Create flattened extraction fields for queryability
    if (input.fieldConfidence) {
      const fieldData = flattenExtractionData(
        input.extractedData,
        input.fieldConfidence
      );
      if (fieldData.length > 0) {
        await prisma.extractionField.createMany({
          data: fieldData.map((f) => ({
            extractionId: extraction.id,
            fieldPath: f.path,
            fieldValue: f.value,
            fieldType: f.type,
            confidence: f.confidence,
            hasError: input.validationResult?.errors?.[f.path] !== undefined,
          })),
        });
      }
    }

    // Update document status
    await prisma.document.update({
      where: { id: input.documentId },
      data: {
        status: DocumentStatus.COMPLETED,
        processedAt: new Date(),
      },
    });

    // Log success
    await prisma.processingLog.create({
      data: {
        documentId: input.documentId,
        action: LogAction.EXTRACT,
        stage: ProcessingStage.EXTRACTION,
        status: LogStatus.SUCCESS,
        durationMs: Date.now() - startTime,
        message: `Extracted using schema: ${input.schemaUsed || "default"}`,
      },
    });

    return extraction;
  } catch (error) {
    // Log failure
    await prisma.processingLog.create({
      data: {
        documentId: input.documentId,
        action: LogAction.EXTRACT,
        stage: ProcessingStage.EXTRACTION,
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

// Get extraction with parsed JSON
export async function getExtractionByDocumentId(documentId: string) {
  const extraction = await prisma.extraction.findUnique({
    where: { documentId },
    include: { extractedFields: true },
  });

  if (!extraction) return null;

  return {
    ...extraction,
    extractedData: JSON.parse(extraction.extractedData),
    fieldConfidence: extraction.fieldConfidence
      ? JSON.parse(extraction.fieldConfidence)
      : null,
    validationResult: extraction.validationResult
      ? JSON.parse(extraction.validationResult)
      : null,
  };
}

// Search extractions by field value
export async function searchExtractionsByField(
  fieldPath: string,
  searchValue: string,
  limit = 50
) {
  return prisma.extractionField.findMany({
    where: {
      fieldPath: { contains: fieldPath },
      fieldValue: { contains: searchValue },
    },
    include: {
      extraction: {
        include: {
          document: {
            include: { classification: true },
          },
        },
      },
    },
    take: limit,
  });
}

// Get extractions with validation errors
export async function getInvalidExtractions(limit = 50) {
  return prisma.extraction.findMany({
    where: { isValid: false },
    include: {
      document: {
        include: { classification: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// Helper: Flatten extraction data for indexing
function flattenExtractionData(
  data: Record<string, unknown>,
  confidence: Record<string, number>,
  prefix = ""
): Array<{ path: string; value: string; type: string; confidence?: number }> {
  const result: Array<{
    path: string;
    value: string;
    type: string;
    confidence?: number;
  }> = [];

  for (const [key, value] of Object.entries(data)) {
    if (key.startsWith("_")) continue; // Skip internal fields

    const path = prefix ? `${prefix}.${key}` : key;

    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        const itemPath = `${path}[${index}]`;
        if (typeof item === "object" && item !== null) {
          result.push(
            ...flattenExtractionData(
              item as Record<string, unknown>,
              confidence,
              itemPath
            )
          );
        } else {
          result.push({
            path: itemPath,
            value: String(item),
            type: typeof item,
            confidence: confidence[itemPath],
          });
        }
      });
    } else if (typeof value === "object" && value !== null) {
      result.push(
        ...flattenExtractionData(
          value as Record<string, unknown>,
          confidence,
          path
        )
      );
    } else {
      result.push({
        path,
        value: String(value ?? ""),
        type: typeof value,
        confidence: confidence[path],
      });
    }
  }

  return result;
}
