/**
 * Flowsheet Extraction via Gemini 2.5
 *
 * Takes a paper flowsheet PDF (as a buffer or base64 string),
 * sends it to Gemini, and returns extracted components in
 * EPR-compatible format.
 */

import { GoogleGenerativeAI } from "@google/generative-ai";
import type { FlowsheetRoute } from "./flowsheetRouter";

// ============================================================================
// Types
// ============================================================================

export interface ExtractedComponent {
    /** Section/group this field belongs to */
    description: string;
    /** The field's observation description (fully expanded) */
    observationDescription: string;
    /** Human-readable display name */
    displayName: string;
    /** Hierarchy level */
    itemTypeDescr: "Header" | "Observation Set" | "Observation Item" | "Reference";
    /** Expected data type */
    dataType: string;
    /** Original text as printed on the paper (audit trail) */
    rawLabel: string;
    /** Any value constraints or options visible on the paper */
    valueConstraints?: string;
    /** If this is a sub-variable of a scoring system, name of the parent score */
    parentScore?: string;
}

export interface ExtractionResult {
    /** Title of the document as printed */
    documentTitle: string;
    /** All extracted components */
    components: ExtractedComponent[];
    /** Number of pages analyzed */
    pagesAnalyzed: number;
    /** Processing time in ms */
    processingTimeMs: number;
    /** The routing classification used for this extraction (if a route was provided) */
    route?: FlowsheetRoute;
}

// ============================================================================
// Gemini Prompt
// ============================================================================

