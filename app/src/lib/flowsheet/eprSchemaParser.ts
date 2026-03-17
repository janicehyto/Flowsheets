/**
 * EPR Schema Parser
 *
 * Reads an EPR Excel export (18-column format) and parses it into
 * a hierarchical structure: Header → Observation Set → Observation Item.
 *
 * Key columns used:
 *   - ItemTypeDescr (col G/6): Header | Observation Set | Observation Item
 *   - DisplayName (col D/3): What the user sees in the EPR
 *   - ObservationName (col J/9): Backend system code
 *   - LeftJustifiedLabel (col M/12): Alternative display label for matching
 *   - DataType (col L/11): Free Text | Numeric | Suggested Dictionary | etc.
 *   - DisplaySequence (col R/17): Ordering in the digital interface
 */

import * as XLSX from "xlsx";

// ============================================================================
// Types
// ============================================================================

export type ItemType = "Header" | "Observation Set" | "Observation Item";

export interface EprObservation {
    /** Flowsheet name, e.g., "Obstetrical and Labour Record" */
    flowsheetName: string;
    /** Section/group description, e.g., "Evaluation", "Gestational Age" */
    sectionName: string;
    /** The specific field description, e.g., "Type of Evaluation" */
    observationDescription: string;
    /** What the user sees in the EPR interface */
    displayName: string;
    /** Alternative display label (often same as DisplayName) */
    leftJustifiedLabel: string;
    /** Right-justified label */
    rightJustifiedLabel: string;
    /** Backend system code, e.g., "cd WH Evaluation Type SD" */
    observationName: string;
    /** Hierarchy level */
    itemType: ItemType;
    /** Data type: "Free Text", "Numeric", "Suggested Dictionary", etc. */
    dataType: string;
    /** Whether this field requires a pre-defined pick-list */
    requiresPickList: boolean;
    /** Document name reference */
    documentName: string;
    /** Display ordering in the digital interface */
    displaySequence: number;
}

/** A hierarchical node for Header → Set → Item structure */
export interface EprHierarchyNode {
    observation: EprObservation;
    children: EprHierarchyNode[];
}

export interface EprParseResult {
    /** Name of the flowsheet (from column A) */
    flowsheetName: string;
    /** All parsed observations (flat list, sorted by DisplaySequence) */
    observations: EprObservation[];
    /** Just the Observation Items (individual data entry fields) */
    observationItems: EprObservation[];
    /** Hierarchical structure: Header → Set → Item */
    hierarchy: EprHierarchyNode[];
    /** Flat list of unique DisplayName values for matching */
    displayNames: string[];
    /** Flat list of unique LeftJustifiedLabel values for matching */
    leftJustifiedLabels: string[];
    /** Fields that require pick-lists (Suggested/Structured Dictionary) */
    pickListFields: EprObservation[];
}

// ============================================================================
// Column index mapping (0-based) for the 18-column EPR format
// ============================================================================

const COL = {
    NAME: 0,                  // A: Flowsheet name
    DESCRIPTION: 1,           // B: Section/group description
    OBS_DESCRIPTION: 2,       // C: Observation description
    DISPLAY_NAME: 3,          // D: Display name (what user sees)
    INTERNAL_NAME: 4,         // E: Internal name
    INTERNAL_DESC: 5,         // F: Internal description
    ITEM_TYPE: 6,             // G: ItemTypeDescr
    DOC_NAME: 7,              // H: Document name
    DOC_TYPE: 8,              // I: Document type
    OBS_NAME: 9,              // J: Observation name (backend code)
    OBS_DESCRIPTION_2: 10,    // K: Observation description (duplicate)
    DATA_TYPE: 11,            // L: Data type
    LEFT_JUSTIFIED_LABEL: 12, // M: LeftJustifiedLabel
    RIGHT_JUSTIFIED_LABEL: 13,// N: RightJustifiedLabel
    DISPLAY_NAME_2: 14,       // O: Display name (duplicate)
    ON_CHANGE_MLM: 15,        // P: OnChangeMLM
    AUTO_ENTER_MLM: 16,       // Q: AutoEnterMLMName
    DISPLAY_SEQ: 17,          // R: Display sequence
} as const;

/** Data types that require pre-defined pick-lists */
const PICK_LIST_DATA_TYPES = new Set([
    "Suggested Dictionary",
    "Structured Dictionary",
    "Restricted Dictionary",
]);

// ============================================================================
// Parser
// ============================================================================

/**
 * Parse an EPR Excel file from a file path.
 */
export function parseEprExcel(
    filePath: string,
    sheetName?: string
): EprParseResult {
    const workbook = XLSX.readFile(filePath);
    return parseWorkbook(workbook, sheetName);
}

/**
 * Parse an EPR Excel from a Buffer (no temp file needed).
 */
export function parseEprExcelFromBuffer(
    buffer: Buffer,
    sheetName?: string
): EprParseResult {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    return parseWorkbook(workbook, sheetName);
}

