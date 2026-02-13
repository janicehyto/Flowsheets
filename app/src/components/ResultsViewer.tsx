"use client";

import { useState, useEffect } from "react";

interface ClassificationResult {
    documentType: string;
    subtype: string;
    confidence: number;
    reasoning: string;
}

interface ResultsViewerProps {
    file: File | null;
    classification: ClassificationResult | null;
    extraction: Record<string, unknown> | null;
    status?: "pending" | "classifying" | "extracting" | "completed" | "error" | "review";
}

export default function ResultsViewer({
    file,
    classification,
    extraction,
    status = "pending",
}: ResultsViewerProps) {
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"classification" | "extraction">("classification");
    const [extractionSearch, setExtractionSearch] = useState("");

    useEffect(() => {
        if (file) {
            const url = URL.createObjectURL(file);
            setPreviewUrl(url);
            return () => URL.revokeObjectURL(url);
        }
        setPreviewUrl(null);
    }, [file]);

    if (!file) {
        return (
            <div className="rounded-lg border border-border bg-surface p-8 flex flex-col items-center justify-center text-center min-h-[400px]">
                <svg className="w-12 h-12 text-text-muted/40 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <p className="text-text-muted text-sm">Select a document to view results</p>
            </div>
        );
    }

    const getConfidenceLevel = (confidence: number) => {
        if (confidence > 0.8) return { label: "High", color: "bg-green-500/20 text-green-400 border-green-500/30" };
        if (confidence > 0.5) return { label: "Medium", color: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30" };
        return { label: "Low", color: "bg-red-500/20 text-red-400 border-red-500/30" };
    };

    // Filter extraction data based on search
    const filterExtractionData = (data: Record<string, unknown>, query: string): Record<string, unknown> | null => {
        if (!query) return data;

        const lowerQuery = query.toLowerCase();

        const filterObject = (obj: unknown): unknown => {
            if (obj === null || obj === undefined) return null;

            if (Array.isArray(obj)) {
                const filtered = obj
                    .map((item) => filterObject(item))
                    .filter((item) => item !== null);
                return filtered.length > 0 ? filtered : null;
            }

            if (typeof obj === "object") {
                const filtered: Record<string, unknown> = {};
                let hasMatch = false;

                for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
                    // Skip internal fields
                    if (key === "_fieldConfidence" || key === "_meta") continue;

                    // Check if key matches
                    if (key.toLowerCase().includes(lowerQuery)) {
                        filtered[key] = value;
                        hasMatch = true;
                        continue;
                    }

                    // Check if value matches (for primitives)
                    if (typeof value === "string" && value.toLowerCase().includes(lowerQuery)) {
                        filtered[key] = value;
                        hasMatch = true;
                        continue;
                    }

                    if (typeof value === "number" && String(value).includes(lowerQuery)) {
                        filtered[key] = value;
                        hasMatch = true;
                        continue;
                    }

                    // Recursively filter nested objects
                    if (typeof value === "object" && value !== null) {
                        const filteredChild = filterObject(value);
                        if (filteredChild !== null) {
                            filtered[key] = filteredChild;
                            hasMatch = true;
                        }
                    }
                }

                return hasMatch ? filtered : null;
            }

            // Primitive value
            if (typeof obj === "string" && obj.toLowerCase().includes(lowerQuery)) {
                return obj;
            }

            if (typeof obj === "number" && String(obj).includes(lowerQuery)) {
                return obj;
            }

            return null;
        };

        const result = filterObject(data);
        return result as Record<string, unknown> | null;
    };

    const filteredExtraction = extractionSearch && extraction
        ? filterExtractionData(extraction, extractionSearch)
        : extraction;

    const hasSearchResults = filteredExtraction !== null;

    const isImage = file.type.startsWith("image/");

    return (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 h-full">
            {/* Document Preview */}
            <div className="rounded-lg border border-border bg-surface overflow-hidden flex flex-col">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                    <h3 className="text-sm font-medium truncate">{file.name}</h3>
                    <span className="text-xs text-text-muted">
                        {(file.size / 1024).toFixed(1)} KB
                    </span>
                </div>
                <div className="flex-1 bg-background p-2 min-h-[300px] max-h-[500px] overflow-auto">
                    {previewUrl && (
                        isImage ? (
                            <img
                                src={previewUrl}
                                alt={file.name}
                                className="max-w-full h-auto mx-auto"
                            />
                        ) : (
                            <iframe
                                src={previewUrl}
                                className="w-full h-full min-h-[280px]"
                                title={file.name}
                            />
                        )
                    )}
                </div>
            </div>

            {/* Results Panel */}
            <div className="rounded-lg border border-border bg-surface overflow-hidden flex flex-col">
                {/* Tab Headers */}
                <div className="flex border-b border-border">
                    <button
                        onClick={() => setActiveTab("classification")}
                        className={`
                            flex-1 px-4 py-3 text-sm font-medium transition-colors
                            ${activeTab === "classification"
                                ? "text-foreground border-b-2 border-indigo-500"
                                : "text-text-muted hover:text-foreground"
                            }
                        `}
                    >
                        <span className="flex items-center justify-center gap-2">
                            <span className="flex items-center justify-center w-5 h-5 rounded bg-indigo-600 text-xs text-white font-medium">1</span>
                            Classification
                        </span>
                    </button>
                    <button
                        onClick={() => setActiveTab("extraction")}
                        className={`
                            flex-1 px-4 py-3 text-sm font-medium transition-colors
                            ${activeTab === "extraction"
                                ? "text-foreground border-b-2 border-violet-500"
                                : "text-text-muted hover:text-foreground"
                            }
                        `}
                    >
                        <span className="flex items-center justify-center gap-2">
                            <span className="flex items-center justify-center w-5 h-5 rounded bg-violet-600 text-xs text-white font-medium">2</span>
                            Extraction
                        </span>
                    </button>
                </div>

                {/* Tab Content */}
                <div className="flex-1 p-4 overflow-auto">
                    {activeTab === "classification" ? (
                        classification ? (
                            <div className="space-y-4 animate-fade-in">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs text-text-muted uppercase tracking-wide">Confidence</span>
                                    <span className={`px-2 py-1 rounded text-xs font-medium border ${getConfidenceLevel(classification.confidence).color}`}>
                                        {Math.round(classification.confidence * 100)}% {getConfidenceLevel(classification.confidence).label}
                                    </span>
                                </div>

                                <dl className="space-y-3 text-sm">
                                    <div>
                                        <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Document Type</dt>
                                        <dd className="font-medium text-lg">{classification.documentType}</dd>
                                    </div>
                                    {classification.subtype && (
                                        <div>
                                            <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Subtype</dt>
                                            <dd>{classification.subtype}</dd>
                                        </div>
                                    )}
                                    <div className="pt-3 border-t border-border">
                                        <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Reasoning</dt>
                                        <dd className="text-text-muted text-sm leading-relaxed">{classification.reasoning}</dd>
                                    </div>
                                </dl>

                                {classification.confidence <= 0.7 && (
                                    <div className="p-3 rounded bg-yellow-500/10 border border-yellow-500/20">
                                        <p className="text-yellow-400 text-xs font-medium">Manual Review Required</p>
                                        <p className="text-text-muted text-xs mt-1">
                                            Confidence is below threshold. Please verify classification before proceeding.
                                        </p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center h-full text-center py-8">
                                {status === "classifying" ? (
                                    <>
                                        <svg className="animate-spin w-8 h-8 text-indigo-400 mb-3" fill="none" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                        </svg>
                                        <p className="text-text-muted text-sm">Classifying document...</p>
                                    </>
                                ) : (
                                    <>
                                        <svg className="w-10 h-10 text-text-muted/40 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                        </svg>
                                        <p className="text-text-muted text-sm">No classification yet</p>
                                        <p className="text-text-muted/60 text-xs mt-1">Process the document to see results</p>
                                    </>
                                )}
                            </div>
                        )
                    ) : (
                        extraction ? (
                            <div className="animate-fade-in space-y-3">
                                {/* Search within extraction */}
                                <div className="relative">
                                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                    </svg>
                                    <input
                                        type="text"
                                        placeholder="Search in extracted data..."
                                        value={extractionSearch}
                                        onChange={(e) => setExtractionSearch(e.target.value)}
                                        className="w-full pl-9 pr-8 py-2 text-xs bg-background border border-border rounded focus:outline-none focus:border-violet-500/50 placeholder:text-text-muted/50"
                                    />
                                    {extractionSearch && (
                                        <button
                                            onClick={() => setExtractionSearch("")}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-foreground"
                                        >
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                            </svg>
                                        </button>
                                    )}
                                </div>

                                {/* Extraction results */}
                                {hasSearchResults ? (
                                    <div className="bg-background rounded border border-border p-3 max-h-[340px] overflow-auto">
                                        {extractionSearch && (
                                            <div className="text-xs text-text-muted mb-2 pb-2 border-b border-border">
                                                Showing filtered results for &quot;{extractionSearch}&quot;
                                            </div>
                                        )}
                                        <pre className="text-xs font-mono text-text-muted whitespace-pre-wrap">
                                            {JSON.stringify(filteredExtraction, null, 2)}
                                        </pre>
                                    </div>
                                ) : (
                                    <div className="bg-background rounded border border-border p-6 text-center">
                                        <svg className="w-8 h-8 mx-auto mb-2 text-text-muted/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                        </svg>
                                        <p className="text-text-muted text-sm">No matches found for &quot;{extractionSearch}&quot;</p>
                                        <button
                                            onClick={() => setExtractionSearch("")}
                                            className="mt-2 text-xs text-violet-400 hover:text-violet-300"
                                        >
                                            Clear search
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center h-full text-center py-8">
                                {status === "extracting" ? (
                                    <>
                                        <svg className="animate-spin w-8 h-8 text-violet-400 mb-3" fill="none" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                        </svg>
                                        <p className="text-text-muted text-sm">Extracting data...</p>
                                    </>
                                ) : status === "review" ? (
                                    <>
                                        <svg className="w-10 h-10 text-yellow-400 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                        </svg>
                                        <p className="text-yellow-400 text-sm font-medium">Manual Review Required</p>
                                        <p className="text-text-muted/60 text-xs mt-1">
                                            Classification confidence is too low for automatic extraction
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <svg className="w-10 h-10 text-text-muted/40 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                                        </svg>
                                        <p className="text-text-muted text-sm">No extraction yet</p>
                                        <p className="text-text-muted/60 text-xs mt-1">
                                            {classification ? "Extraction will begin after classification" : "Process the document first"}
                                        </p>
                                    </>
                                )}
                            </div>
                        )
                    )}
                </div>
            </div>
        </div>
    );
}
