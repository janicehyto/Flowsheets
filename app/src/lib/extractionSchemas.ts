/**
 * Custom Extraction Schemas per Document Subtype
 *
 * This module defines extraction schemas for different document types and subtypes.
 * Each schema includes:
 * - fields: Array of field definitions with validation rules
 * - prompt: Custom extraction prompt for the AI model
 */

export interface FieldDefinition {
    name: string;
    path: string;
    type: "string" | "number" | "date" | "array" | "object" | "boolean";
    required: boolean;
    validation?: {
        pattern?: string;
        min?: number;
        max?: number;
        enum?: string[];
        minLength?: number;
        maxLength?: number;
    };
    description?: string;
}

export interface ExtractionSchema {
    documentType: string;
    subtype?: string;
    fields: FieldDefinition[];
    outputSchema: string;
    promptTemplate: string;
}

// Validation helper for field definitions
export function validateField(value: unknown, field: FieldDefinition): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Check required
    if (field.required && (value === null || value === undefined || value === "")) {
        errors.push(`${field.name} is required`);
        return { valid: false, errors };
    }

    // Skip validation if value is empty and not required
    if (value === null || value === undefined || value === "") {
        return { valid: true, errors: [] };
    }

    // Type validation
    switch (field.type) {
        case "string":
            if (typeof value !== "string") {
                errors.push(`${field.name} must be a string`);
            } else {
                if (field.validation?.minLength && value.length < field.validation.minLength) {
                    errors.push(`${field.name} must be at least ${field.validation.minLength} characters`);
                }
                if (field.validation?.maxLength && value.length > field.validation.maxLength) {
                    errors.push(`${field.name} must be at most ${field.validation.maxLength} characters`);
                }
                if (field.validation?.pattern && !new RegExp(field.validation.pattern).test(value)) {
                    errors.push(`${field.name} has invalid format`);
                }
                if (field.validation?.enum && !field.validation.enum.includes(value)) {
                    errors.push(`${field.name} must be one of: ${field.validation.enum.join(", ")}`);
                }
            }
            break;
        case "number":
            const num = typeof value === "number" ? value : parseFloat(String(value));
            if (isNaN(num)) {
                errors.push(`${field.name} must be a valid number`);
            } else {
                if (field.validation?.min !== undefined && num < field.validation.min) {
                    errors.push(`${field.name} must be at least ${field.validation.min}`);
                }
                if (field.validation?.max !== undefined && num > field.validation.max) {
                    errors.push(`${field.name} must be at most ${field.validation.max}`);
                }
            }
            break;
        case "date":
            const dateStr = String(value);
            const date = new Date(dateStr);
            if (isNaN(date.getTime())) {
                errors.push(`${field.name} must be a valid date`);
            }
            break;
        case "array":
            if (!Array.isArray(value)) {
                errors.push(`${field.name} must be an array`);
            }
            break;
        case "boolean":
            if (typeof value !== "boolean") {
                errors.push(`${field.name} must be true or false`);
            }
            break;
    }

    return { valid: errors.length === 0, errors };
}

// Flowsheet Schemas
const vitalSignsSchema: ExtractionSchema = {
    documentType: "Flowsheet",
    subtype: "Vital Signs",
    fields: [
        { name: "Timestamp", path: "entries[].timestamp", type: "date", required: true },
        { name: "Blood Pressure Systolic", path: "entries[].fields.bloodPressureSystolic", type: "number", required: false, validation: { min: 40, max: 300 } },
        { name: "Blood Pressure Diastolic", path: "entries[].fields.bloodPressureDiastolic", type: "number", required: false, validation: { min: 20, max: 200 } },
        { name: "Heart Rate", path: "entries[].fields.heartRate", type: "number", required: false, validation: { min: 20, max: 300 } },
        { name: "Respiratory Rate", path: "entries[].fields.respiratoryRate", type: "number", required: false, validation: { min: 4, max: 60 } },
        { name: "Temperature", path: "entries[].fields.temperature", type: "number", required: false, validation: { min: 90, max: 110 } },
        { name: "Oxygen Saturation", path: "entries[].fields.oxygenSaturation", type: "number", required: false, validation: { min: 50, max: 100 } },
        { name: "Pain Scale", path: "entries[].fields.painScale", type: "number", required: false, validation: { min: 0, max: 10 } },
    ],
    outputSchema: `{
        "entries": [{
            "timestamp": "ISO datetime string",
            "fields": {
                "bloodPressureSystolic": number,
                "bloodPressureDiastolic": number,
                "heartRate": number,
                "respiratoryRate": number,
                "temperature": number (Fahrenheit),
                "oxygenSaturation": number (percentage),
                "painScale": number (0-10)
            }
        }],
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract vital signs data from this Flowsheet.
        Focus on: Blood Pressure, Heart Rate, Respiratory Rate, Temperature, O2 Saturation, Pain Score.
        Parse ALL timestamped entries. Convert times to ISO format.
        Return JSON matching schema:
        {{outputSchema}}`
};

