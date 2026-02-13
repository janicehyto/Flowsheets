import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { createDocument, findDocumentByHash } from "@/lib/db/documents";
import {
    createBatch,
    getBatchWithDocuments,
    getRecentBatches,
} from "@/lib/db/batches";
import { mapDocumentTypeToString } from "@/lib/db/types";

const MAX_BATCH_SIZE = 20;

// POST /api/batch - Accept files and queue for async processing
export async function POST(req: NextRequest) {
    try {
        const formData = await req.formData();
        const files: File[] = [];
        const ids: string[] = [];

        // Extract files and optional parameters
        const webhookUrl = formData.get("webhookUrl") as string | null;
        const webhookSecret = formData.get("webhookSecret") as string | null;

        for (const [key, value] of formData.entries()) {
            if (key.startsWith("file_") && value instanceof File) {
                files.push(value);
                ids.push(key.replace("file_", ""));
            }
        }

        if (files.length === 0) {
            return NextResponse.json(
                { error: "No files uploaded" },
                { status: 400 }
            );
        }

        if (files.length > MAX_BATCH_SIZE) {
            return NextResponse.json(
                { error: `Maximum batch size is ${MAX_BATCH_SIZE} files` },
                { status: 400 }
            );
        }

        // Create batch record
        const batch = await createBatch(
            files.length,
            webhookUrl || undefined,
            webhookSecret || undefined
        );

        // Create document records for each file
        const documentRecords: Array<{
            clientId: string;
            documentId: string;
            fileName: string;
            deduplicated: boolean;
        }> = [];

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const clientId = ids[i];

            // Convert file to base64 and compute hash
            const buffer = await file.arrayBuffer();
            const base64Data = Buffer.from(buffer).toString("base64");
            const fileHash = createHash("sha256")
                .update(Buffer.from(buffer))
                .digest("hex");

            // Check for existing document with same hash
            const existing = await findDocumentByHash(fileHash);
            if (existing?.classification && existing?.extraction) {
                // Document already processed - mark as deduplicated
                documentRecords.push({
                    clientId,
                    documentId: existing.id,
                    fileName: file.name,
                    deduplicated: true,
                });
                continue;
            }

            // Create new document record with file data for async processing
            const doc = await createDocument({
                fileName: file.name,
                fileSize: file.size,
                mimeType: file.type || "application/pdf",
                fileHash,
                batchId: batch.id,
                fileData: base64Data, // Store for async processing
            });

            documentRecords.push({
                clientId,
                documentId: doc.id,
                fileName: file.name,
                deduplicated: false,
            });
        }

        // Trigger background processing (fire and forget)
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL ||
            (req.headers.get("host") ? `http://${req.headers.get("host")}` : "http://localhost:3000");

        fetch(`${baseUrl}/api/batch/process`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ batchId: batch.id }),
        }).catch((err) => console.error("Background processing trigger failed:", err));

        // Return immediately with batch ID
        const deduplicatedCount = documentRecords.filter((d) => d.deduplicated).length;

        return NextResponse.json(
            {
                batchId: batch.id,
                status: "PROCESSING",
                totalItems: files.length,
                newItems: files.length - deduplicatedCount,
                deduplicatedItems: deduplicatedCount,
                documents: documentRecords,
                message: "Batch accepted. Use GET /api/batch?batchId=... to check status.",
                ...(webhookUrl && { webhookConfigured: true }),
            },
            { status: 202 } // Accepted
        );
    } catch (error) {
        console.error("Batch Processing Error:", error);
        return NextResponse.json(
            { error: "Failed to accept batch" },
            { status: 500 }
        );
    }
}

// GET /api/batch - Check batch status or list recent batches
export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const batchId = searchParams.get("batchId");

    try {
        // If no batchId, return recent batches
        if (!batchId) {
            const limit = parseInt(searchParams.get("limit") || "20");
            const batches = await getRecentBatches(limit);

            return NextResponse.json({
                batches: batches.map((b) => ({
                    batchId: b.id,
                    status: b.status,
                    totalItems: b.totalItems,
                    completedItems: b.completedItems,
                    failedItems: b.failedItems,
                    documentCount: b._count.documents,
                    createdAt: b.createdAt,
                    completedAt: b.completedAt,
                })),
            });
        }

        // Get specific batch with documents
        const batch = await getBatchWithDocuments(batchId);

        if (!batch) {
            return NextResponse.json(
                { error: "Batch not found" },
                { status: 404 }
            );
        }

        return NextResponse.json({
            batchId: batch.id,
            status: batch.status,
            totalItems: batch.totalItems,
            completedItems: batch.completedItems,
            failedItems: batch.failedItems,
            createdAt: batch.createdAt,
            completedAt: batch.completedAt,
            documents: batch.documents.map((doc) => ({
                documentId: doc.id,
                fileName: doc.fileName,
                status: doc.status,
                classification: doc.classification
                    ? {
                          documentType: mapDocumentTypeToString(doc.classification.documentType),
                          subtype: doc.classification.subtype,
                          confidence: doc.classification.confidence,
                          reasoning: doc.classification.reasoning,
                      }
                    : null,
                hasExtraction: !!doc.extraction,
                createdAt: doc.createdAt,
                processedAt: doc.processedAt,
            })),
        });
    } catch (error) {
        console.error("Batch Status Error:", error);
        return NextResponse.json(
            { error: "Failed to get batch status" },
            { status: 500 }
        );
    }
}