function parseWorkbook(
    workbook: XLSX.WorkBook,
    sheetName?: string
): EprParseResult {
    const targetSheet = sheetName || workbook.SheetNames[0];
    const sheet = workbook.Sheets[targetSheet];

    if (!sheet) {
        throw new Error(
            `Sheet "${targetSheet}" not found. Available: ${workbook.SheetNames.join(", ")}`
        );
    }

    const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: "",
    });

    // Skip header row
    const dataRows = rows.slice(1);

    const observations: EprObservation[] = [];
    let flowsheetName = "";

    const cleanStr = (s: string) => (s === "NULL" || s === undefined ? "" : s);

    for (const row of dataRows) {
        const cells = row as string[];

        // Skip empty rows
        const nonEmpty = cells.filter((c) => c !== "" && c !== "NULL").length;
        if (nonEmpty === 0) continue;

        const name = String(cells[COL.NAME] || "").trim();
        const description = cleanStr(String(cells[COL.DESCRIPTION] || "").trim());
        const obsDescription = cleanStr(String(cells[COL.OBS_DESCRIPTION] || "").trim());
        const displayName = cleanStr(String(cells[COL.DISPLAY_NAME] || "").trim());
        const itemTypeRaw = String(cells[COL.ITEM_TYPE] || "").trim();
        const documentName = cleanStr(String(cells[COL.DOC_NAME] || "").trim());
        const obsName = cleanStr(String(cells[COL.OBS_NAME] || "").trim());
        const dataType = cleanStr(String(cells[COL.DATA_TYPE] || "").trim());
        const leftLabel = cleanStr(String(cells[COL.LEFT_JUSTIFIED_LABEL] || "").trim());
        const rightLabel = cleanStr(String(cells[COL.RIGHT_JUSTIFIED_LABEL] || "").trim());
        const displaySeq = Number(cells[COL.DISPLAY_SEQ]) || 0;

        // Set flowsheet name from first non-empty row
        if (!flowsheetName && name) {
            flowsheetName = cleanStr(name);
        }

        // Normalize item type
        let itemType: ItemType = "Observation Item";
        if (itemTypeRaw === "Header") itemType = "Header";
        else if (itemTypeRaw === "Observation Set") itemType = "Observation Set";
        else if (itemTypeRaw === "Observation Item") itemType = "Observation Item";

        // Flag fields requiring pick-lists
        const requiresPickList = PICK_LIST_DATA_TYPES.has(dataType);

        observations.push({
            flowsheetName: cleanStr(name) || flowsheetName,
            sectionName: description,
            observationDescription: obsDescription,
            displayName,
            leftJustifiedLabel: leftLabel,
            rightJustifiedLabel: rightLabel,
            observationName: obsName,
            itemType,
            dataType,
            requiresPickList,
            documentName,
            displaySequence: displaySeq,
        });
    }

    // Sort by DisplaySequence (exact order in the digital interface)
    observations.sort((a, b) => a.displaySequence - b.displaySequence);

    // Filter to just Observation Items (actual data entry points)
    const observationItems = observations.filter(
        (o) => o.itemType === "Observation Item"
    );

    // Build hierarchical structure: Header → Set → Item
    const hierarchy = buildHierarchy(observations);

    // Flat label lists for gap matching
    const displayNames = [
        ...new Set(
            observationItems
                .map((o) => o.displayName)
                .filter((n) => n.length > 0)
        ),
    ];

    const leftJustifiedLabels = [
        ...new Set(
            observationItems
                .map((o) => o.leftJustifiedLabel)
                .filter((n) => n.length > 0)
        ),
    ];

    // Fields requiring pick-lists
    const pickListFields = observationItems.filter((o) => o.requiresPickList);

    return {
        flowsheetName,
        observations,
        observationItems,
        hierarchy,
        displayNames,
        leftJustifiedLabels,
        pickListFields,
    };
}

/**
 * Build a hierarchical tree from flat observations sorted by DisplaySequence.
 *
 * Structure: Header → Observation Set → Observation Item
 *
 * Each Header becomes a top-level node. Observation Sets nest under the
 * most recent Header. Observation Items nest under the most recent Set
 * (or directly under Header if no Set exists).
 */
function buildHierarchy(observations: EprObservation[]): EprHierarchyNode[] {
    const tree: EprHierarchyNode[] = [];
    let currentHeader: EprHierarchyNode | null = null;
    let currentSet: EprHierarchyNode | null = null;

    for (const obs of observations) {
        const node: EprHierarchyNode = { observation: obs, children: [] };

        if (obs.itemType === "Header") {
            tree.push(node);
            currentHeader = node;
            currentSet = null;
        } else if (obs.itemType === "Observation Set") {
            if (currentHeader) {
                currentHeader.children.push(node);
            } else {
                tree.push(node);
            }
            currentSet = node;
        } else {
            // Observation Item — nest under Set if available, else under Header
            if (currentSet) {
                currentSet.children.push(node);
            } else if (currentHeader) {
                currentHeader.children.push(node);
            } else {
                tree.push(node);
            }
        }
    }

    return tree;
}

/**
 * Get a grouped view of EPR observations by section.
 */
export function groupBySection(
    observations: EprObservation[]
): Record<string, EprObservation[]> {
    const groups: Record<string, EprObservation[]> = {};

    for (const obs of observations) {
        const section = obs.sectionName || "Ungrouped";
        if (!groups[section]) groups[section] = [];
        groups[section].push(obs);
    }

    return groups;
}