const intakeOutputSchema: ExtractionSchema = {
    documentType: "Flowsheet",
    subtype: "Intake/Output",
    fields: [
        { name: "Timestamp", path: "entries[].timestamp", type: "date", required: true },
        { name: "Intake Oral", path: "entries[].fields.intakeOral", type: "number", required: false, validation: { min: 0 } },
        { name: "Intake IV", path: "entries[].fields.intakeIV", type: "number", required: false, validation: { min: 0 } },
        { name: "Output Urine", path: "entries[].fields.outputUrine", type: "number", required: false, validation: { min: 0 } },
        { name: "Output Other", path: "entries[].fields.outputOther", type: "number", required: false },
        { name: "Net Balance", path: "entries[].fields.netBalance", type: "number", required: false },
    ],
    outputSchema: `{
        "entries": [{
            "timestamp": "ISO datetime string",
            "fields": {
                "intakeOral": number (mL),
                "intakeIV": number (mL),
                "outputUrine": number (mL),
                "outputOther": number (mL),
                "netBalance": number (mL)
            }
        }],
        "totals": {
            "totalIntake": number,
            "totalOutput": number,
            "netBalance": number
        },
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract intake/output (I&O) data from this Flowsheet.
        Track all fluid intake (oral, IV) and output (urine, drains, emesis).
        Calculate running totals if available.
        Return JSON matching schema:
        {{outputSchema}}`
};

// ============================================================================
// GENERIC FLOWSHEET SCHEMA (PRD §13 — Long Format Normalized Extraction)
// ============================================================================

