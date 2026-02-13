import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

// Initialize Gemini Client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(req: NextRequest) {
    try {
        const formData = await req.formData();
        const file = formData.get("file") as File;
        const documentType = formData.get("documentType") as string;
        const subtype = formData.get("subtype") as string;

        if (!file) {
            return NextResponse.json(
                { error: "No file uploaded" },
                { status: 400 }
            );
        }

        // Choose model: standard optimized for context/reasoning (Stage 2)
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash",
            generationConfig: { responseMimeType: "application/json" }
        });

        // Determine the prompt based on document type
        let extractionPrompt = "";

        switch (documentType) {
            case "Flowsheet":
                extractionPrompt = `
          Extract data from this Flowsheet (Subtype: ${subtype || "General"}).
          Focus on tabular data (Vital Signs, I/O, assessments).
          Return a JSON array of rows, where each object represents a time-stamped entry.
          Include: { timestamp: string, fields: { [key: string]: string | number } }
        `;
                break;
            case "Clinical Documentation": // Clinical Note
                extractionPrompt = `
          Extract structured clinical summary from this Note (Subtype: ${subtype || "General"}).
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
            }
          }
         `;
                break;
            case "Orders":
                extractionPrompt = `
          Extract all medical orders from this document (Subtype: ${subtype || "Order Set"}).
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
            ]
          }
        `;
                break;
            default:
                extractionPrompt = `
          Extract important key-value pairs from this document.
          Return JSON: { "summary": String, "details": Object }
        `;
        }

        const fullPrompt = `
      You are an expert medical data extractor.
      Task: ${extractionPrompt}
      
      Input: Full document provided as an image/PDF.
      Process all pages.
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

        return NextResponse.json(JSON.parse(cleanedText));

    } catch (error) {
        console.error("Extraction Error:", error);
        return NextResponse.json(
            { error: "Failed to extract data" },
            { status: 500 }
        );
    }
}
