/**
 * Flowsheet Router
 *
 * A lightweight first-pass Gemini call that classifies the physical structure
 * and clinical specialty of a paper flowsheet PDF. The resulting FlowsheetRoute
 * is used by extractFlowsheet to inject a targeted context primer into the
 * extraction prompt, improving accuracy for structurally diverse documents.
 */

import { GoogleGenerativeAI } from "@google/generative-ai";

// ============================================================================
// Types
// ============================================================================

export type LayoutType =
    | "body-systems-shift" // ICU/CCU: section headers rotated 90° in left column, shift-based time
    | "time-grid" // Labour/OB: dense fine-grained interval columns
    | "protocol-monitoring" // DKA/Sepsis: episode-based columns, often landscape, formula footnotes
    | "checklist-assessment" // Admission forms, risk scoring: no time axis, checkbox-heavy
    | "scoring-form" // Standalone scoring instrument (GCS, Braden, etc.)
    | "medication-record" // Medication Administration Record (MAR)
    | "mixed" // Combination of two or more layout types across pages
    | "unknown";

export type FlowsheetSpecialty =
    | "icu-critical-care"
    | "obstetric-labour"
    | "dka-metabolic"
    | "surgical-pacu"
    | "paediatric-neonatal"
    | "psychiatric"
    | "emergency"
    | "rehabilitation"
    | "dialysis"
    | "wound-care"
    | "oncology"
    | "general-medical"
    | "unknown";

export type TimeFormat =
    | "shift-based" // Day/Night/Evening columns
    | "fine-grained-grid" // 15-min or hourly interval columns
    | "episode-based" // A few discrete time-stamped columns
    | "non-time-based"; // No temporal axis

export interface FlowsheetRoute {
    /** Physical layout pattern of the form */
    layoutType: LayoutType;
    /** Clinical specialty domain */
    specialty: FlowsheetSpecialty;
    /** How time is recorded on this form */
    timeFormat: TimeFormat;
    /** True if any page is a clinical decision algorithm/flowchart, not a data entry form */
    hasAlgorithmPages: boolean;
    /** True if the form is printed in landscape or is rotated 90° */
    isLandscape: boolean;
    /** True if any fields have explicit R/L (Right/Left) sub-rows */
    hasBilateralFields: boolean;
    /** True if any field labels reference formula footnotes (*, **, +, ++) */
    hasFormulaFootnotes: boolean;
    /** True if field labels embed coding keys in parentheses, e.g. "(I, B, Cl, Mec)" */
    hasInlineLegends: boolean;
    /** True if an abbreviation key/legend box appears on the form (e.g. cardiac rhythm codes) */
    hasAbbreviationKey: boolean;
    /** Document title as printed on the form */
    documentTitle: string;
    /** Router confidence 0-1 */
    confidence: number;
    /** Time taken for the routing pass in ms */
    routingTimeMs: number;
}

// ============================================================================
// Router Prompt
// ============================================================================

const ROUTER_PROMPT = `You are a clinical document structure analyst. Your only task is to classify the PHYSICAL STRUCTURE and CLINICAL SPECIALTY of this paper flowsheet. Do NOT extract any clinical field data.

Examine the document layout carefully and return a JSON classification object.

---

## LAYOUT TYPES

Choose the single best layout type:

| layoutType | Description |
|---|---|
| body-systems-shift | Section headers are printed VERTICALLY (rotated 90°) in a narrow left column. Time columns represent broad shifts (e.g., Nights/Days/Evenings). Common in ICU/CCU nursing assessment sheets. |
| time-grid | A dense grid where columns are fine-grained time intervals (15-min, 30-min, or hourly). Field labels in a vertical left column. Common in Labour/OB records and ICU vital-signs sheets. |
| protocol-monitoring | A table with a small number of discrete time-stamped columns (not a dense grid). Often used for DKA, sepsis, or disease-specific monitoring. May be landscape-oriented. Often contains formula footnotes for calculated values. |
| checklist-assessment | No time axis. A form with checkboxes, yes/no fields, and written assessment sections. Common for admission assessments, risk tools, and intake forms. |
| scoring-form | A standalone clinical scoring instrument (GCS, Braden, Bishop, NEWS, etc.). Contains a structured table of sub-variables with scoring criteria. |
| medication-record | A Medication Administration Record (MAR) for scheduled or PRN medications. |
| mixed | A multi-page document where different pages use different layout types. |
| unknown | Cannot determine the layout type confidently. |

## CLINICAL SPECIALTIES

Choose the single best specialty:

icu-critical-care, obstetric-labour, dka-metabolic, surgical-pacu, paediatric-neonatal, psychiatric, emergency, rehabilitation, dialysis, wound-care, oncology, general-medical, unknown

## TIME FORMAT

| timeFormat | Description |
|---|---|
| shift-based | Broad shift columns (Nights/Days/Evenings) |
| fine-grained-grid | 15-min or hourly interval columns |
| episode-based | A small number of discrete time-stamped columns |
| non-time-based | No temporal axis at all |

## STRUCTURAL FEATURE FLAGS

Answer true/false for each:

- **hasAlgorithmPages**: Does any page contain a branching clinical decision flowchart (boxes with arrows, conditions, treatment steps)?
- **isLandscape**: Is the form printed in landscape orientation or rotated 90°?
- **hasBilateralFields**: Are there any fields with explicit Right (R) / Left (L) sub-rows (e.g., Motor Function R/L, Pupil Size R/L)?
- **hasFormulaFootnotes**: Do any field labels reference formula footnotes via markers like *, **, +, or ++ (e.g., "Anion Gap ++", "Effective Osmolality ++")?
- **hasInlineLegends**: Do any field labels embed coding keys in parentheses within the label itself (e.g., "Membranes (I, B, Cl, Mec)", "Intensity (W, M, S)")?
- **hasAbbreviationKey**: Does the form have a separate abbreviation key or legend box (e.g., a box at the top listing "SB = Sinus Bradycardia, NSR = Normal Sinus Rhythm")?

---

## OUTPUT

Return ONLY a valid JSON object with this exact schema. No explanation text.

{
  "layoutType": "string",
  "specialty": "string",
  "timeFormat": "string",
  "hasAlgorithmPages": boolean,
  "isLandscape": boolean,
  "hasBilateralFields": boolean,
  "hasFormulaFootnotes": boolean,
  "hasInlineLegends": boolean,
  "hasAbbreviationKey": boolean,
  "documentTitle": "string (exact title as printed on the form)",
  "confidence": number
}`;

