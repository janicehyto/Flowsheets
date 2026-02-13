import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { getDocumentById, updateDocumentStatus } from "@/lib/db/documents";
import { createClassification } from "@/lib/db/classifications";
import { createExtraction } from "@/lib/db/extractions";
import { createLog } from "@/lib/db/logs";
import {
    getPendingDocumentsForBatch,
    incrementBatchCompleted,
    incrementBatchFailed,
    clearDocumentFileData,
    getBatchWithDocuments,
} from "@/lib/db/batches";
import {
    mapDocumentTypeToEnum,
    DocumentStatus,
    LogAction,
    LogStatus,
    ProcessingStage,
} from "@/lib/db/types";
import {
    getExtractionSchema,
    buildExtractionPrompt,
    validateExtraction,
} from "@/lib/extractionSchemas";

// Initialize Gemini Client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// Rate limiting
const RATE_LIMIT = {
    maxConcurrent: 3,
    delayBetweenCalls: 500,
};

// Classification prompt
const classificationPrompt = `
You are a clinical document classifier. Analyze this document's FIRST PAGE ONLY.

**Document Type Definitions:**

1. **Flowsheet** - Chronological tracking of measurements over time
2. **Clinical Documentation** - Provider's narrative/assessment
3. **Orders** - Instructions for patient care actions
4. **Patient Education** - Information for patient/family

Return JSON:
{
    "documentType": "Flowsheet | Clinical Documentation | Orders | Patient Education | Unknown",
    "subtype": "Specific subtype",
    "confidence": 0.0-1.0,
    "reasoning": "Brief explanation"
}
`;

// Default extraction prompts
const defaultExtractionPrompts: Record<string, string> = {
    Flowsheet: `Extract data from this Flowsheet. Return JSON with entries array containing timestamp and fields.`,
    "Clinical Documentation": `Extract clinical note structure. Return JSON with patientName, dob, encounterDate, sections.`,
    Orders: `Extract all orders. Return JSON with orders array containing type, name, dosage, frequency, priority.`,
    "Patient Education": `Extract patient education content. Return JSON with title, keyInstructions, warnings, medications, followUp.`,
    Unknown: `Extract key-value pairs. Return JSON with summary and details.`,
};

