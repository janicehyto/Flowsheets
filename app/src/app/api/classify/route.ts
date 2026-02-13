import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { createHash } from "crypto";
import { createDocument, updateDocumentStatus, findDocumentByHash } from "@/lib/db/documents";
import { createClassification } from "@/lib/db/classifications";
import { generateCustomTypesPrompt } from "@/lib/db/customTypes";
import { createLog } from "@/lib/db/logs";
import { fileHashCache } from "@/lib/cache";
import {
    mapDocumentTypeToEnum,
    mapDocumentTypeToString,
    DocumentStatus,
    LogAction,
    LogStatus,
} from "@/lib/db/types";

// Initialize Gemini Client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(req: NextRequest) {
    const startTime = Date.now();

    try {
        const formData = await req.formData();
        const file = formData.get("file") as File;
        const existingDocumentId = formData.get("documentId") as string | null;
        const persistToDb = formData.get("persistToDb") !== "false"; // Default true

        // Multi-page classification: analyze up to maxPages (default 1, max 3)
        const maxPagesParam = formData.get("maxPages") as string | null;
        const maxPages = Math.min(Math.max(parseInt(maxPagesParam || "1", 10) || 1, 1), 3);

        // Include custom document types in classification (default true)
        const includeCustomTypes = formData.get("includeCustomTypes") !== "false";

        if (!file) {
            return NextResponse.json(
                { error: "No file uploaded" },
                { status: 400 }
            );
        }

        // Convert file to base64
        const buffer = await file.arrayBuffer();
        const base64Data = Buffer.from(buffer).toString("base64");

        // Compute file hash for deduplication
        const fileHash = createHash("sha256")
            .update(Buffer.from(buffer))
            .digest("hex");

        // Check for deduplication (skip if explicitly providing documentId)
        const skipDedup = formData.get("skipDedup") === "true";
        if (!skipDedup && !existingDocumentId) {
            // Check in-memory cache first
            const cachedResult = fileHashCache.get(fileHash);
            if (cachedResult && cachedResult.classification) {
                // Log cache hit
                if (persistToDb) {
                    await createLog({
                        documentId: cachedResult.documentId,
                        action: LogAction.CACHE_HIT,
                        status: LogStatus.SUCCESS,
                        message: `Memory cache hit for hash ${fileHash.substring(0, 8)}...`,
                        durationMs: Date.now() - startTime,
                    });
                }

                return NextResponse.json({
                    ...cachedResult.classification,
                    documentId: cachedResult.documentId,
                    cached: true,
                    cacheSource: "memory",
                    processingTimeMs: Date.now() - startTime,
                });
            }

            // Check database for existing document with same hash
            const existingDoc = await findDocumentByHash(fileHash);
            if (existingDoc && existingDoc.classification) {
                // Populate memory cache for future requests
                fileHashCache.set(fileHash, {
                    documentId: existingDoc.id,
                    classification: {
                        documentType: mapDocumentTypeToString(existingDoc.classification.documentType),
                        subtype: existingDoc.classification.subtype,
                        confidence: existingDoc.classification.confidence,
                        reasoning: existingDoc.classification.reasoning,
                    },
                    extraction: existingDoc.extraction,
                });

                // Log cache hit
                if (persistToDb) {
                    await createLog({
                        documentId: existingDoc.id,
                        action: LogAction.CACHE_HIT,
                        status: LogStatus.SUCCESS,
                        message: `Database deduplication hit for hash ${fileHash.substring(0, 8)}...`,
                        durationMs: Date.now() - startTime,
                    });
                }

                return NextResponse.json({
                    documentType: mapDocumentTypeToString(existingDoc.classification.documentType),
                    subtype: existingDoc.classification.subtype,
                    confidence: existingDoc.classification.confidence,
                    reasoning: existingDoc.classification.reasoning,
                    documentId: existingDoc.id,
                    cached: true,
                    cacheSource: "database",
                    needsExtraction: !existingDoc.extraction,
                    processingTimeMs: Date.now() - startTime,
                });
            }
        }

        // Create or use existing document record
        let documentId = existingDocumentId;

        if (persistToDb && !documentId) {
            const doc = await createDocument({
                fileName: file.name,
                fileSize: file.size,
                mimeType: file.type || "application/pdf",
                fileHash,
            });
            documentId = doc.id;
        }

        // Update status to classifying
        if (persistToDb && documentId) {
            await updateDocumentStatus(documentId, DocumentStatus.CLASSIFYING);
        }

        // Choose the model: using user specified model string
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash-lite",
            generationConfig: {
                responseMimeType: "application/json"
            }
        });

        // Prepare dynamic prompt based on pages to analyze
        const pageContext = maxPages === 1
            ? "Analyze the FIRST PAGE"
            : `Analyze the FIRST ${maxPages} PAGES together for better context`;

        // Get custom document types prompt section if enabled
        const customTypesSection = includeCustomTypes
            ? await generateCustomTypesPrompt()
            : "";

        const prompt = `
You are an expert clinical document classifier. ${pageContext} and classify it into ONE of these categories:
${customTypesSection}

## Categories

1. **Flowsheet**
   - PURPOSE: For CLINICAL STAFF to record repeated measurements/observations over time
   - STRUCTURE: Grid/table with TIME-BASED columns (dates, shifts, hours) for recording values
   - KEY INDICATORS:
     * Multiple columns representing different time points
     * Rows for vital signs, I/O measurements, assessment scores, or medication times
     * Staff initials/signature boxes per time entry
   - Examples: Vital signs flow sheets, I/O records, assessment scales (Braden, CIWA, Pain), medication administration records, nursing care tracking sheets
   - CRITICAL: The document must be designed for STAFF to ENTER data across time columns

2. **Clinical Documentation**
   - PURPOSE: Narrative documentation of clinical encounters
   - STRUCTURE: Primarily free-text prose paragraphs
   - KEY INDICATORS: Written narrative by clinicians about patient encounters
   - Examples: Progress notes, H&P, consult notes, procedure notes, discharge summaries, operative reports

3. **Orders**
   - PURPOSE: Requesting/prescribing clinical actions
   - STRUCTURE: Lists of orderable items with checkboxes and physician signature
   - KEY INDICATORS:
     * Checkbox lists of medications, labs, procedures
     * Dosing instructions, frequencies
     * Physician signature/order lines
   - Examples: Standard order sets, medication orders, lab orders, pre-op orders

4. **Patient Education**
   - PURPOSE: Information FOR PATIENTS to read and follow
   - STRUCTURE: Instructional content with patient-friendly language
   - KEY INDICATORS:
     * Title indicates "Instructions", "Patient Teaching", "Discharge", "Education"
     * Content explains WHAT TO DO after discharge or during recovery
     * May have checklists for patient tasks, appointments, medications to take
     * Written TO the patient ("You should...", "Call your doctor if...")
   - Examples: Discharge instruction sheets, medication guides, wound care instructions, follow-up appointment checklists, patient teaching records
   - NOTE: Even if it has tables/checkboxes, if the PURPOSE is to inform/instruct PATIENTS, it is Patient Education

5. **Unknown**
   - Use only if the document does not clearly fit any category above

## Decision Priority (check in this order)
1. Does the title/header mention "Patient", "Discharge", "Instructions", "Education", "Teaching"? → Likely Patient Education
2. Is it designed for STAFF to record TIME-SERIES data in columns? → Flowsheet
3. Does it contain orderable items with physician signatures? → Orders
4. Is it narrative clinical documentation? → Clinical Documentation

Return JSON:
{
  "documentType": "Flowsheet | Clinical Documentation | Orders | Patient Education | Unknown | <CUSTOM_TYPE_CODE>",
  "subtype": "Specific subtype (e.g., 'Braden Scale Assessment', 'Progress Note', 'Discharge Instructions')",
  "confidence": 0.0-1.0,
  "reasoning": "Brief explanation citing specific visual/structural cues that determined the classification",
  "isCustomType": true/false (set true if using a custom type code)
}
`;

        // Generate content
        const result = await model.generateContent([
            prompt,
            {
                inlineData: {
                    data: base64Data,
                    mimeType: file.type || "application/pdf",
                },
            },
        ]);

        const responseText = result.response.text();
        // Clean up potential markdown code blocks if the model adds them despite JSON mode
        const cleanedText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
        const classification = JSON.parse(cleanedText);

        const processingTimeMs = Date.now() - startTime;

        // Store classification in database
        if (persistToDb && documentId) {
            await createClassification({
                documentId,
                documentType: mapDocumentTypeToEnum(classification.documentType),
                subtype: classification.subtype,
                confidence: classification.confidence,
                reasoning: classification.reasoning,
                modelUsed: "gemini-2.5-flash-lite",
                processingTimeMs,
                pagesAnalyzed: maxPages,
            });

            // Populate cache for future deduplication
            fileHashCache.set(fileHash, {
                documentId,
                classification: {
                    documentType: classification.documentType,
                    subtype: classification.subtype,
                    confidence: classification.confidence,
                    reasoning: classification.reasoning,
                },
            });
        }

        // Return classification with document ID and pages analyzed
        return NextResponse.json({
            ...classification,
            documentId: documentId || undefined,
            processingTimeMs,
            pagesAnalyzed: maxPages,
            cached: false,
        });

    } catch (error) {
        console.error("Classification Error:", error);
        return NextResponse.json(
            { error: "Failed to classify document" },
            { status: 500 }
        );
    }
}