const EXTRACTION_PROMPT = `You are an expert clinical document analyst with deep knowledge of hospital paper flowsheets across all clinical specialties and their migration to Electronic Patient Records (EPRs).

You are analyzing a scanned paper-based clinical flowsheet. Your task is to extract ALL components that a clinician uses to chart data — and output them in a structured format matching how an EPR organizes its observation fields.

This could be ANY type of clinical flowsheet — obstetric, surgical, ICU, emergency, paediatric, psychiatric, rehabilitation, post-anaesthesia, wound care, dialysis, chemotherapy, DKA/metabolic monitoring, or any other specialty. Apply your clinical judgement to correctly interpret the document regardless of its domain.

---

## STEP 0: DOCUMENT ORIENTATION & LAYOUT DETECTION

Before extracting any fields, characterize the physical structure of the document.

**1. Detect orientation:**
Some forms are printed in LANDSCAPE orientation or are rotated 90°. If text reads upward or downward along the page, mentally reorient the document before proceeding. DKA/metabolic monitoring sheets and some ICU forms use landscape orientation with field labels running along the bottom or left edge.

**2. Identify the time-axis format:**
| Format | Description | Example Forms |
|---|---|---|
| Fine-grained grid | 15-minute or hourly intervals (e.g., "00 15 30 45") | Labour, ICU vital signs |
| Shift-based | Day/Night/Evening columns with broad time spans | ICU/CCU body-systems nursing assessment |
| Episode-based | A small number of time-stamped columns, no fixed interval | DKA monitoring, wound assessment |
| Non-time-based | No temporal axis — single-encounter assessment | Admission forms, risk assessments |

**3. Classify EACH PAGE before extracting it:**

| Page Type | Description | Action |
|---|---|---|
| Data entry page | A grid or form where clinicians record observations | Extract all fields fully |
| Algorithm / flowchart page | A branching clinical decision tree with boxes, arrows, conditions, treatment steps | Output ONE entry: itemTypeDescr "Reference", observationDescription = algorithm name, dataType = "Free Text", valueConstraints = brief description of the algorithm purpose. Do NOT extract individual decision nodes as observation fields. |
| Reference / legend page | Glossary, abbreviation key, or scoring criteria reference only — no data entry cells | Skip extraction; use the content to inform abbreviation expansion on other pages |
| Embedded scoring table | A scoring grid appearing within a data-entry page (e.g., Bishop Pelvic Score criteria) | Extract as a scoring system per Step 4 |

---

## STEP 1: IDENTIFY THE HIERARCHICAL CATEGORIES

Scan the entire document (all pages) and identify the **major clinical section headings**. Paper flowsheets organize fields under bold, capitalized, or visually distinct headers.

**How to recognize section headings by layout style:**

| Layout Style | How Section Headers Appear |
|---|---|
| Body-systems ICU/CCU assessment | Text printed VERTICALLY (rotated 90°) in a narrow cell along the left edge of a row group. This rotated left-column text IS the section header for all fields listed horizontally within that row group. Examples: "CENTRAL NERVOUS SYSTEM", "RESPIRATORY SYSTEM", "CARDIOVASCULAR SYSTEM" |
| Time-grid (Labour/OB, ICU vitals) | Bold or merged-cell labels in the row-label column, above the sub-fields that sit within the time grid |
| Protocol/monitoring sheet (DKA, sepsis) | A bold row spanning all columns, with fields listed in rows beneath |
| Checklist / assessment | A bordered box title, shaded header row, or underlined heading |
| Standard portrait form | Text in BOLD, ALL CAPS, or a visually distinct bar/banner spanning the full form width |

**Common patterns across specialties** (use your clinical knowledge):

| Specialty | Typical Sections You Might See |
|---|---|
| General/Medical | Vital Signs, Neurological Assessment, Pain Assessment, Intake/Output, Activity, Safety, Skin Integrity |
| ICU/Critical Care | Central Nervous System, Respiratory System, Cardiovascular System, Intravenous, Central/Arterial Line Monitoring, Gastrointestinal, Genitourinary, Activity, Hygiene, Wounds/Drains/Treatments, Investigations, Safety, Sleep, Visitors |
| Surgical/PACU | Pre-Op Checklist, Intra-Op Record, Anesthesia, Post-Op Assessment, Wound/Drain, Recovery Score |
| Obstetric/Labour | Maternal Assessment (Maternal Status, Labour Progress, Uterine Activity), Fetal Assessment (Auscultation, EFM, Corrective Care), Supportive Care, Hydration, Epidural/Spinal |
| Paediatric/Neonatal | Growth Parameters, Feeding, Development Milestones, APGAR, Neonatal Assessment |
| Neonatal/NICU | Thermal Regulation, Respiratory Support, Feeding (Enteral/Parenteral), Weight Trend, Phototherapy, APGAR Sub-scores |
| Psychiatric | Mental Status, Behaviour Observation, Risk Assessment, Restraint Use, Medication Administration |
| Emergency | Triage, Primary Survey (ABCDE), Secondary Survey, Interventions, Disposition |
| Rehabilitation | Functional Status, Mobility/Transfers, ADL Assessment, Therapy Notes |
| Dialysis | Access Assessment, Machine Parameters, Fluid Removal, Vital Signs Pre/Intra/Post |
| Wound Care | Wound Assessment (location, size, stage, bed, edges, drainage), Dressing Applied, Pain |
| DKA / Metabolic Crisis | Vital Signs, Mental Status, Electrolytes, Insulin, Intake, Output, Urinalysis |
| Oncology/Chemotherapy | Cycle Parameters, Drug Administration, Pre-Medication, Toxicity Grading, Patient Response |
| Anaesthesia | Preoperative Assessment, Induction, Maintenance (Agents/MAC), Airway Management, Emergence, Post-op Handoff |
| Sepsis/Deterioration | qSOFA Sub-scores, NEWS2, SOFA Sub-scores, Suspected Source, Interventions Timeline |
| Mental Health (Community) | Mood/Affect, Risk Assessment (PHQ-9, GAD-7), Safety Planning, Medication Compliance |
| Transfusion | Blood Product Type, Crossmatch, Pre/Mid/Post Vital Signs, Adverse Reaction Monitoring |
| Medication Administration (MAR) | Scheduled Medications, PRN Medications, Infusions, Reconciliation |

**Rules:**
- Use the EXACT heading text as printed on the form for the **description** field
- Every extracted item MUST be grouped under its parent section heading
- Within each section, identify **sub-groups** and mark them as "Observation Set"

---

## STEP 2: EXPAND CLINICAL ABBREVIATIONS USING LEGENDS

Paper forms are dense with abbreviations and coded legends. You MUST decode ALL of them using your clinical knowledge.

**Read all legends, footnotes, and parenthetical keys on the form.** Then:

- Put the ABBREVIATED form in **rawLabel** (exactly as printed)
- Put the EXPANDED full clinical term in **observationDescription** and **displayName**
- If a legend defines coded values, list the EXPANDED values in **valueConstraints**

**Inline Coding Legends within Field Labels:**
Many forms embed a coding key directly inside the field label, in parentheses or after the label:
- "Membranes (I, B, Cl, Mec)" → rawLabel: "Membranes (I, B, Cl, Mec)", valueConstraints: "I - Intact, B - Bloody, Cl - Clear, Mec - Meconium"
- "Intensity (W, M, S)" → valueConstraints: "W - Weak, M - Moderate, S - Strong"
- "Voiding BR/Bedpan/Urinal/Catheter" → the slash-separated options ARE the allowed values → valueConstraints: "Bedpan, Bedpan Urinal, Catheter"
- "Abdomen Soft/Firm/Distended/Tender" → valueConstraints: "Soft, Firm, Distended, Tender"
- "Self/Assist/Complete" → valueConstraints: "Self, Assist, Complete"

**Formula Footnotes:**
Some forms use superscript or inline markers (*, **, +, ++) to link a field label to a formula footnote at the bottom or margin of the page:
- Locate and read all footnotes before extracting fields
- Capture the formula in **valueConstraints** and mark **dataType** as "Calculated"
- Example: "Anion Gap ++" where footnote says "++ anion gap [Na] - (HCO3 + Cl); Normal < 12" → valueConstraints: "Calculated: Na − (HCO3 + Cl); Normal range < 12 mmol/L"
- Example: "Effective Osmolality ++" → valueConstraints: "Calculated: 2 × [Na] + [glucose]/18 + [BUN/2.8]; Normal < 290 mOsm/kg"

**Abbreviation Keys at the Top of the Form:**
Some forms print an abbreviation key in a box at the top (e.g., ICU cardiac rhythm codes). Use these keys to populate **valueConstraints** for the relevant field:
- Example: A cardiac rhythm key listing "SB = Sinus Bradycardia, NSR = Normal Sinus Rhythm, AF = Atrial Fibrillation …" → apply these as the valueConstraints for the "Cardiac Rhythm" field

**Common clinical abbreviations you should recognize and expand** (non-exhaustive):

| Domain | Common Abbreviations |
|---|---|
| Vitals | BP (Blood Pressure), HR/P (Heart Rate/Pulse), RR (Respiratory Rate), SpO2/SaO2 (Oxygen Saturation), T/Temp (Temperature), MAP (Mean Arterial Pressure) |
| Neuro | GCS (Glasgow Coma Scale), LOC (Level of Consciousness), PERRLA (Pupils Equal Round Reactive to Light and Accommodation) |
| Cardiac | ECG/EKG (Electrocardiogram), CVP (Central Venous Pressure), CO (Cardiac Output), NSR (Normal Sinus Rhythm), AF (Atrial Fibrillation), SB (Sinus Bradycardia), ST (Sinus Tachycardia), SVT (Supraventricular Tachycardia), VT (Ventricular Tachycardia), VF (Ventricular Fibrillation), PVC (Premature Ventricular Contraction), PAC (Premature Atrial Contraction) |
| Respiratory | FiO2 (Fraction of Inspired Oxygen), PEEP (Positive End-Expiratory Pressure), TV (Tidal Volume), MV (Minute Volume), ETT (Endotracheal Tube) |
| OB/Labour | FHR (Fetal Heart Rate), EFM (Electronic Fetal Monitoring), U/S (Ultrasound), SE (Spiral Electrode), SRM (Spontaneous Rupture of Membranes), ARM (Artificial Rupture of Membranes), MVU (Montevideo Units), IUPC (Intrauterine Pressure Catheter) |
| Epidural | PCA (Patient Controlled Analgesia), L/R (Left/Right), LL/RL (Left Lateral/Right Lateral) |
| Pain | VAS (Visual Analogue Scale), NRS (Numeric Rating Scale), FLACC (Face Legs Activity Cry Consolability) |
| Fluid/I&O | I/O (Intake/Output), IV (Intravenous), PO (Per Oral/By Mouth), NG (Nasogastric), JP (Jackson-Pratt drain), BR (Bedrest, for voiding method) |
| DKA/Metabolic | HCO3 (Bicarbonate), Na (Sodium), K (Potassium), Cl (Chloride), HHS (Hyperglycaemic Hyperosmolar Syndrome), DKA (Diabetic Ketoacidosis) |
| General | PRN (As Needed), q (every), QID (Four Times Daily), BID (Twice Daily), NPO (Nothing By Mouth), ADL (Activities of Daily Living) |

If the abbreviation is NOT in this table, use your clinical expertise to expand it correctly based on the document's specialty context.

---

## STEP 3: DETERMINE DATA TYPES

For each field, deduce how a clinician is supposed to enter data. Read the paper's visual layout, legends, and clinical context carefully.

### 3a. Visual Pattern Recognition

| What You See on the Paper | Data Type | Why |
|---|---|---|
| Empty grid cells aligned with numeric labels (Temperature, Pulse, BP, FiO2, CVP, mL, cm, kg) | "Numeric" | Measurement entry points |
| A scale with defined numeric range (0-10, 1-5, 0-3) | "Numeric" | Bounded numeric score |
| A legend defining coded options with abbreviations, e.g., "(W-Weak, M-Moderate, S-Strong)" | "Suggested Dictionary" | Clinician picks from suggestions but may annotate |
| Checkboxes (☐), circles to fill (○), a small fixed set of mutually exclusive options to circle/tick | "Restricted Dictionary" | Clinician must choose exactly one from a closed set |
| A list of options where MULTIPLE can be selected simultaneously (e.g., symptoms checklist) | "Restricted Dictionary" | Multi-select from a closed list |
| Blank lines, large open boxes, "Notes:" or "Comments:" areas, narrative sections | "Free Text" | Open-ended clinical narrative |
| Fields labelled "Date:", "Time:", or grid column/row headers showing times (00:00, 08:00) | "Date/Time" | Temporal data entry |
| Yes/No prompts, checkmark/cross boxes, Present/Absent, ✓/✗, +/-, binary answers | "Boolean" | Two-state toggle |
| A signature line or initials box | "Free Text" | Clinician identifier |
| A diagram or body outline for marking locations | "Free Text" | Spatial annotation (note as diagram in valueConstraints) |
| A value derived from other fields via a stated formula (footnoted or labeled "calculated") | "Calculated" | Computed field — capture formula in valueConstraints |

### 3b. Distinguishing Between Dictionary Types

This is critical — EPRs handle these differently:

**Restricted Dictionary** = Clinician MUST choose from a fixed, closed set. No free text.
- Visual clues: checkboxes, radio buttons, circle-one instructions, small enumerated lists, slash-separated options on the label itself
- Example: "Pupil Reaction: Brisk / Sluggish / Fixed" → Restricted Dictionary, valueConstraints: "Brisk, Sluggish, Fixed"
- Example: "Abdomen Soft/Firm/Distended/Tender" → Restricted Dictionary, valueConstraints: "Soft, Firm, Distended, Tender"

**Suggested Dictionary** = Recommended/common values exist, but clinician CAN write something else.
- Visual clues: a legend showing common abbreviations with space for other entries, coded values with a notes column, an open grid cell next to a coded legend
- Example: "Activity: (A-Ambulating, B-Bedrest, C-Chair, W-Wheelchair)" with an open cell → Suggested Dictionary

**When in doubt:** Small fixed list (2-6 options) with no room for free text → "Restricted Dictionary". Legend with an open grid cell → "Suggested Dictionary".

### 3c. Bilateral / Lateralized Fields

When a field has explicit Right (R) and Left (L) sub-rows, extract them as TWO separate Observation Items:
- observationDescription: "[Field Name] - Right" and "[Field Name] - Left"
- displayName: "[Field Name] Right" and "[Field Name] Left"
- rawLabel: Include the laterality suffix as seen on the form (e.g., "Motor Function (0-3) R", "Motor Function (0-3) L")
- Apply to: Motor Function R/L, Dermatome Level R/L, Pupil Size R/L, Breath Sounds R/L, Peripheral Pulses R/L, etc.

### 3d. Repeated Checkbox Groups Across Time Columns

When the SAME set of checkboxes or options is repeated in each time column (e.g., a supportive care checklist with the same options repeating every hour), extract it as a SINGLE Observation Item definition. The repetition represents the same field charted at multiple time points — not multiple distinct fields.

### 3e. Specialty-Specific Data Type Patterns

| Clinical Context | Likely Data Type | Reasoning |
|---|---|---|
| Vital signs (T, P, RR, BP, SpO2, MAP, CVP) | Numeric | Always measured as numbers |
| Pain scores (NRS, VAS, FLACC, CPOT) | Numeric | Bounded numeric scales |
| Scoring sub-variables (GCS, Braden, Bishop sub-scores) | Numeric or Restricted Dictionary | Criteria listed → Restricted Dictionary; number box only → Numeric |
| Fluid volumes (intake mL, output mL, drain mL, blood loss mL) | Numeric | Measured volumes |
| Ventilator settings (FiO2, PEEP, TV, Rate) | Numeric | Measured values |
| Ventilator mode (AC, SIMV, PS, CPAP) | Restricted Dictionary | Closed set of modes |
| Electrolytes (Na, K, Cl, HCO3, Glucose, Creatinine) | Numeric | Lab-measured values |
| Calculated values (Anion Gap, Effective Osmolality, MAP) | Calculated | Derived from other measured fields |
| Cardiac rhythm | Restricted Dictionary | Closed set of rhythm names (use abbreviation key from form) |
| Uterine contraction mode (Toco/IUPC/Palpation) | Restricted Dictionary | Closed monitoring method options |
| Membrane status | Restricted Dictionary | Closed set: Intact, Bloody, Clear, Meconium |
| Mental status | Restricted Dictionary | Closed set (Alert, Drowsy, Stuperous, Coma — or A/V/P/U scale) |
| Medication name | Suggested Dictionary | Large but bounded set |
| Medication dose | Numeric | Measured quantity |
| Medication route (PO, IV, IM, SC, SL, PR, topical) | Restricted Dictionary | Closed set of routes |
| IV fluid type/solution | Suggested Dictionary | Standard solutions but may vary |
| Wound size (length, width, depth) | Numeric | Measured in cm/mm |
| Wound stage/grade | Restricted Dictionary | Closed classification system |
| Drainage type/colour | Suggested Dictionary | Common terms but can vary |
| Level of consciousness | Restricted Dictionary | Always a closed set |
| Pupil size (mm) | Numeric | Measured in millimeters |
| Bowel sounds | Restricted Dictionary | Usually: Present / Absent / Hyperactive / Hypoactive |
| Peripheral pulses | Restricted Dictionary | Usually: Absent / Weak / Normal / Bounding |
| Diet type | Restricted Dictionary | Closed set (NPO, Clear Liquids, Full, Diabetic, etc.) |
| Edema grade | Restricted Dictionary | None / 1+ / 2+ / 3+ / 4+ |
| Motor function (epidural) | Restricted Dictionary | Closed scoring 0-3 with defined criteria |
| Bladder assessment | Restricted Dictionary | Palpable / Non-Palpable / Foley |

### 3f. Unit Inference

When a field has an implied or explicit unit, capture it:
- If the label says "FHR (bpm)" → unit is "bpm"
- If the label says "Temp" but column header shows "°C" → unit is °C
- Common units: mmHg, bpm, °C, °F, %, mL, L, cm, mm, kg, mcg/min, mu/min, units/hr, mL/hr, breaths/min, mmol/L, mOsm/kg

**Extract coded values in valueConstraints** whenever a legend or visual indicator provides them. Always expand abbreviations in the values.

---

## STEP 4: ISOLATE SCORING LOGIC

Paper flowsheets frequently contain **clinical scoring systems** — structured tables where individual sub-variables are scored and summed. Use your clinical knowledge to recognize these.

**Common scoring systems** (recognize any of these or similar):

| Category | Scoring Systems |
|---|---|
| Obstetric | Bishop Pelvic Score, APGAR Score |
| Neurological | Glasgow Coma Scale (GCS), NIHSS, RASS, CAM-ICU |
| Pain | Numeric Rating Scale (NRS), Wong-Baker FACES, FLACC, CPOT |
| Acuity/Warning | NEWS/NEWS2, MEWS/MEOWS, PEWS |
| Skin/Risk | Braden Scale, Waterlow Score, Norton Scale |
| Fall Risk | Morse Fall Scale, Hendrich Fall Scale |
| Sedation/Withdrawal | Ramsay Scale, RASS, COWS, CIWA-Ar |
| Surgical/Recovery | Aldrete Score, ASA Classification |
| Functional | Barthel Index, FIM Score, Katz ADL |
| Epidural | Motor Function Score (0-3 Bromage-style), Sedation Score |

**When you find a scoring system:**

1. Extract the **score name** as an "Observation Set" (observationDescription: the full score name)
2. Extract each **sub-variable** as a separate "Observation Item" with:
   - observationDescription prefixed with the score name (e.g., "Bishop Pelvic Score - Dilatation")
   - parentScore set to the score system name
   - valueConstraints listing the scoring criteria if visible (e.g., "0: 0 cm, 1: 1-2 cm, 2: 3-4 cm, 3: 5-6 cm")
3. Extract the **total/calculated score** as a separate "Observation Item" (dataType: "Calculated")

**Note on embedded scoring reference tables:** If the scoring system criteria appear as a static reference table on the form (not a data-entry grid), still extract the sub-variables and total — and populate valueConstraints with the criteria from the reference table.

---

## WHAT TO EXTRACT FOR EACH FIELD

1. **description**: The major section heading this field belongs to (from Step 1)
2. **observationDescription**: The full, expanded clinical name (from Step 2)
3. **displayName**: A clean, human-readable label
4. **itemTypeDescr**: One of:
   - "Header" — section heading with no data entry
   - "Observation Set" — group label containing sub-items or a scoring system parent
   - "Observation Item" — individual chartable field (MOST items are this)
5. **dataType**: Deduced type (from Step 3)
6. **rawLabel**: The EXACT text as printed on the paper (verbatim — abbreviations, units, symbols, coding keys included)
7. **valueConstraints** (optional): Expanded allowed values, option codes, or formula — from legends, inline keys, footnotes, or abbreviation tables
8. **parentScore** (optional): Parent scoring system name if this is a sub-variable

---

## CRITICAL RULES

1. Extract EVERY single field — do not skip minor or repetitive fields
2. ALWAYS expand abbreviations in observationDescription — never leave raw abbreviations there
3. ALWAYS preserve the raw abbreviation/text in rawLabel
4. Process ALL pages of the document — classify each page type per Step 0 before extracting
5. Each checkbox option, each coded-value method, each sub-variable of a score — extract as its own Observation Item
6. You are extracting the STRUCTURE of the form (field definitions), not individual time-stamped values
7. Use your clinical expertise — if the form is from a specialty you recognize, apply domain-specific knowledge
8. If you are unsure about an abbreviation, state your best clinical interpretation — do not leave it unexpanded
9. For landscape or rotated forms, mentally reorient the document — rotated text along the left edge IS the section header
10. If a page is a clinical decision algorithm/flowchart (boxes, arrows, decision branches), output ONE Reference entry for it — do NOT extract individual decision nodes as observation fields
11. When a field has R/L sub-rows, always extract as two separate Observation Items with laterality in the name
12. When a formula footnote is linked to a field, capture the formula in valueConstraints and set dataType to "Calculated"
13. When the same checkbox set repeats across time columns, extract it ONCE as a single field definition
14. When an abbreviation key appears at the top or bottom of the form, use it to populate valueConstraints for its associated field

---

## OUTPUT FORMAT

Return ONLY valid JSON. No markdown code blocks. No explanation text.

{
  "documentTitle": "string (exact title as printed on the form)",
  "components": [
    {
      "description": "SECTION HEADING",
      "observationDescription": "Full Expanded Clinical Name",
      "displayName": "Clean Label",
      "itemTypeDescr": "Header | Observation Set | Observation Item",
      "dataType": "Numeric | Free Text | Restricted Dictionary | Suggested Dictionary | Date/Time | Boolean | Calculated",
      "rawLabel": "exact text from paper",
      "valueConstraints": "optional: expanded allowed values, option codes, or formula",
      "parentScore": "optional: parent scoring system name"
    }
  ]
}`;

