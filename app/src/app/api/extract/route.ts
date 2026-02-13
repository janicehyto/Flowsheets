import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
    getExtractionSchema,
    buildExtractionPrompt,
    validateExtraction,
    ExtractionSchema,
} from "@/lib/extractionSchemas";
import { updateDocumentStatus } from "@/lib/db/documents";
import { createExtraction } from "@/lib/db/extractions";
import { DocumentStatus } from "@/lib/db/types";

// Initialize Gemini Client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

// Default prompts for fallback when no schema matches
const defaultPrompts: Record<string, string> = {
    Flowsheet: `
        Extract data from this Flowsheet.
        Focus on tabular data (Vital Signs, I/O, assessments).
        Return JSON:
        {
            "entries": [
                {
                    "timestamp": String,
                    "fields": { [key: string]: string | number }
                }
            ],
            "_fieldConfidence": { ... }
        }
    `,
    "Clinical Documentation": `
        Extract structured clinical summary from this Note.
        Focus on SOAP structure if present.
        Return JSON:
        {
            "patientName": String,
            "dob": String,
            "encounterDate": String,
            "chiefComplaint": String,
            "sections": {
                "Subjective": String,
                "Objective": String,
                "Assessment": String,
                "Plan": String
            },
            "_fieldConfidence": { ... }
        }
    `,
    Orders: `
        Extract all medical orders from this document.
        Return JSON:
        {
            "orders": [
                {
                    "type": "Medication | Lab | Imaging | Procedure",
                    "name": String,
                    "dosage": String (if applicable),
                    "frequency": String (if applicable),
                    "priority": "Routine | Stat | Urgent"
                }
            ],
            "_fieldConfidence": { ... }
        }
    `,
    "Patient Education": `
        Extract structured information from this Patient Education document.
        Return JSON:
        {
            "title": String,
            "targetAudience": "Patient | Caregiver | Both",
            "condition": String,
            "keyInstructions": [String],
            "warnings": [String],
            "medications": [{ "name": String, "purpose": String, "instructions": String }],
            "followUp": { "appointments": String, "contacts": String },
            "restrictions": [String],
            "_fieldConfidence": { ... }
        }
    `,
    Unknown: `
        Extract important key-value pairs from this document.
        Return JSON:
        {
            "summary": String,
            "details": Object,
            "_fieldConfidence": { ... }
        }
    `,
};

const confidenceInstruction = `
    IMPORTANT: For EACH extracted field, also provide a confidence score (0.0-1.0) indicating how certain you are about that extraction.
    Include a "_fieldConfidence" object at the root level mapping field paths to confidence scores.
    Example: "_fieldConfidence": { "patientName": 0.95, "sections.Subjective": 0.8, "orders[0].name": 0.99 }
    Use confidence scores:
    - 0.9-1.0: Clearly visible and unambiguous in the document
    - 0.7-0.89: Reasonably confident but some ambiguity
    - 0.5-0.69: Uncertain, may need verification
    - Below 0.5: Very uncertain, possibly inferred or guessed
`;

export async function POST(req: NextRequest) {
    const startTime = Date.now();

    try {
        const formData = await req.formData();
        const file = formData.get("file") as File;
        const documentType = formData.get("documentType") as string;
        const subtype = formData.get("subtype") as string;
        const documentId = formData.get("documentId") as string | null;
        const persistToDb = formData.get("persistToDb") !== "false"; // Default true

        if (!file) {
            return NextResponse.json(
                { error: "No file uploaded" },
                { status: 400 }
            );
        }

        // Update status to extracting
        if (persistToDb && documentId) {
            await updateDocumentStatus(documentId, DocumentStatus.EXTRACTING);
        }

        // Choose model: standard optimized for context/reasoning (Stage 2)
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            generationConfig: {
                responseMimeType: "application/json",
                // @ts-expect-error - thinkingConfig is valid but not in types yet
                thinkingConfig: { thinkingBudget: 0 },
            },
        });

        // Get schema for this document type/subtype
        const schema: ExtractionSchema | null = getExtractionSchema(documentType, subtype);

        let extractionPrompt: string;

        if (schema) {
            // Use schema-based prompt
            extractionPrompt = buildExtractionPrompt(schema);
        } else {
            // Fall back to default prompt
            extractionPrompt = (defaultPrompts[documentType] || defaultPrompts.Unknown) + confidenceInstruction;
        }

        const fullPrompt = `
            You are an expert medical data extractor.
            Document Type: ${documentType}
            ${subtype ? `Document Subtype: ${subtype}` : ""}

            Task: ${extractionPrompt}

            Input: Full document provided as an image/PDF.
            Process all pages thoroughly.
        `;

        // Process file
        const buffer = await file.arrayBuffer();
        const base64Data = Buffer.from(buffer).toString("base64");

        const result = await model.generateContent([
            fullPrompt,
            {
                inlineData: {
                    data: base64Data,
                    mimeType: file.type || "application/pdf",
                },
            },
        ]);

        const responseText = result.response.text();
        const cleanedText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
        const extractedData = JSON.parse(cleanedText);

        // Validate extraction if schema exists
        let validationResult = null;
        if (schema) {
            validationResult = validateExtraction(extractedData, schema);
        }

        const processingTimeMs = Date.now() - startTime;
        const schemaUsed = schema
            ? `${schema.documentType}/${schema.subtype || "default"}`
            : "fallback";

        // Store extraction in database
        if (persistToDb && documentId) {
            await createExtraction({
                documentId,
                extractedData,
                fieldConfidence: extractedData._fieldConfidence,
                schemaUsed,
                validationResult: validationResult || undefined,
                modelUsed: "gemini-2.5-flash",
                processingTimeMs,
            });
        }

        // Return extraction with validation info
        return NextResponse.json({
            ...extractedData,
            _meta: {
                schemaUsed,
                validation: validationResult,
            },
            processingTimeMs,
        });
    } catch (error) {
        console.error("Extraction Error:", error);
        return NextResponse.json(
            { error: "Failed to extract data" },
            { status: 500 }
        );
    }
}
