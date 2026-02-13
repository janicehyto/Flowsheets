import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";

// Initialize Gemini Client
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(req: NextRequest) {
    try {
        const formData = await req.formData();
        const file = formData.get("file") as File;

        if (!file) {
            return NextResponse.json(
                { error: "No file uploaded" },
                { status: 400 }
            );
        }

        // Convert file to base64
        const buffer = await file.arrayBuffer();
        const base64Data = Buffer.from(buffer).toString("base64");

        // Choose the model: using user specified model string
        // Fallback to gemini-1.5-flash if 2.5 is not available yet to the general public, but respecting user request.
        const model = genAI.getGenerativeModel({
            model: "gemini-2.5-flash-lite",
            generationConfig: {
                responseMimeType: "application/json"
            }
        });

        // Prepare prompt
        const prompt = `
You are an expert clinical document classifier. Analyze the FIRST PAGE and classify it into ONE of these categories:

## Categories

1. **Flowsheet**
   - STRUCTURE: Tabular layout with rows AND columns
   - KEY INDICATOR: Multiple columns for data entry (dates, times, scores, values)
   - Examples: Vital signs sheets, I/O records, assessment scales (Braden, Fall Risk, Pain), medication administration records, diabetic logs, nursing care plans with checkboxes
   - If it has a grid/table structure where staff would record repeated measurements or check boxes across columns, it is a Flowsheet

2. **Clinical Documentation**
   - STRUCTURE: Primarily narrative free-text format
   - KEY INDICATOR: Prose paragraphs where a clinician documents an encounter
   - Examples: Progress notes, H&P, consult notes, procedure notes, discharge summaries, operative reports
   - Must look like a typical written encounter note - NOT structured forms with checkboxes

3. **Orders**
   - STRUCTURE: Lists or forms for requesting actions
   - KEY INDICATOR: Items to be ordered/prescribed with signature lines
   - Examples: Medication orders, lab orders, imaging/radiology orders, procedure orders, diet orders

4. **Patient Education**
   - STRUCTURE: Instructional content for patients/families
   - KEY INDICATOR: Written in patient-friendly language, often with diagrams
   - Examples: Discharge instructions, care guides, procedure prep instructions, condition explanations

5. **Unknown**
   - Use only if the document does not clearly fit any category above

## Decision Rule
If the document is highly STRUCTURED (tables, grids, checkboxes, multiple data-entry columns) → Flowsheet
If the document is primarily NARRATIVE text describing a clinical encounter → Clinical Documentation

Return JSON:
{
  "documentType": "Flowsheet | Clinical Documentation | Orders | Patient Education | Unknown",
  "subtype": "Specific subtype (e.g., 'Braden Scale Assessment', 'Progress Note', 'Lab Order')",
  "confidence": 0.0-1.0,
  "reasoning": "Brief explanation citing specific visual/structural cues"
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
        // Clean up potential markdown code blocks if the model adds them despite JSON mode (sometimes happens)
        const cleanedText = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
        const classification = JSON.parse(cleanedText);

        return NextResponse.json(classification);

    } catch (error) {
        console.error("Classification Error:", error);
        return NextResponse.json(
            { error: "Failed to classify document" },
            { status: 500 }
        );
    }
}