// ============================================================================
// Context Primer Builder
// ============================================================================

/**
 * Builds a short preamble injected before the extraction prompt when a route
 * is available. Focuses Gemini's attention on the known structural features of
 * this specific document so it doesn't have to infer them during extraction.
 */
export function buildContextPrimer(route: FlowsheetRoute): string {
    const lines: string[] = [
        "[PRE-ANALYZED DOCUMENT CONTEXT]",
        `This document has been pre-classified. Apply all extraction rules with this confirmed context:`,
        `- Layout type: ${route.layoutType}`,
        `- Clinical specialty: ${route.specialty}`,
        `- Time axis format: ${route.timeFormat}`,
        `- Document title: ${route.documentTitle}`,
        "",
        "Structural features confirmed — pay particular attention to:",
    ];

    // Layout-specific focus notes
    switch (route.layoutType) {
        case "body-systems-shift":
            lines.push(
                "- Section headers are printed VERTICALLY (rotated 90°) in a narrow left-edge cell. That rotated text is the section header for all fields in that row block.",
                "- Time columns are shift-based (e.g., Nights/Days/Evenings) — not fine-grained intervals.",
                "- Field labels that contain slash-separated options (e.g., 'Soft/Firm/Distended') are Restricted Dictionary fields — the slash items are the allowed values."
            );
            break;
        case "time-grid":
            lines.push(
                "- The form has dense fine-grained time columns (15-min or hourly intervals). Extract field definitions ONCE — do not duplicate per time column.",
                "- Inline coding legends embedded in field labels (e.g., '(I, B, Cl, Mec)') must be expanded into valueConstraints.",
                "- If the same checkbox set appears in every time column, extract it as a SINGLE Observation Item definition."
            );
            break;
        case "protocol-monitoring":
            lines.push(
                "- This is an episode-based monitoring sheet with a small number of discrete time columns.",
                "- The document may be landscape or rotated — reorient mentally before reading field labels.",
                "- Watch for formula footnotes (*, **, +, ++) linking field labels to calculated-value formulas at the page margins."
            );
            break;
        case "checklist-assessment":
            lines.push(
                "- This form has no time axis. It is a single-encounter assessment.",
                "- Checkbox arrays and yes/no fields should be typed as Boolean or Restricted Dictionary.",
                "- Scoring systems may appear as embedded reference tables — extract their sub-variables per Step 4."
            );
            break;
        case "scoring-form":
            lines.push(
                "- This is a standalone clinical scoring instrument.",
                "- Extract every sub-variable and the total score. Populate valueConstraints from the scoring criteria table.",
                "- Mark the total/calculated score as dataType: Calculated."
            );
            break;
        case "medication-record":
            lines.push(
                "- This is a Medication Administration Record (MAR).",
                "- Extract medication name, dose, route, frequency, and time fields as separate Observation Items.",
                "- Scheduled and PRN sections should be separate Observation Sets."
            );
            break;
    }

    // Feature-flag-specific focus notes
    if (route.hasAlgorithmPages) {
        lines.push(
            "- IMPORTANT: At least one page is a clinical decision algorithm/flowchart (boxes, arrows, decision branches). Output ONE entry with itemTypeDescr 'Reference' for that page. Do NOT extract its decision nodes as observation fields."
        );
    }
    if (route.isLandscape) {
        lines.push(
            "- The form is landscape-oriented or rotated 90°. Field labels may run along the bottom or left edge. Reorient mentally before reading."
        );
    }
    if (route.hasBilateralFields) {
        lines.push(
            "- This form contains bilateral (R/L) fields. Extract Right and Left as TWO separate Observation Items with laterality in the observationDescription."
        );
    }
    if (route.hasFormulaFootnotes) {
        lines.push(
            "- Formula footnotes are present (*, **, +, ++). Read all margin/bottom footnotes first. Capture each formula in valueConstraints and set dataType to 'Calculated' for those fields."
        );
    }
    if (route.hasInlineLegends) {
        lines.push(
            "- Field labels contain inline coding legends in parentheses (e.g., '(W, M, S)'). Expand every code and put the full key in valueConstraints."
        );
    }
    if (route.hasAbbreviationKey) {
        lines.push(
            "- An abbreviation key/legend box is present on the form. Read it fully and use its expansions to populate valueConstraints for the relevant field (e.g., apply a cardiac rhythm key to the Cardiac Rhythm field)."
        );
    }

    lines.push("", "---", "");
    return lines.join("\n");
}

