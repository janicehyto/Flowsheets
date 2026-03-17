"use client";

import { useState, useCallback } from "react";
import { GapReportTable } from "@/components/GapReportTable";

interface GapEntry {
    paperField: string | null;
    paperSection: string | null;
    paperRawLabel: string | null;
    paperDataType: string | null;
    eprField: string | null;
    eprSection: string | null;
    eprDisplayName: string | null;
    eprObservationName: string | null;
    eprDataType: string | null;
    eprRequiresPickList: boolean;
    matchScore: number;
    matchedVia: string | null;
    dataTypeCheck: { compatible: boolean; issue: string | null };
    parentScore: string | null;
    status: "GAP" | "MATCHED" | "PARTIAL" | "ORPHANED";
}

interface GapSummary {
    totalPaperFields: number;
    totalEprFields: number;
    gaps: number;
    matched: number;
    partial: number;
    orphaned: number;
    dataTypeMismatches: number;
}

interface AnalysisResult {
    extraction: {
        documentTitle: string;
        componentsCount: number;
        processingTimeMs: number;
    };
    epr: {
        flowsheetName: string;
        totalObservations: number;
        totalItems: number;
    };
    gapReport: {
        entries: GapEntry[];
        summary: GapSummary;
    };
}

type AnalysisState = "idle" | "uploading" | "processing" | "done" | "error";