// ============================================================================
// Router Function
// ============================================================================

/**
 * Classify the physical structure and clinical specialty of a paper flowsheet PDF.
 *
 * This is a lightweight first-pass call — it does NOT extract clinical fields.
 * The result is used to build a targeted context primer for the main extraction prompt.
 *
 * @param pdfBuffer - The PDF file as a Buffer
 * @param apiKey - Gemini API key (defaults to GEMINI_API_KEY env var)
 */
export async function routeFlowsheet(
    pdfBuffer: Buffer,
    apiKey?: string
): Promise<FlowsheetRoute> {
    const key = apiKey || process.env.GEMINI_API_KEY;
    if (!key) {
        throw new Error(
            "GEMINI_API_KEY not found. Set it in .env.local or pass it as a parameter."
        );
    }

    const genAI = new GoogleGenerativeAI(key);
    const model = genAI.getGenerativeModel({
        model: "gemini-2.5-flash",
        generationConfig: {
            responseMimeType: "application/json",
        },
    });

    const startTime = Date.now();
    const base64Pdf = pdfBuffer.toString("base64");

    const result = await model.generateContent([
        {
            inlineData: {
                mimeType: "application/pdf",
                data: base64Pdf,
            },
        },
        ROUTER_PROMPT,
    ]);

    const routingTimeMs = Date.now() - startTime;
    const responseText = result.response.text();

    let raw: Partial<FlowsheetRoute> & { confidence?: number };
    try {
        raw = JSON.parse(responseText);
    } catch {
        // If JSON parsing fails, return safe defaults so extraction can still proceed
        console.warn("Router failed to parse JSON, using defaults:", responseText.substring(0, 200));
        raw = {};
    }

    return {
        layoutType: isLayoutType(raw.layoutType) ? raw.layoutType : "unknown",
        specialty: isFlowsheetSpecialty(raw.specialty) ? raw.specialty : "unknown",
        timeFormat: isTimeFormat(raw.timeFormat) ? raw.timeFormat : "non-time-based",
        hasAlgorithmPages: raw.hasAlgorithmPages ?? false,
        isLandscape: raw.isLandscape ?? false,
        hasBilateralFields: raw.hasBilateralFields ?? false,
        hasFormulaFootnotes: raw.hasFormulaFootnotes ?? false,
        hasInlineLegends: raw.hasInlineLegends ?? false,
        hasAbbreviationKey: raw.hasAbbreviationKey ?? false,
        documentTitle: typeof raw.documentTitle === "string" ? raw.documentTitle : "Unknown Flowsheet",
        confidence: typeof raw.confidence === "number" ? Math.min(1, Math.max(0, raw.confidence)) : 0.5,
        routingTimeMs,
    };
}

// ============================================================================
// Type Guards
// ============================================================================

const LAYOUT_TYPES: LayoutType[] = [
    "body-systems-shift",
    "time-grid",
    "protocol-monitoring",
    "checklist-assessment",
    "scoring-form",
    "medication-record",
    "mixed",
    "unknown",
];

const SPECIALTIES: FlowsheetSpecialty[] = [
    "icu-critical-care",
    "obstetric-labour",
    "dka-metabolic",
    "surgical-pacu",
    "paediatric-neonatal",
    "psychiatric",
    "emergency",
    "rehabilitation",
    "dialysis",
    "wound-care",
    "oncology",
    "general-medical",
    "unknown",
];

const TIME_FORMATS: TimeFormat[] = [
    "shift-based",
    "fine-grained-grid",
    "episode-based",
    "non-time-based",
];

function isLayoutType(v: unknown): v is LayoutType {
    return typeof v === "string" && LAYOUT_TYPES.includes(v as LayoutType);
}

function isFlowsheetSpecialty(v: unknown): v is FlowsheetSpecialty {
    return typeof v === "string" && SPECIALTIES.includes(v as FlowsheetSpecialty);
}

function isTimeFormat(v: unknown): v is TimeFormat {
    return typeof v === "string" && TIME_FORMATS.includes(v as TimeFormat);
}