// Process a single document
async function processDocument(
    documentId: string,
    batchId: string
): Promise<{ success: boolean; error?: string }> {
    const startTime = Date.now();

    try {
        // Get document with file data
        const doc = await getDocumentById(documentId);
        if (!doc) {
            return { success: false, error: "Document not found" };
        }

        if (!doc.fileData) {
            return { success: false, error: "No file data available" };
        }

        // Update status to classifying
        await updateDocumentStatus(documentId, DocumentStatus.CLASSIFYING);

        // Log start
        await createLog({
            documentId,
            action: LogAction.CLASSIFY,
            stage: ProcessingStage.CLASSIFICATION,
            status: LogStatus.STARTED,
        });

        // Stage 1: Classification
        const classificationModel = genAI.getGenerativeModel({
            model: "gemini-2.5-flash-lite",
            generationConfig: { responseMimeType: "application/json" },
        });

        const classResult = await classificationModel.generateContent([
            classificationPrompt,
            {
                inlineData: {
                    data: doc.fileData,
                    mimeType: doc.mimeType,
                },
            },
        ]);

        const classText = classResult.response.text();
        const cleanedClassText = classText.replace(/```json/g, "").replace(/```/g, "").trim();
        const classification = JSON.parse(cleanedClassText);

        const classificationTimeMs = Date.now() - startTime;

        // Store classification
        await createClassification({
            documentId,
            documentType: mapDocumentTypeToEnum(classification.documentType),
            subtype: classification.subtype,
            confidence: classification.confidence,
            reasoning: classification.reasoning,
            modelUsed: "gemini-2.5-flash-lite",
            processingTimeMs: classificationTimeMs,
        });

        // Stage 2: Extraction (if confidence > 0.7)
        if (classification.confidence > 0.7) {
            await updateDocumentStatus(documentId, DocumentStatus.EXTRACTING);

            await createLog({
                documentId,
                action: LogAction.EXTRACT,
                stage: ProcessingStage.EXTRACTION,
                status: LogStatus.STARTED,
            });

            const extractionStartTime = Date.now();

            // Get schema or use default
            const schema = getExtractionSchema(
                classification.documentType,
                classification.subtype
            );

            let extractionPrompt: string;
            if (schema) {
                extractionPrompt = buildExtractionPrompt(schema);
            } else {
                extractionPrompt =
                    defaultExtractionPrompts[classification.documentType] ||
                    defaultExtractionPrompts.Unknown;
            }

            const fullPrompt = `
                You are an expert medical data extractor.
                Document Type: ${classification.documentType}
                ${classification.subtype ? `Subtype: ${classification.subtype}` : ""}

                Task: ${extractionPrompt}

                Include "_fieldConfidence" object mapping field paths to confidence scores (0.0-1.0).
            `;

            const extractionModel = genAI.getGenerativeModel({
                model: "gemini-2.5-flash",
                generationConfig: {
                    responseMimeType: "application/json",
                    // @ts-expect-error - thinkingConfig is valid but not in types
                    thinkingConfig: { thinkingBudget: 0 },
                },
            });

            const extractResult = await extractionModel.generateContent([
                fullPrompt,
                {
                    inlineData: {
                        data: doc.fileData,
                        mimeType: doc.mimeType,
                    },
                },
            ]);

            const extractText = extractResult.response.text();
            const cleanedExtractText = extractText.replace(/```json/g, "").replace(/```/g, "").trim();
            const extractedData = JSON.parse(cleanedExtractText);

            // Validate if schema exists
            let validationResult;
            if (schema) {
                validationResult = validateExtraction(extractedData, schema);
            }

            const extractionTimeMs = Date.now() - extractionStartTime;

            // Store extraction
            await createExtraction({
                documentId,
                extractedData,
                fieldConfidence: extractedData._fieldConfidence,
                schemaUsed: schema
                    ? `${schema.documentType}/${schema.subtype || "default"}`
                    : undefined,
                validationResult,
                modelUsed: "gemini-2.5-flash",
                processingTimeMs: extractionTimeMs,
            });

            await createLog({
                documentId,
                action: LogAction.EXTRACT,
                stage: ProcessingStage.EXTRACTION,
                status: LogStatus.SUCCESS,
                durationMs: extractionTimeMs,
            });
        }

        // Mark document as completed
        await updateDocumentStatus(documentId, DocumentStatus.COMPLETED);

        // Clear file data to save space
        await clearDocumentFileData(documentId);

        // Update batch progress
        await incrementBatchCompleted(batchId);

        return { success: true };
    } catch (error) {
        console.error(`Error processing document ${documentId}:`, error);

        // Update document status to error
        await updateDocumentStatus(documentId, DocumentStatus.ERROR).catch(() => {});

        // Log failure
        await createLog({
            documentId,
            action: LogAction.CLASSIFY,
            status: LogStatus.FAILURE,
            errorDetails: error instanceof Error ? error.message : "Unknown error",
            durationMs: Date.now() - startTime,
        }).catch(() => {});

        // Update batch progress
        await incrementBatchFailed(batchId).catch(() => {});

        return {
            success: false,
            error: error instanceof Error ? error.message : "Processing failed",
        };
    }
}

// POST /api/batch/process - Process pending documents in a batch
export async function POST(req: NextRequest) {
    try {
        const { batchId } = await req.json();

        if (!batchId) {
            return NextResponse.json(
                { error: "batchId is required" },
                { status: 400 }
            );
        }

        // Verify batch exists
        const batch = await getBatchWithDocuments(batchId);
        if (!batch) {
            return NextResponse.json(
                { error: "Batch not found" },
                { status: 404 }
            );
        }

        // Get pending documents
        const pendingDocs = await getPendingDocumentsForBatch(batchId, 50);

        if (pendingDocs.length === 0) {
            return NextResponse.json({
                message: "No pending documents to process",
                batchId,
                status: batch.status,
            });
        }

        // Process documents with rate limiting
        const results: Array<{
            documentId: string;
            success: boolean;
            error?: string;
        }> = [];

        // Process in batches of maxConcurrent
        for (let i = 0; i < pendingDocs.length; i += RATE_LIMIT.maxConcurrent) {
            const chunk = pendingDocs.slice(i, i + RATE_LIMIT.maxConcurrent);

            const chunkResults = await Promise.all(
                chunk.map((doc) => processDocument(doc.id, batchId))
            );

            results.push(
                ...chunk.map((doc, idx) => ({
                    documentId: doc.id,
                    ...chunkResults[idx],
                }))
            );

            // Delay between chunks
            if (i + RATE_LIMIT.maxConcurrent < pendingDocs.length) {
                await new Promise((resolve) =>
                    setTimeout(resolve, RATE_LIMIT.delayBetweenCalls)
                );
            }
        }

        // Get updated batch status
        const updatedBatch = await getBatchWithDocuments(batchId);

        return NextResponse.json({
            batchId,
            processedCount: results.length,
            successCount: results.filter((r) => r.success).length,
            failedCount: results.filter((r) => !r.success).length,
            results,
            batchStatus: updatedBatch?.status,
        });
    } catch (error) {
        console.error("Batch Processing Error:", error);
        return NextResponse.json(
            { error: "Background processing failed" },
            { status: 500 }
        );
    }
}
