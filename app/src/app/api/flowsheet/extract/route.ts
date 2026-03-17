/**
 * POST /api/flowsheet/extract
 *
 * Accepts a PDF file upload and an EPR Excel upload,
 * routes the PDF to classify its structure, extracts components via Gemini,
 * parses the EPR Excel, runs gap analysis, and returns the report.
 *
 * Optional form fields for manual routing override:
 *   layoutType  - e.g. "body-systems-shift" | "time-grid" | "protocol-monitoring" | ...
 *   specialty   - e.g. "icu-critical-care" | "obstetric-labour" | "dka-metabolic" | ...
 *
 * When both are omitted, the router auto-detects the document structure.
 * When either is provided, the router call is skipped and the override is used directly.
 */

import { NextRequest, NextResponse } from "next/server";
import { extractFlowsheet } from "@/lib/flowsheet/extractFlowsheet";
import { parseEprExcelFromBuffer } from "@/lib/flowsheet/eprSchemaParser";
import { runGapAnalysis } from "@/lib/flowsheet/gapAnalysis";
import {
    routeFlowsheet,
    type FlowsheetRoute,
    type LayoutType,
    type FlowsheetSpecialty,
} from "@/lib/flowsheet/flowsheetRouter";

export const maxDuration = 120; // Extended to allow router + extraction Gemini calls

export async function POST(request: NextRequest) {
    try {
        const formData = await request.formData();

        const pdfFile = formData.get("pdf") as File | null;
        const eprFile = formData.get("epr") as File | null;
        const layoutTypeOverride = formData.get("layoutType") as string | null;
        const specialtyOverride = formData.get("specialty") as string | null;

        if (!pdfFile) {
            return NextResponse.json(
                { error: "Missing PDF file. Upload a paper flowsheet PDF." },
                { status: 400 }
            );
        }

        if (!eprFile) {
            return NextResponse.json(
                { error: "Missing EPR Excel file. Upload an EPR export (.xlsx)." },
                { status: 400 }
            );
        }

        // Validate file types
        if (!pdfFile.name.toLowerCase().endsWith(".pdf")) {
            return NextResponse.json(
                { error: "Paper flowsheet must be a PDF file." },
                { status: 400 }
            );
        }

        if (
            !eprFile.name.toLowerCase().endsWith(".xlsx") &&
            !eprFile.name.toLowerCase().endsWith(".xls")
        ) {
            return NextResponse.json(
                { error: "EPR file must be an Excel file (.xlsx or .xls)." },
                { status: 400 }
            );
        }

        // Read files into buffers
        const pdfBuffer = Buffer.from(await pdfFile.arrayBuffer());
        const eprBuffer = Buffer.from(await eprFile.arrayBuffer());

        // Step 1: Parse EPR Excel
        const eprResult = parseEprExcelFromBuffer(eprBuffer);

        // Step 2: Route — auto-detect or use manual override
        let route: FlowsheetRoute;
        if (layoutTypeOverride || specialtyOverride) {
            // Manual override: build a minimal route from provided values and skip the
            // router Gemini call. All structural feature flags default to false; the
            // context primer will still fire based on layoutType and specialty.
            route = {
                layoutType: (layoutTypeOverride as LayoutType) ?? "unknown",
                specialty: (specialtyOverride as FlowsheetSpecialty) ?? "unknown",
                timeFormat: "non-time-based",
                hasAlgorithmPages: false,
                isLandscape: false,
                hasBilateralFields: false,
                hasFormulaFootnotes: false,
                hasInlineLegends: false,
                hasAbbreviationKey: false,
                documentTitle: pdfFile.name.replace(/\.pdf$/i, ""),
                confidence: 1,
                routingTimeMs: 0,
            };
        } else {
            // Auto-detect: lightweight first Gemini pass
            route = await routeFlowsheet(pdfBuffer);
        }

        // Step 3: Extract from PDF via Gemini (with context primer from route)
        const extractionResult = await extractFlowsheet(pdfBuffer, route);

        // Step 4: Run gap analysis
        const gapReport = runGapAnalysis(
            extractionResult.components,
            eprResult.observationItems,
            extractionResult.documentTitle,
            eprResult.flowsheetName
        );

        return NextResponse.json({
            success: true,
            route: {
                layoutType: route.layoutType,
                specialty: route.specialty,
                timeFormat: route.timeFormat,
                hasAlgorithmPages: route.hasAlgorithmPages,
                isLandscape: route.isLandscape,
                hasBilateralFields: route.hasBilateralFields,
                hasFormulaFootnotes: route.hasFormulaFootnotes,
                hasInlineLegends: route.hasInlineLegends,
                hasAbbreviationKey: route.hasAbbreviationKey,
                documentTitle: route.documentTitle,
                confidence: route.confidence,
                routingTimeMs: route.routingTimeMs,
                wasManualOverride: !!(layoutTypeOverride || specialtyOverride),
            },
            extraction: {
                documentTitle: extractionResult.documentTitle,
                componentsCount: extractionResult.components.length,
                components: extractionResult.components,
                processingTimeMs: extractionResult.processingTimeMs,
            },
            epr: {
                flowsheetName: eprResult.flowsheetName,
                totalObservations: eprResult.observations.length,
                totalItems: eprResult.observationItems.length,
            },
            gapReport: {
                entries: gapReport.entries,
                summary: gapReport.summary,
            },
        });
    } catch (error) {
        console.error("Extraction error:", error);

        const message =
            error instanceof Error ? error.message : "Unknown error occurred";

        return NextResponse.json({ error: message }, { status: 500 });
    }
}
