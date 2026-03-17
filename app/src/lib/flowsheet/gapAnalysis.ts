/**
 * Gap Analysis Engine — Semantic Crosswalk
 *
 * Performs a semantic crosswalk between paper flowsheet extractions
 * and EPR EHR build data to identify what needs to be built, updated, or retired.
 *
 * Matching Logic:
 *   1. Semantic Alignment — matches by clinical intent using synonym awareness
 *      (e.g., "Pulse" ↔ "Heart Rate", "BP" ↔ "Blood Pressure")
 *   2. Value Verification — compares paper Input Format vs EPR DataType,
 *      flags incompatible types (e.g., paper expects dictionary, EPR is free-text)
 *   3. Complex Structures — verifies scoring sub-components are individually
 *      represented in the EHR
 *
 * Categorization:
 *   🔴 GAP (Missing in EHR) — paper elements not yet built in EHR
 *   🟡 PARTIAL — possible match needing review (low confidence or type mismatch)
 *   ✅ MATCHED — exists in both with compatible data types
 *   🔵 ORPHANED (EHR Only) — fields in EHR not present on paper form
 *
 * Sort order: GAP → PARTIAL → MATCHED → ORPHANED
 */

import type { ExtractedComponent } from "./extractFlowsheet";
import type { EprObservation } from "./eprSchemaParser";

// ============================================================================
// Types
// ============================================================================

export type GapStatus = "GAP" | "MATCHED" | "PARTIAL" | "ORPHANED";

export interface DataTypeVerification {
    /** Whether data types are compatible */
    compatible: boolean;
    /** Specific issue found, if any */
    issue: string | null;
}

export interface GapReportEntry {
    /** The paper field (null if ORPHANED) */
    paperField: string | null;
    /** The paper section */
    paperSection: string | null;
    /** The paper raw label as printed */
    paperRawLabel: string | null;
    /** The paper's expected data type / input format */
    paperDataType: string | null;
    /** The matched EPR field (null if GAP) */
    eprField: string | null;
    /** The EPR section */
    eprSection: string | null;
    /** The EPR display name (what user sees) */
    eprDisplayName: string | null;
    /** The EPR observation name (backend system code) */
    eprObservationName: string | null;
    /** The EPR data type */
    eprDataType: string | null;
    /** Whether the EPR field requires a pre-defined pick-list */
    eprRequiresPickList: boolean;
    /** Match confidence score (0-1) */
    matchScore: number;
    /** Which EPR column matched */
    matchedVia: string | null;
    /** Data type compatibility check */
    dataTypeCheck: DataTypeVerification;
    /** If from a scoring system, parent score name */
    parentScore: string | null;
    /** Gap status */
    status: GapStatus;
}

export interface GapReport {
    /** Title of the paper document */
    paperTitle: string;
    /** Name of the EPR flowsheet */
    eprFlowsheetName: string;
    /** All gap report entries, sorted: GAP → PARTIAL → MATCHED → ORPHANED */
    entries: GapReportEntry[];
    /** Summary counts */
    summary: {
        totalPaperFields: number;
        totalEprFields: number;
        gaps: number;
        matched: number;
        partial: number;
        orphaned: number;
        dataTypeMismatches: number;
    };
}

// ============================================================================
// Clinical Synonym Map — Semantic Alignment
// ============================================================================

/**
 * Bidirectional clinical synonym groups. If any two terms appear in the
 * same group, they should be considered semantically equivalent.
 */
