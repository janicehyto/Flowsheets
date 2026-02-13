import { NextRequest, NextResponse } from "next/server";
import { getDocumentById } from "@/lib/db/documents";
import {
    mapDocumentTypeToString,
    mapStatusToString,
} from "@/lib/db/types";
import type { ExtractionField, ProcessingLog } from "@/generated/prisma/client";

// GET /api/documents/[id] - Get single document with all relations
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    if (!id) {
        return NextResponse.json(
            { error: "Document ID required" },
            { status: 400 }
        );
    }

    try {
        const doc = await getDocumentById(id);

        if (!doc) {
            return NextResponse.json(
                { error: "Document not found" },
                { status: 404 }
            );
        }

        // Transform to frontend-friendly format
        const response = {
            id: doc.id,
            fileName: doc.fileName,
            fileSize: doc.fileSize,
            mimeType: doc.mimeType,
            fileHash: doc.fileHash,
            status: mapStatusToString(doc.status),
            createdAt: doc.createdAt.toISOString(),
            updatedAt: doc.updatedAt.toISOString(),
            processedAt: doc.processedAt?.toISOString() || null,
            deletedAt: doc.deletedAt?.toISOString() || null,
            batchId: doc.batchId,
            classification: doc.classification
                ? {
                      id: doc.classification.id,
                      documentType: mapDocumentTypeToString(doc.classification.documentType),
                      subtype: doc.classification.subtype,
                      confidence: doc.classification.confidence,
                      reasoning: doc.classification.reasoning,
                      wasOverridden: doc.classification.wasOverridden,
                      originalType: doc.classification.originalType
                          ? mapDocumentTypeToString(doc.classification.originalType)
                          : null,
                      overriddenAt: doc.classification.overriddenAt?.toISOString() || null,
                      modelUsed: doc.classification.modelUsed,
                      processingTimeMs: doc.classification.processingTimeMs,
                      createdAt: doc.classification.createdAt.toISOString(),
                  }
                : null,
            extraction: doc.extraction
                ? {
                      id: doc.extraction.id,
                      extractedData: JSON.parse(doc.extraction.extractedData),
                      fieldConfidence: doc.extraction.fieldConfidence
                          ? JSON.parse(doc.extraction.fieldConfidence)
                          : null,
                      schemaUsed: doc.extraction.schemaUsed,
                      validationResult: doc.extraction.validationResult
                          ? JSON.parse(doc.extraction.validationResult)
                          : null,
                      isValid: doc.extraction.isValid,
                      modelUsed: doc.extraction.modelUsed,
                      processingTimeMs: doc.extraction.processingTimeMs,
                      createdAt: doc.extraction.createdAt.toISOString(),
                      extractedFields: doc.extraction.extractedFields.map((f: ExtractionField) => ({
                          fieldPath: f.fieldPath,
                          fieldValue: f.fieldValue,
                          fieldType: f.fieldType,
                          confidence: f.confidence,
                          hasError: f.hasError,
                      })),
                  }
                : null,
            processingLogs: doc.processingLogs.map((log: ProcessingLog) => ({
                id: log.id,
                action: log.action,
                stage: log.stage,
                status: log.status,
                message: log.message,
                errorDetails: log.errorDetails ? JSON.parse(log.errorDetails) : null,
                durationMs: log.durationMs,
                createdAt: log.createdAt.toISOString(),
            })),
            batch: doc.batch
                ? {
                      id: doc.batch.id,
                      status: doc.batch.status,
                      totalItems: doc.batch.totalItems,
                      completedItems: doc.batch.completedItems,
                      failedItems: doc.batch.failedItems,
                  }
                : null,
        };

        return NextResponse.json(response);
    } catch (error) {
        console.error("Error fetching document:", error);
        return NextResponse.json(
            { error: "Failed to fetch document" },
            { status: 500 }
        );
    }
}