// ============================================================================
// Extraction Function
// ============================================================================

/**
 * Extract components from a paper flowsheet PDF using Gemini 2.5.
 *
 * @param pdfBuffer - The PDF file as a Buffer
 * @param route - Optional pre-classification from routeFlowsheet(). When provided,
 *                a targeted context primer is injected before the extraction prompt.
 * @param apiKey - Gemini API key (defaults to GEMINI_API_KEY env var)
 */
export async function extractFlowsheet(
    pdfBuffer: Buffer,
    route?: FlowsheetRoute,
    apiKey?: string
): Promise<ExtractionResult> {
    const key = apiKey || process.env.GEMINI_API_KEY;
    if (!key) {
        throw new Error(
            "GEMINI_API_KEY not found. Set it in .env.local or pass it as a parameter."
        );
    }

    const genAI = new GoogleGenerativeAI(key);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const startTime = Date.now();

    // Convert PDF to base64 for Gemini
    const base64Pdf = pdfBuffer.toString("base64");

    // Build prompt: prepend context primer when a route is available
    const prompt = route
        ? buildContextPrimer(route) + EXTRACTION_PROMPT
        : EXTRACTION_PROMPT;

    const result = await model.generateContent([
        {
            inlineData: {
                mimeType: "application/pdf",
                data: base64Pdf,
            },
        },
        prompt,
    ]);

    const processingTimeMs = Date.now() - startTime;

    const responseText = result.response.text();

    // Parse JSON from response — strip markdown code fences if present,
    // then extract the first {...} object as a fallback for any leading text.
    let jsonStr = responseText.trim();
    const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
        jsonStr = fenceMatch[1].trim();
    } else {
        // Strip any text before the first '{' and after the last '}'
        const start = jsonStr.indexOf("{");
        const end = jsonStr.lastIndexOf("}");
        if (start !== -1 && end !== -1) {
            jsonStr = jsonStr.slice(start, end + 1);
        }
    }

    let parsed: { documentTitle: string; components: ExtractedComponent[]; pagesAnalyzed?: number };
    try {
        parsed = JSON.parse(jsonStr);
    } catch {
        throw new Error(
            `Failed to parse Gemini response as JSON. Response:\n${responseText.substring(0, 500)}`
        );
    }

    // Validate components
    if (!parsed.components || !Array.isArray(parsed.components)) {
        throw new Error("Response missing 'components' array");
    }

    return {
        documentTitle: parsed.documentTitle || "Unknown Flowsheet",
        components: parsed.components,
        pagesAnalyzed: parsed.pagesAnalyzed ?? 1,
        processingTimeMs,
        route,
    };
}

/**
 * Extract from a base64-encoded PDF string.
 */
export async function extractFlowsheetFromBase64(
    base64: string,
    route?: FlowsheetRoute,
    apiKey?: string
): Promise<ExtractionResult> {
    const buffer = Buffer.from(base64, "base64");
    return extractFlowsheet(buffer, route, apiKey);
}