const genericFlowsheetSchema: ExtractionSchema = {
    documentType: "Flowsheet",
    subtype: "Generic",
    fields: [
        { name: "Timestamp", path: "entries[].timestamp", type: "string", required: true, description: "ISO datetime or time string" },
        { name: "Domain", path: "entries[].domain", type: "string", required: true, description: "Measurement domain group" },
        { name: "Raw Label", path: "entries[].raw_label", type: "string", required: true, description: "Exact text from paper" },
        { name: "Normalized Label", path: "entries[].normalized_label", type: "string", required: true, description: "Standardized lower_snake_case key" },
        { name: "Value", path: "entries[].value", type: "string", required: false, description: "Clinical data point" },
        { name: "Unit", path: "entries[].unit", type: "string", required: false, description: "Measurement unit" },
        { name: "Entry Status", path: "entries[].entry_status", type: "string", required: true, validation: { enum: ["recorded", "blank", "illegible", "not_applicable"] } },
        { name: "Page Number", path: "entries[].page_number", type: "number", required: false, validation: { min: 1 } },
    ],
    outputSchema: `{
        "document_type": "flowsheet",
        "document_title": "string (e.g., Labour Record, ICU Vitals)",
        "patient_id": "string or null",
        "date_of_record": "ISO date string or null",
        "time_points": ["string array of detected time column headers"],
        "entries": [
            {
                "timestamp": "ISO datetime or time string (e.g., 2023-10-27T10:00:00 or 10:00)",
                "domain": "lower_snake_case domain group (e.g., maternal_assessment, fetal_assessment, vitals, hydration)",
                "raw_label": "exact text as printed on the paper (e.g., FHR (bpm))",
                "normalized_label": "standardized lower_snake_case key (e.g., fetal_heart_rate)",
                "value": "string representation of the clinical value (e.g., 145, Clear, true)",
                "unit": "string unit (e.g., bpm, C, mmHg) or null",
                "entry_status": "recorded | blank | illegible | not_applicable",
                "page_number": 1
            }
        ]
    }`,
    promptTemplate: `You are a clinical data extraction specialist using Gemini 2.5.

You are analyzing a scanned paper-based clinical flowsheet. Your task is to extract ALL data into LONG FORMAT (one row per measurement per time point).

## CRITICAL RULES
1. Do NOT replicate the visual grid (Wide Format). Output MUST be Long Format (Normalized Row-Based).
2. Every cell in the grid becomes its own entry — including BLANK cells.
3. You must extract ALL 7 data elements for every entry.

## STEP-BY-STEP EXTRACTION PROCESS

### Step 1: Detect Time Axis
- Find the column headers representing time points (e.g., 00:00, 00:15, 10:00, 10:15, 10:30).
- Note varying increments (15-minute, 30-minute, hourly).
- If a date is visible on the document, combine it with the time to produce ISO timestamps.
- List all detected time points in the "time_points" array.

### Step 2: Identify Measurement Domains
- Look for section headers or visual groupings on the flowsheet.
- Assign each group a lower_snake_case domain name.
- Examples: maternal_assessment, fetal_assessment, vitals, hydration, supportive_care, medications, intake_output, pain_assessment, neurological

### Step 3: Dual-Extract Labels
For each row on the flowsheet:
- "raw_label": Copy the EXACT text as printed (e.g., "FHR (bpm)", "Temp °C", "BP sys/dia")
- "normalized_label": Convert to a standardized lower_snake_case key for database matching (e.g., "fetal_heart_rate", "temperature", "blood_pressure_systolic")

### Step 4: Extract Values
For each cell at the intersection of a row and time column:
- Numeric values: record as-is (e.g., "145", "37.5")
- Categorical text: record exactly (e.g., "Clear", "Meconium")
- Checkmarks/ticks (√, ✓, X): convert to "true"
- Empty circles or null symbols (Ø, O): convert to "false"
- If the cell is empty: set value to null and entry_status to "blank"
- If the cell is unreadable: set value to null and entry_status to "illegible"

### Step 5: Infer Units
- Extract explicit units from the label (e.g., "(bpm)" → unit: "bpm")
- If units are implied by the row header (e.g., "Temp" in a section marked °C), use that unit
- If no unit is determinable, set to null

### Step 6: Flag Entry Status
For EVERY cell:
- "recorded": A value is clearly written
- "blank": The cell exists but is empty (no value entered)
- "illegible": Text/marks are present but cannot be confidently read
- "not_applicable": The cell is struck through, marked N/A, or structurally excluded

## DOCUMENT METADATA
- Extract the document title if visible (e.g., "Labour Record", "ICU Flowsheet")
- Extract patient ID if present
- Extract the date of the record if visible
- Note the page number

Return ONLY valid JSON matching this schema:
{{outputSchema}}`
};

export { genericFlowsheetSchema };

// Clinical Documentation Schemas
const progressNoteSchema: ExtractionSchema = {
    documentType: "Clinical Documentation",
    subtype: "Progress Note",
    fields: [
        { name: "Patient Name", path: "patientName", type: "string", required: true },
        { name: "DOB", path: "dob", type: "date", required: false },
        { name: "Encounter Date", path: "encounterDate", type: "date", required: true },
        { name: "Provider", path: "provider", type: "string", required: false },
        { name: "Chief Complaint", path: "chiefComplaint", type: "string", required: false },
        { name: "Subjective", path: "sections.Subjective", type: "string", required: false },
        { name: "Objective", path: "sections.Objective", type: "string", required: false },
        { name: "Assessment", path: "sections.Assessment", type: "string", required: true },
        { name: "Plan", path: "sections.Plan", type: "string", required: true },
    ],
    outputSchema: `{
        "patientName": "string",
        "dob": "date string",
        "encounterDate": "date string",
        "provider": "string",
        "chiefComplaint": "string",
        "sections": {
            "Subjective": "string",
            "Objective": "string",
            "Assessment": "string",
            "Plan": "string"
        },
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract structured clinical note from this Progress Note.
        Identify SOAP format (Subjective, Objective, Assessment, Plan).
        Extract patient demographics and provider information.
        Return JSON matching schema:
        {{outputSchema}}`
};