export default function FlowsheetUploadPage() {
    const [pdfFile, setPdfFile] = useState<File | null>(null);
    const [eprFile, setEprFile] = useState<File | null>(null);
    const [state, setState] = useState<AnalysisState>("idle");
    const [result, setResult] = useState<AnalysisResult | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleDrop = useCallback(
        (e: React.DragEvent, type: "pdf" | "epr") => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (!file) return;

            if (type === "pdf" && file.name.toLowerCase().endsWith(".pdf")) {
                setPdfFile(file);
            } else if (
                type === "epr" &&
                (file.name.toLowerCase().endsWith(".xlsx") ||
                    file.name.toLowerCase().endsWith(".xls"))
            ) {
                setEprFile(file);
            }
        },
        []
    );

    const handleFileSelect = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>, type: "pdf" | "epr") => {
            const file = e.target.files?.[0];
            if (file) {
                if (type === "pdf") setPdfFile(file);
                else setEprFile(file);
            }
        },
        []
    );

    const handleAnalyze = async () => {
        if (!pdfFile || !eprFile) return;

        setState("uploading");
        setError(null);
        setResult(null);

        try {
            const formData = new FormData();
            formData.append("pdf", pdfFile);
            formData.append("epr", eprFile);

            setState("processing");

            const response = await fetch("/api/flowsheet/extract", {
                method: "POST",
                body: formData,
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Analysis failed");
            }

            setResult(data);
            setState("done");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Something went wrong");
            setState("error");
        }
    };

    const handleReset = () => {
        setPdfFile(null);
        setEprFile(null);
        setState("idle");
        setResult(null);
        setError(null);
    };

    return (
        <div className="min-h-screen bg-background">
            {/* Header */}
            <header className="border-b border-border bg-surface">
                <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
                    <div>
                        <h1 className="text-xl font-semibold text-foreground">
                            Flowsheet Gap Analysis
                        </h1>
                        <p className="text-sm text-text-muted mt-0.5">
                            Compare paper flowsheets against EPR to identify gaps
                        </p>
                    </div>
                    {state === "done" && (
                        <button
                            onClick={handleReset}
                            className="px-4 py-2 text-sm rounded-lg border border-border text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors"
                        >
                            New Analysis
                        </button>
                    )}
                </div>
            </header>

            <main className="max-w-7xl mx-auto px-6 py-8">
                {/* Upload Section */}
                {state !== "done" && (
                    <div className="space-y-6">
                        {/* Upload Cards */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {/* PDF Upload */}
                            <div
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => handleDrop(e, "pdf")}
                                className={`relative rounded-xl border-2 border-dashed p-8 text-center transition-all duration-200 ${pdfFile
                                    ? "border-emerald-500/50 bg-emerald-500/5"
                                    : "border-border hover:border-accent-primary/50 hover:bg-surface-hover"
                                    }`}
                            >
                                <div className="space-y-3">
                                    <div
                                        className={`mx-auto w-12 h-12 rounded-full flex items-center justify-center ${pdfFile
                                            ? "bg-emerald-500/10 text-emerald-500"
                                            : "bg-accent-primary/10 text-accent-primary"
                                            }`}
                                    >
                                        {pdfFile ? (
                                            <svg
                                                className="w-6 h-6"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={2}
                                                    d="M5 13l4 4L19 7"
                                                />
                                            </svg>
                                        ) : (
                                            <svg
                                                className="w-6 h-6"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={2}
                                                    d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                                                />
                                            </svg>
                                        )}
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-foreground">
                                            {pdfFile ? pdfFile.name : "Paper Flowsheet (PDF)"}
                                        </p>
                                        <p className="text-xs text-text-muted mt-1">
                                            {pdfFile
                                                ? `${(pdfFile.size / 1024).toFixed(0)} KB`
                                                : "Drag & drop or click to browse"}
                                        </p>
                                    </div>
                                    {!pdfFile && (
                                        <label className="inline-block px-4 py-2 text-xs rounded-lg bg-accent-primary/10 text-accent-primary hover:bg-accent-primary/20 cursor-pointer transition-colors">
                                            Choose File
                                            <input
                                                type="file"
                                                accept=".pdf"
                                                className="hidden"
                                                onChange={(e) => handleFileSelect(e, "pdf")}
                                            />
                                        </label>
                                    )}
                                    {pdfFile && (
                                        <button
                                            onClick={() => setPdfFile(null)}
                                            className="text-xs text-text-muted hover:text-red-400 transition-colors"
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* EPR Upload */}
                            <div
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => handleDrop(e, "epr")}
                                className={`relative rounded-xl border-2 border-dashed p-8 text-center transition-all duration-200 ${eprFile
                                    ? "border-emerald-500/50 bg-emerald-500/5"
                                    : "border-border hover:border-accent-secondary/50 hover:bg-surface-hover"
                                    }`}
                            >
                                <div className="space-y-3">
                                    <div
                                        className={`mx-auto w-12 h-12 rounded-full flex items-center justify-center ${eprFile
                                            ? "bg-emerald-500/10 text-emerald-500"
                                            : "bg-accent-secondary/10 text-accent-secondary"
                                            }`}
                                    >
                                        {eprFile ? (
                                            <svg
                                                className="w-6 h-6"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={2}
                                                    d="M5 13l4 4L19 7"
                                                />
                                            </svg>
                                        ) : (
                                            <svg
                                                className="w-6 h-6"
                                                fill="none"
                                                viewBox="0 0 24 24"
                                                stroke="currentColor"
                                            >
                                                <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    strokeWidth={2}
                                                    d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                                                />
                                            </svg>
                                        )}
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-foreground">
                                            {eprFile ? eprFile.name : "EPR Excel Export (.xlsx)"}
                                        </p>
                                        <p className="text-xs text-text-muted mt-1">
                                            {eprFile
                                                ? `${(eprFile.size / 1024).toFixed(0)} KB`
                                                : "Drag & drop or click to browse"}
                                        </p>
                                    </div>
                                    {!eprFile && (
                                        <label className="inline-block px-4 py-2 text-xs rounded-lg bg-accent-secondary/10 text-accent-secondary hover:bg-accent-secondary/20 cursor-pointer transition-colors">
                                            Choose File
                                            <input
                                                type="file"
                                                accept=".xlsx,.xls"
                                                className="hidden"
                                                onChange={(e) => handleFileSelect(e, "epr")}
                                            />
                                        </label>
                                    )}
                                    {eprFile && (
                                        <button
                                            onClick={() => setEprFile(null)}
                                            className="text-xs text-text-muted hover:text-red-400 transition-colors"
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Analyze Button */}
                        <div className="flex justify-center">
                            <button
                                onClick={handleAnalyze}
                                disabled={
                                    !pdfFile ||
                                    !eprFile ||
                                    state === "uploading" ||
                                    state === "processing"
                                }
                                className="px-8 py-3 rounded-xl bg-accent-primary text-white font-medium text-sm
                  hover:bg-accent-primary/90 disabled:opacity-40 disabled:cursor-not-allowed
                  transition-all duration-200 flex items-center gap-2"
                            >
                                {state === "uploading" || state === "processing" ? (
                                    <>
                                        <svg
                                            className="w-4 h-4 animate-spin"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                        >
                                            <circle
                                                className="opacity-25"
                                                cx="12"
                                                cy="12"
                                                r="10"
                                                stroke="currentColor"
                                                strokeWidth="4"
                                            />
                                            <path
                                                className="opacity-75"
                                                fill="currentColor"
                                                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                                            />
                                        </svg>
                                        {state === "uploading"
                                            ? "Uploading..."
                                            : "Analyzing with Gemini..."}
                                    </>
                                ) : (
                                    <>
                                        <svg
                                            className="w-4 h-4"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            stroke="currentColor"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth={2}
                                                d="M13 10V3L4 14h7v7l9-11h-7z"
                                            />
                                        </svg>
                                        Run Gap Analysis
                                    </>
                                )}
                            </button>
                        </div>

                        {/* Processing Status */}
                        {state === "processing" && (
                            <div className="text-center animate-fade-in">
                                <div className="inline-flex items-center gap-3 px-6 py-3 rounded-xl bg-surface border border-border">
                                    <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                    <p className="text-sm text-text-muted">
                                        Gemini is analyzing the flowsheet... this may take 15-30
                                        seconds
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Error */}
                        {state === "error" && error && (
                            <div className="animate-fade-in rounded-xl border border-red-500/30 bg-red-500/5 p-4">
                                <div className="flex items-start gap-3">
                                    <svg
                                        className="w-5 h-5 text-red-500 mt-0.5 shrink-0"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        stroke="currentColor"
                                    >
                                        <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth={2}
                                            d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                                        />
                                    </svg>
                                    <div>
                                        <p className="text-sm font-medium text-red-400">
                                            Analysis Failed
                                        </p>
                                        <p className="text-xs text-red-400/70 mt-1">{error}</p>
                                    </div>
                                </div>
                                <button
                                    onClick={() => {
                                        setState("idle");
                                        setError(null);
                                    }}
                                    className="mt-3 text-xs text-red-400 hover:text-red-300 transition-colors"
                                >
                                    Try Again
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* Results */}
                {state === "done" && result && (
                    <div className="space-y-6 animate-fade-in">
                        {/* Summary Cards */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <SummaryCard
                                label="Paper Fields"
                                value={result.gapReport.summary.totalPaperFields}
                                color="text-foreground"
                            />
                            <SummaryCard
                                label="Gaps"
                                value={result.gapReport.summary.gaps}
                                color="text-red-500"
                                bgColor="bg-red-500/5"
                            />
                            <SummaryCard
                                label="Matched"
                                value={
                                    result.gapReport.summary.matched +
                                    result.gapReport.summary.partial
                                }
                                color="text-emerald-500"
                                bgColor="bg-emerald-500/5"
                            />
                            <SummaryCard
                                label="Orphaned"
                                value={result.gapReport.summary.orphaned}
                                color="text-blue-500"
                                bgColor="bg-blue-500/5"
                            />
                        </div>

                        {/* Info Bar */}
                        <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-surface border border-border text-xs text-text-muted">
                            <span>
                                Paper: <strong className="text-foreground">{result.extraction.documentTitle}</strong>
                                {" · "}
                                EPR: <strong className="text-foreground">{result.epr.flowsheetName}</strong>
                            </span>
                            <span>
                                Processed in{" "}
                                {(result.extraction.processingTimeMs / 1000).toFixed(1)}s
                            </span>
                        </div>

                        {/* Gap Report Table */}
                        <GapReportTable entries={result.gapReport.entries} />
                    </div>
                )}
            </main>
        </div>
    );
}

function SummaryCard({
    label,
    value,
    color,
    bgColor,
}: {
    label: string;
    value: number;
    color: string;
    bgColor?: string;
}) {
    return (
        <div
            className={`rounded-xl border border-border p-4 ${bgColor || "bg-surface"}`}
        >
            <p className="text-xs text-text-muted">{label}</p>
            <p className={`text-2xl font-semibold mt-1 ${color}`}>{value}</p>
        </div>
    );
}