const CLINICAL_SYNONYM_GROUPS: string[][] = [
    // Vital Signs
    ["pulse", "heart rate", "hr", "pulse rate", "apical pulse", "radial pulse"],
    ["blood pressure", "bp", "systolic bp", "systolic blood pressure"],
    ["respiratory rate", "rr", "respirations", "breathing rate", "resp rate"],
    ["temperature", "temp", "body temperature", "core temperature"],
    ["oxygen saturation", "spo2", "o2 sat", "pulse oximetry", "o2 saturation"],
    ["mean arterial pressure", "map"],
    ["central venous pressure", "cvp"],

    // Cardiac
    ["heart rhythm", "cardiac rhythm", "ecg rhythm", "ekg rhythm"],
    ["electrocardiogram", "ecg", "ekg"],

    // Respiratory
    ["fraction of inspired oxygen", "fio2", "fi02"],
    ["tidal volume", "tv", "vt"],
    ["positive end expiratory pressure", "peep"],
    ["endotracheal tube", "ett", "et tube"],
    ["oxygen delivery", "o2 delivery", "supplemental oxygen"],

    // Neurological
    ["level of consciousness", "loc", "consciousness level", "alertness"],
    ["glasgow coma scale", "gcs", "coma scale"],
    ["pupil size", "pupillary size", "pupils"],

    // Pain
    ["pain score", "pain level", "pain rating", "pain assessment", "pain scale"],
    ["pain location", "location of pain", "site of pain"],

    // OB/Labour
    ["fetal heart rate", "fhr", "fetal heart"],
    ["cervical dilation", "dilation", "dilatation", "cervical dilatation", "cervix dilation"],
    ["cervical effacement", "effacement"],
    ["fetal station", "station", "presenting part station"],
    ["contraction frequency", "contractions", "contraction rate", "ctx frequency"],
    ["contraction intensity", "contraction strength", "ctx intensity"],
    ["contraction duration", "ctx duration"],
    ["rupture of membranes", "rom", "membrane status", "membranes"],
    ["amniotic fluid", "liquor", "fluid colour"],
    ["gestational age", "gest age", "ga", "weeks gestation"],

    // Intake/Output
    ["intake", "fluid intake", "oral intake"],
    ["output", "fluid output", "urine output"],
    ["intravenous", "iv", "iv fluid", "iv infusion"],

    // Wound/Skin
    ["wound size", "wound dimensions", "wound measurement"],
    ["wound stage", "wound grade", "pressure injury stage"],
    ["skin integrity", "skin condition", "skin assessment"],
    ["edema", "oedema", "swelling"],

    // Activity
    ["mobility", "activity level", "ambulatory status", "activity"],
    ["diet", "diet type", "dietary", "nutrition"],
    ["bowel sounds", "bowel assessment", "abdominal sounds", "bs"],
    ["bowel movement", "bm", "stool"],

    // General
    ["allergies", "known allergies", "allergy", "drug allergies"],
    ["weight", "body weight", "patient weight"],
    ["height", "body height", "patient height", "stature"],
];

/**
 * Build a lookup: normalized term → group index
 */
const synonymLookup: Map<string, number> = new Map();
CLINICAL_SYNONYM_GROUPS.forEach((group, idx) => {
    group.forEach((term) => {
        synonymLookup.set(term.toLowerCase().trim(), idx);
    });
});

/**
 * Check if two terms are clinical synonyms.
 */
function areClinicalSynonyms(a: string, b: string): boolean {
    const normA = a.toLowerCase().trim();
    const normB = b.toLowerCase().trim();

    if (normA === normB) return true;

    const groupA = synonymLookup.get(normA);
    const groupB = synonymLookup.get(normB);

    if (groupA !== undefined && groupB !== undefined && groupA === groupB) {
        return true;
    }

    // Also check if either full string contains a synonym match
    for (const [term, group] of synonymLookup.entries()) {
        if (normA.includes(term) || term.includes(normA)) {
            // See if normB shares the same group
            for (const [term2, group2] of synonymLookup.entries()) {
                if (group === group2 && (normB.includes(term2) || term2.includes(normB))) {
                    return true;
                }
            }
        }
    }

    return false;
}

// ============================================================================
// Data Type Compatibility — Value Verification
// ============================================================================

/**
 * Data type compatibility matrix.
 * Key: paper type → Set of compatible EPR types.
 */