const hpSchema: ExtractionSchema = {
    documentType: "Clinical Documentation",
    subtype: "H&P",
    fields: [
        { name: "Patient Name", path: "patientName", type: "string", required: true },
        { name: "DOB", path: "dob", type: "date", required: false },
        { name: "Chief Complaint", path: "chiefComplaint", type: "string", required: true },
        { name: "HPI", path: "sections.HPI", type: "string", required: true },
        { name: "Past Medical History", path: "sections.PMH", type: "array", required: false },
        { name: "Medications", path: "sections.Medications", type: "array", required: false },
        { name: "Allergies", path: "sections.Allergies", type: "array", required: false },
        { name: "Physical Exam", path: "sections.PhysicalExam", type: "object", required: true },
        { name: "Assessment", path: "sections.Assessment", type: "string", required: true },
        { name: "Plan", path: "sections.Plan", type: "string", required: true },
    ],
    outputSchema: `{
        "patientName": "string",
        "dob": "date string",
        "chiefComplaint": "string",
        "sections": {
            "HPI": "string (History of Present Illness)",
            "PMH": ["Past medical conditions"],
            "Medications": ["Current medications"],
            "Allergies": ["Known allergies"],
            "FamilyHistory": "string",
            "SocialHistory": "string",
            "ReviewOfSystems": { "system": "findings" },
            "PhysicalExam": { "system": "findings" },
            "Assessment": "string",
            "Plan": "string"
        },
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract structured data from this History & Physical (H&P) document.
        Identify all standard H&P sections including demographics, HPI, PMH, medications, allergies,
        review of systems, physical exam findings, assessment and plan.
        Return JSON matching schema:
        {{outputSchema}}`
};

const dischargeSchema: ExtractionSchema = {
    documentType: "Clinical Documentation",
    subtype: "Discharge Summary",
    fields: [
        { name: "Patient Name", path: "patientName", type: "string", required: true },
        { name: "Admission Date", path: "admissionDate", type: "date", required: true },
        { name: "Discharge Date", path: "dischargeDate", type: "date", required: true },
        { name: "Diagnoses", path: "diagnoses", type: "array", required: true },
        { name: "Procedures", path: "procedures", type: "array", required: false },
        { name: "Discharge Medications", path: "dischargeMedications", type: "array", required: true },
        { name: "Follow Up", path: "followUp", type: "array", required: true },
    ],
    outputSchema: `{
        "patientName": "string",
        "admissionDate": "date string",
        "dischargeDate": "date string",
        "admittingDiagnosis": "string",
        "diagnoses": [{
            "diagnosis": "string",
            "type": "primary | secondary"
        }],
        "hospitalCourse": "string",
        "procedures": ["string"],
        "dischargeMedications": [{
            "name": "string",
            "dosage": "string",
            "frequency": "string",
            "instructions": "string"
        }],
        "followUp": [{
            "provider": "string",
            "timeframe": "string",
            "reason": "string"
        }],
        "dischargeInstructions": "string",
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract structured data from this Discharge Summary.
        Capture all diagnoses, procedures performed, discharge medications with full instructions,
        and follow-up appointments.
        Return JSON matching schema:
        {{outputSchema}}`
};

// Orders Schemas
const medicationOrdersSchema: ExtractionSchema = {
    documentType: "Orders",
    subtype: "Medication Orders",
    fields: [
        { name: "Order Name", path: "orders[].name", type: "string", required: true },
        { name: "Order Type", path: "orders[].type", type: "string", required: true, validation: { enum: ["Medication"] } },
        { name: "Dosage", path: "orders[].dosage", type: "string", required: true },
        { name: "Route", path: "orders[].route", type: "string", required: true, validation: { enum: ["PO", "IV", "IM", "SQ", "SL", "PR", "Topical", "Inhaled", "Other"] } },
        { name: "Frequency", path: "orders[].frequency", type: "string", required: true },
        { name: "Priority", path: "orders[].priority", type: "string", required: false, validation: { enum: ["Routine", "Urgent", "Stat"] } },
        { name: "Start Date", path: "orders[].startDate", type: "date", required: false },
        { name: "Duration", path: "orders[].duration", type: "string", required: false },
    ],
    outputSchema: `{
        "orders": [{
            "type": "Medication",
            "name": "string (drug name)",
            "dosage": "string (e.g., 500mg)",
            "route": "PO | IV | IM | SQ | SL | PR | Topical | Inhaled | Other",
            "frequency": "string (e.g., Q8H, BID, PRN)",
            "priority": "Routine | Urgent | Stat",
            "startDate": "date string",
            "duration": "string",
            "instructions": "string (special instructions)"
        }],
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract all medication orders from this document.
        For each medication, capture: drug name, dosage, route, frequency, priority, and any special instructions.
        Return JSON matching schema:
        {{outputSchema}}`
};