const DATA_TYPE_COMPAT: Record<string, Set<string>> = {
    "numeric": new Set(["numeric", "free text"]),
    "free text": new Set(["free text", "numeric", "suggested dictionary", "structured dictionary", "restricted dictionary"]),
    "restricted dictionary": new Set(["restricted dictionary", "suggested dictionary", "structured dictionary"]),
    "suggested dictionary": new Set(["suggested dictionary", "structured dictionary", "restricted dictionary"]),
    "structured dictionary": new Set(["structured dictionary", "suggested dictionary", "restricted dictionary"]),
    "boolean": new Set(["boolean", "restricted dictionary", "suggested dictionary"]),
    "date/time": new Set(["date/time", "free text"]),
};

/**
 * Check data type compatibility between paper input format and EPR data type.
 * Flags issues like: paper asks for a dictionary but EPR is free-text.
 */
function verifyDataTypes(paperType: string | null, eprType: string | null): DataTypeVerification {
    if (!paperType || !eprType) {
        return { compatible: true, issue: null };
    }

    const normPaper = paperType.toLowerCase().trim();
    const normEpr = eprType.toLowerCase().trim();

    // Exact match
    if (normPaper === normEpr) {
        return { compatible: true, issue: null };
    }

    // Check compatibility matrix
    const compatSet = DATA_TYPE_COMPAT[normPaper];
    if (compatSet && compatSet.has(normEpr)) {
        return { compatible: true, issue: null };
    }

    // Specific flaggable issues
    if (
        (normPaper === "restricted dictionary" || normPaper === "suggested dictionary") &&
        normEpr === "free text"
    ) {
        return {
            compatible: false,
            issue: `Paper expects a pick-list (${paperType}) but EHR is built as Free Text — needs a value set`,
        };
    }

    if (normPaper === "numeric" && normEpr !== "numeric" && normEpr !== "free text") {
        return {
            compatible: false,
            issue: `Paper expects Numeric input but EHR uses ${eprType}`,
        };
    }

    if (normPaper === "boolean" && normEpr === "free text") {
        return {
            compatible: false,
            issue: `Paper has Yes/No field but EHR is built as Free Text — needs Boolean or Dictionary`,
        };
    }

    return {
        compatible: false,
        issue: `Type mismatch: Paper (${paperType}) vs EHR (${eprType})`,
    };
}

// ============================================================================
// String Similarity (Jaro-Winkler)
// ============================================================================

function jaroWinkler(s1: string, s2: string): number {
    if (s1 === s2) return 1.0;

    const a = s1.toLowerCase().trim();
    const b = s2.toLowerCase().trim();

    if (a === b) return 1.0;
    if (a.length === 0 || b.length === 0) return 0.0;

    const matchWindow = Math.floor(Math.max(a.length, b.length) / 2) - 1;
    const aMatches = new Array(a.length).fill(false);
    const bMatches = new Array(b.length).fill(false);

    let matches = 0;
    let transpositions = 0;

    for (let i = 0; i < a.length; i++) {
        const start = Math.max(0, i - matchWindow);
        const end = Math.min(i + matchWindow + 1, b.length);

        for (let j = start; j < end; j++) {
            if (bMatches[j] || a[i] !== b[j]) continue;
            aMatches[i] = true;
            bMatches[j] = true;
            matches++;
            break;
        }
    }

    if (matches === 0) return 0.0;

    let k = 0;
    for (let i = 0; i < a.length; i++) {
        if (!aMatches[i]) continue;
        while (!bMatches[k]) k++;
        if (a[i] !== b[k]) transpositions++;
        k++;
    }

    const jaro =
        (matches / a.length + matches / b.length + (matches - transpositions / 2) / matches) / 3;

    let prefix = 0;
    for (let i = 0; i < Math.min(4, Math.min(a.length, b.length)); i++) {
        if (a[i] === b[i]) prefix++;
        else break;
    }

    return jaro + prefix * 0.1 * (1 - jaro);
}