const labOrdersSchema: ExtractionSchema = {
    documentType: "Orders",
    subtype: "Lab Orders",
    fields: [
        { name: "Order Name", path: "orders[].name", type: "string", required: true },
        { name: "Order Type", path: "orders[].type", type: "string", required: true, validation: { enum: ["Lab"] } },
        { name: "Priority", path: "orders[].priority", type: "string", required: false, validation: { enum: ["Routine", "Urgent", "Stat"] } },
        { name: "Frequency", path: "orders[].frequency", type: "string", required: false },
        { name: "Specimen Type", path: "orders[].specimenType", type: "string", required: false },
    ],
    outputSchema: `{
        "orders": [{
            "type": "Lab",
            "name": "string (test name)",
            "priority": "Routine | Urgent | Stat",
            "frequency": "string (Once, Daily, etc.)",
            "specimenType": "string (Blood, Urine, etc.)",
            "instructions": "string"
        }],
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract all laboratory orders from this document.
        For each lab test, capture: test name, priority, frequency, specimen type, and any special instructions.
        Return JSON matching schema:
        {{outputSchema}}`
};

const generalOrdersSchema: ExtractionSchema = {
    documentType: "Orders",
    subtype: "General",
    fields: [
        { name: "Order Name", path: "orders[].name", type: "string", required: true },
        { name: "Order Type", path: "orders[].type", type: "string", required: true, validation: { enum: ["Medication", "Lab", "Imaging", "Procedure", "Diet", "Activity", "Nursing", "Other"] } },
        { name: "Priority", path: "orders[].priority", type: "string", required: false, validation: { enum: ["Routine", "Urgent", "Stat"] } },
    ],
    outputSchema: `{
        "orders": [{
            "type": "Medication | Lab | Imaging | Procedure | Diet | Activity | Nursing | Other",
            "name": "string",
            "dosage": "string (if medication)",
            "frequency": "string (if applicable)",
            "priority": "Routine | Urgent | Stat"
        }],
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract ALL orders from this document.
        Categorize each order by type (Medication, Lab, Imaging, Procedure, Diet, Activity, Nursing, Other).
        Return JSON matching schema:
        {{outputSchema}}`
};

// Patient Education Schemas
const dischargeInstructionsSchema: ExtractionSchema = {
    documentType: "Patient Education",
    subtype: "Discharge Instructions",
    fields: [
        { name: "Title", path: "title", type: "string", required: true },
        { name: "Condition", path: "condition", type: "string", required: true },
        { name: "Key Instructions", path: "keyInstructions", type: "array", required: true },
        { name: "Warnings", path: "warnings", type: "array", required: true },
        { name: "Medications", path: "medications", type: "array", required: false },
        { name: "Follow Up Appointments", path: "followUp.appointments", type: "string", required: false },
    ],
    outputSchema: `{
        "title": "string",
        "targetAudience": "Patient | Caregiver | Both",
        "condition": "string",
        "keyInstructions": ["string"],
        "warnings": ["string (when to seek care)"],
        "medications": [{
            "name": "string",
            "purpose": "string",
            "instructions": "string"
        }],
        "followUp": {
            "appointments": "string",
            "contacts": "string"
        },
        "restrictions": ["string"],
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract patient education content from this Discharge Instructions document.
        Focus on actionable instructions, warning signs, medication information, and follow-up care.
        Return JSON matching schema:
        {{outputSchema}}`
};

const medicationGuideSchema: ExtractionSchema = {
    documentType: "Patient Education",
    subtype: "Medication Guide",
    fields: [
        { name: "Medication Name", path: "medicationName", type: "string", required: true },
        { name: "Purpose", path: "purpose", type: "string", required: true },
        { name: "How to Take", path: "howToTake", type: "string", required: true },
        { name: "Side Effects", path: "sideEffects", type: "array", required: true },
        { name: "Warnings", path: "warnings", type: "array", required: true },
    ],
    outputSchema: `{
        "medicationName": "string",
        "genericName": "string",
        "purpose": "string",
        "howToTake": "string",
        "dosage": "string",
        "frequency": "string",
        "sideEffects": [{
            "effect": "string",
            "severity": "common | serious"
        }],
        "warnings": ["string"],
        "interactions": ["string"],
        "storage": "string",
        "_fieldConfidence": { ... }
    }`,
    promptTemplate: `Extract medication education content from this Medication Guide.
        Capture drug information, dosing instructions, side effects, warnings, and interactions.
        Return JSON matching schema:
        {{outputSchema}}`
};

// Schema Registry
const schemaRegistry: ExtractionSchema[] = [
    // Flowsheets
    genericFlowsheetSchema,
    vitalSignsSchema,
    intakeOutputSchema,
    // Clinical Documentation
    progressNoteSchema,
    hpSchema,
    dischargeSchema,
    // Orders
    medicationOrdersSchema,
    labOrdersSchema,
    generalOrdersSchema,
    // Patient Education
    dischargeInstructionsSchema,
    medicationGuideSchema,
];

// Default schemas for each document type (when subtype doesn't match)
const defaultSchemas: Record<string, ExtractionSchema> = {
    "Flowsheet": genericFlowsheetSchema,
    "Clinical Documentation": progressNoteSchema,
    "Orders": generalOrdersSchema,
    "Patient Education": dischargeInstructionsSchema,
};

/**
 * Get the extraction schema for a document type and subtype
 */
export function getExtractionSchema(documentType: string, subtype?: string): ExtractionSchema | null {
    // First, try to find an exact match for type + subtype
    if (subtype) {
        const exactMatch = schemaRegistry.find(
            s => s.documentType === documentType &&
                 s.subtype?.toLowerCase() === subtype.toLowerCase()
        );
        if (exactMatch) return exactMatch;

        // Try partial match on subtype
        const partialMatch = schemaRegistry.find(
            s => s.documentType === documentType &&
                 s.subtype &&
                 subtype.toLowerCase().includes(s.subtype.toLowerCase())
        );
        if (partialMatch) return partialMatch;
    }

    // Fall back to default schema for the document type
    return defaultSchemas[documentType] || null;
}

/**
 * Build the extraction prompt from a schema
 */
export function buildExtractionPrompt(schema: ExtractionSchema): string {
    const confidenceInstruction = `
        IMPORTANT: For EACH extracted field, also provide a confidence score (0.0-1.0) indicating how certain you are about that extraction.
        Include a "_fieldConfidence" object at the root level mapping field paths to confidence scores.
        Use confidence scores:
        - 0.9-1.0: Clearly visible and unambiguous in the document
        - 0.7-0.89: Reasonably confident but some ambiguity
        - 0.5-0.69: Uncertain, may need verification
        - Below 0.5: Very uncertain, possibly inferred or guessed
    `;

    return schema.promptTemplate.replace("{{outputSchema}}", schema.outputSchema) + confidenceInstruction;
}

/**
 * Validate extraction results against schema
 */
export function validateExtraction(
    data: Record<string, unknown>,
    schema: ExtractionSchema
): { valid: boolean; errors: Record<string, string[]> } {
    const errors: Record<string, string[]> = {};
    let isValid = true;

    function getValueByPath(obj: Record<string, unknown>, path: string): unknown {
        const parts = path.split(".");
        let current: unknown = obj;

        for (const part of parts) {
            if (current === null || current === undefined) return undefined;

            // Handle array notation like "entries[]" or "orders[0]"
            const arrayMatch = part.match(/^(\w+)\[(\d*)\]$/);
            if (arrayMatch) {
                const [, key, indexStr] = arrayMatch;
                current = (current as Record<string, unknown>)[key];
                if (Array.isArray(current) && indexStr) {
                    current = current[parseInt(indexStr)];
                }
            } else {
                current = (current as Record<string, unknown>)[part];
            }
        }

        return current;
    }

    for (const field of schema.fields) {
        // Skip array element validation for now (handled differently)
        if (field.path.includes("[]")) continue;

        const value = getValueByPath(data, field.path);
        const result = validateField(value, field);

        if (!result.valid) {
            errors[field.path] = result.errors;
            isValid = false;
        }
    }

    return { valid: isValid, errors };
}

/**
 * Get all available schemas (for UI display)
 */
export function getAllSchemas(): ExtractionSchema[] {
    return schemaRegistry;
}

/**
 * Get schemas for a specific document type
 */
export function getSchemasForType(documentType: string): ExtractionSchema[] {
    return schemaRegistry.filter(s => s.documentType === documentType);
}