function normalize(s: string): string {
    return s
        .toLowerCase()
        .replace(/\(.*?\)/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Calculate similarity using Jaro-Winkler + clinical synonym awareness.
 * Synonym matches get a guaranteed high score.
 */
function fieldSimilarity(paperField: string, eprField: string): number {
    // Check clinical synonyms first
    if (areClinicalSynonyms(paperField, eprField)) {
        return 0.95; // High confidence synonym match
    }

    const normPaper = normalize(paperField);
    const normEpr = normalize(eprField);

    // Exact normalized match
    if (normPaper === normEpr) return 1.0;

    // Check synonyms on normalized versions too
    if (areClinicalSynonyms(normPaper, normEpr)) {
        return 0.95;
    }

    // One contains the other
    if (normPaper.includes(normEpr) || normEpr.includes(normPaper)) {
        const containScore = Math.min(normPaper.length, normEpr.length) / Math.max(normPaper.length, normEpr.length);
        return Math.max(0.8, containScore);
    }

    // Jaro-Winkler
    return jaroWinkler(normPaper, normEpr);
}

// ============================================================================
// Gap Analysis
// ============================================================================

const MATCHED_THRESHOLD = 0.75;
const PARTIAL_THRESHOLD = 0.55;

/**
 * Run a semantic crosswalk comparing paper flowsheet extractions against
 * EPR EHR build data to identify gaps, matches, and orphaned fields.
 */
export function runGapAnalysis(
    paperComponents: ExtractedComponent[],
    eprObservations: EprObservation[],
    paperTitle: string,
    eprFlowsheetName: string
): GapReport {
    // Filter to Observation Items only
    const paperItems = paperComponents.filter(
        (c) => c.itemTypeDescr === "Observation Item"
    );
    const eprItems = eprObservations.filter(
        (o) => o.itemType === "Observation Item"
    );

    const entries: GapReportEntry[] = [];
    const matchedEprIndices = new Set<number>();

    // For each paper field, search EPR DisplayName and LeftJustifiedLabel
    for (const paperItem of paperItems) {
        let bestScore = 0;
        let bestEprIdx = -1;
        let bestMatchedVia = "";

        for (let i = 0; i < eprItems.length; i++) {
            if (matchedEprIndices.has(i)) continue;

            const epr = eprItems[i];

            // Match against DisplayName
            const s1 = epr.displayName
                ? fieldSimilarity(paperItem.observationDescription, epr.displayName) : 0;

            // Match against LeftJustifiedLabel
            const s2 = epr.leftJustifiedLabel
                ? fieldSimilarity(paperItem.observationDescription, epr.leftJustifiedLabel) : 0;

            // Match paper displayName against EPR DisplayName
            const s3 = epr.displayName
                ? fieldSimilarity(paperItem.displayName, epr.displayName) : 0;

            // Match paper displayName against LeftJustifiedLabel
            const s4 = epr.leftJustifiedLabel
                ? fieldSimilarity(paperItem.displayName, epr.leftJustifiedLabel) : 0;

            // Match against ObservationDescription
            const s5 = epr.observationDescription
                ? fieldSimilarity(paperItem.observationDescription, epr.observationDescription) : 0;

            const scores = [
                { score: s1, via: "DisplayName" },
                { score: s2, via: "LeftJustifiedLabel" },
                { score: s3, via: "DisplayName" },
                { score: s4, via: "LeftJustifiedLabel" },
                { score: s5, via: "ObservationDescription" },
            ];

            const best = scores.reduce((a, b) => (b.score > a.score ? b : a));

            if (best.score > bestScore) {
                bestScore = best.score;
                bestEprIdx = i;
                bestMatchedVia = best.via;
            }
        }

        // Determine status
        if (bestScore >= MATCHED_THRESHOLD && bestEprIdx >= 0) {
            const epr = eprItems[bestEprIdx];
            matchedEprIndices.add(bestEprIdx);

            const dtCheck = verifyDataTypes(paperItem.dataType, epr.dataType);

            // If data types are incompatible, downgrade to PARTIAL
            const status: GapStatus = dtCheck.compatible ? "MATCHED" : "PARTIAL";

            entries.push({
                paperField: paperItem.observationDescription,
                paperSection: paperItem.description,
                paperRawLabel: paperItem.rawLabel,
                paperDataType: paperItem.dataType,
                eprField: epr.observationDescription || epr.displayName,
                eprSection: epr.sectionName,
                eprDisplayName: epr.displayName,
                eprObservationName: epr.observationName,
                eprDataType: epr.dataType,
                eprRequiresPickList: epr.requiresPickList,
                matchScore: bestScore,
                matchedVia: bestMatchedVia,
                dataTypeCheck: dtCheck,
                parentScore: paperItem.parentScore || null,
                status,
            });
        } else if (bestScore >= PARTIAL_THRESHOLD && bestEprIdx >= 0) {
            const epr = eprItems[bestEprIdx];
            matchedEprIndices.add(bestEprIdx);

            const dtCheck = verifyDataTypes(paperItem.dataType, epr.dataType);

            entries.push({
                paperField: paperItem.observationDescription,
                paperSection: paperItem.description,
                paperRawLabel: paperItem.rawLabel,
                paperDataType: paperItem.dataType,
                eprField: epr.observationDescription || epr.displayName,
                eprSection: epr.sectionName,
                eprDisplayName: epr.displayName,
                eprObservationName: epr.observationName,
                eprDataType: epr.dataType,
                eprRequiresPickList: epr.requiresPickList,
                matchScore: bestScore,
                matchedVia: bestMatchedVia,
                dataTypeCheck: dtCheck,
                parentScore: paperItem.parentScore || null,
                status: "PARTIAL",
            });
        } else {
            // GAP — Missing in EHR
            entries.push({
                paperField: paperItem.observationDescription,
                paperSection: paperItem.description,
                paperRawLabel: paperItem.rawLabel,
                paperDataType: paperItem.dataType,
                eprField: null,
                eprSection: null,
                eprDisplayName: null,
                eprObservationName: null,
                eprDataType: null,
                eprRequiresPickList: false,
                matchScore: bestScore,
                matchedVia: null,
                dataTypeCheck: { compatible: true, issue: null },
                parentScore: paperItem.parentScore || null,
                status: "GAP",
            });
        }
    }

    // ORPHANED — In EHR but not on paper form
    for (let i = 0; i < eprItems.length; i++) {
        if (matchedEprIndices.has(i)) continue;

        const epr = eprItems[i];
        entries.push({
            paperField: null,
            paperSection: null,
            paperRawLabel: null,
            paperDataType: null,
            eprField: epr.observationDescription || epr.displayName,
            eprSection: epr.sectionName,
            eprDisplayName: epr.displayName,
            eprObservationName: epr.observationName,
            eprDataType: epr.dataType,
            eprRequiresPickList: epr.requiresPickList,
            matchScore: 0,
            matchedVia: null,
            dataTypeCheck: { compatible: true, issue: null },
            parentScore: null,
            status: "ORPHANED",
        });
    }

    // Sort: GAP → PARTIAL → MATCHED → ORPHANED
    const statusOrder: Record<GapStatus, number> = {
        GAP: 0,
        PARTIAL: 1,
        MATCHED: 2,
        ORPHANED: 3,
    };

    entries.sort((a, b) => {
        const orderDiff = statusOrder[a.status] - statusOrder[b.status];
        if (orderDiff !== 0) return orderDiff;
        return (a.paperField || a.eprField || "").localeCompare(
            b.paperField || b.eprField || ""
        );
    });

    // Summary
    const gaps = entries.filter((e) => e.status === "GAP").length;
    const matched = entries.filter((e) => e.status === "MATCHED").length;
    const partial = entries.filter((e) => e.status === "PARTIAL").length;
    const orphaned = entries.filter((e) => e.status === "ORPHANED").length;
    const dataTypeMismatches = entries.filter((e) => !e.dataTypeCheck.compatible).length;

    return {
        paperTitle,
        eprFlowsheetName,
        entries,
        summary: {
            totalPaperFields: paperItems.length,
            totalEprFields: eprItems.length,
            gaps,
            matched,
            partial,
            orphaned,
            dataTypeMismatches,
        },
    };
}
