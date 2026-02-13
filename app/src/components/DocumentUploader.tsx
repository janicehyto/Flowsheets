"use client";

import React, { useState } from "react";

interface ClassificationResult {
    documentType: string;
    subtype: string;
    confidence: number;
    reasoning: string;
    wasOverridden?: boolean;
}

interface ValidationResult {
    valid: boolean;
    errors: Record<string, string[]>;
}

interface ExtractionMeta {
    schemaUsed: string;
    validation: ValidationResult | null;
}

interface ExtractionResult {
    _meta?: ExtractionMeta;
    _fieldConfidence?: Record<string, number>;
    [key: string]: unknown;
}

const DOCUMENT_TYPES = [
    "Flowsheet",
    "Clinical Documentation",
    "Orders",
    "Patient Education",
    "Unknown",
];

// Helper to flatten nested objects for CSV
function flattenForCSV(data: unknown): Record<string, string>[] {
    if (Array.isArray(data)) {
        return data.map((item) => {
            const flat: Record<string, string> = {};
            Object.entries(item as Record<string, unknown>).forEach(([key, value]) => {
                flat[key] = typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
            });
            return flat;
        });
    }

    // Handle objects with nested arrays (like { orders: [...] })
    const entries = Object.entries(data as Record<string, unknown>);
    for (const [, value] of entries) {
        if (Array.isArray(value)) {
            return flattenForCSV(value);
        }
    }

    // Single object
    const flat: Record<string, string> = {};
    Object.entries(data as Record<string, unknown>).forEach(([key, value]) => {
        flat[key] = typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
    });
    return [flat];
}

function convertToCSV(data: Record<string, string>[]): string {
    if (data.length === 0) return "";
    const headers = Object.keys(data[0]);
    const rows = data.map((row) =>
        headers.map((h) => `"${(row[h] || "").replace(/"/g, '""')}"`).join(",")
    );
    return [headers.join(","), ...rows].join("\n");
}

export default function DocumentUploader() {
    const [file, setFile] = useState<File | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [isReExtracting, setIsReExtracting] = useState(false);
    const [classification, setClassification] = useState<ClassificationResult | null>(null);
    const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [showOverride, setShowOverride] = useState(false);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
            setClassification(null);
            setExtraction(null);
            setError(null);
            setShowOverride(false);
        }
    };

    const handleProcess = async () => {
        if (!file) return;

        setIsProcessing(true);
        setError(null);
        setClassification(null);
        setExtraction(null);
        setShowOverride(false);

        try {
            // Stage 1: Classification
            const formData = new FormData();
            formData.append("file", file);

            const classResponse = await fetch("/api/classify", {
                method: "POST",
                body: formData,
            });

            if (!classResponse.ok) throw new Error("Classification failed");

            const classResult: ClassificationResult = await classResponse.json();
            setClassification(classResult);

            // Stage 2: Extraction - Only if high confidence
            if (classResult.confidence > 0.7) {
                const extractFormData = new FormData();
                extractFormData.append("file", file);
                extractFormData.append("documentType", classResult.documentType);
                extractFormData.append("subtype", classResult.subtype || "");

                const extractResponse = await fetch("/api/extract", {
                    method: "POST",
                    body: extractFormData,
                });

                if (!extractResponse.ok) throw new Error("Extraction failed");

                const extractResult = await extractResponse.json();
                setExtraction(extractResult);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Processing failed");
        } finally {
            setIsProcessing(false);
        }
    };

    const handleOverride = async (newType: string) => {
        if (!file || !classification) return;

        setShowOverride(false);
        setIsReExtracting(true);
        setExtraction(null);
        setError(null);

        // Update classification with override
        setClassification({
            ...classification,
            documentType: newType,
            wasOverridden: true,
        });

        try {
            const extractFormData = new FormData();
            extractFormData.append("file", file);
            extractFormData.append("documentType", newType);
            extractFormData.append("subtype", classification.subtype || "");

            const extractResponse = await fetch("/api/extract", {
                method: "POST",
                body: extractFormData,
            });

            if (!extractResponse.ok) throw new Error("Extraction failed");

            const extractResult = await extractResponse.json();
            setExtraction(extractResult);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Re-extraction failed");
        } finally {
            setIsReExtracting(false);
        }
    };

    const downloadJSON = () => {
        if (!extraction || !file) return;
        const data = {
            fileName: file.name,
            processedAt: new Date().toISOString(),
            classification,
            extraction,
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${file.name.replace(/\.[^.]+$/, "")}_extracted.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const downloadCSV = () => {
        if (!extraction || !file) return;
        const flatData = flattenForCSV(extraction);
        const csv = convertToCSV(flatData);
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${file.name.replace(/\.[^.]+$/, "")}_extracted.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const getConfidenceLevel = (confidence: number) => {
        if (confidence >= 0.9) return { label: "High", color: "bg-green-500/20 text-green-400 border-green-500/30", dotColor: "bg-green-400" };
        if (confidence >= 0.7) return { label: "Medium", color: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30", dotColor: "bg-yellow-400" };
        if (confidence >= 0.5) return { label: "Low", color: "bg-orange-500/20 text-orange-400 border-orange-500/30", dotColor: "bg-orange-400" };
        return { label: "Very Low", color: "bg-red-500/20 text-red-400 border-red-500/30", dotColor: "bg-red-400" };
    };

    // Get field confidence from extraction result
    const getFieldConfidence = (fieldPath: string): number | null => {
        if (!extraction) return null;
        const confidenceMap = extraction._fieldConfidence;
        if (!confidenceMap) return null;
        return confidenceMap[fieldPath] ?? null;
    };

    // Get validation errors for a field path
    const getFieldErrors = (fieldPath: string): string[] => {
        if (!extraction?._meta?.validation?.errors) return [];
        return extraction._meta.validation.errors[fieldPath] || [];
    };

    // Check if field has validation errors
    const hasFieldError = (fieldPath: string): boolean => {
        return getFieldErrors(fieldPath).length > 0;
    };

    // Get all validation errors
    const getAllValidationErrors = (): Record<string, string[]> => {
        return extraction?._meta?.validation?.errors || {};
    };

    // Check if extraction has any validation errors
    const hasValidationErrors = (): boolean => {
        const errors = getAllValidationErrors();
        return Object.keys(errors).length > 0;
    };

    // Render confidence dot indicator
    const renderConfidenceDot = (fieldPath: string) => {
        const confidence = getFieldConfidence(fieldPath);
        if (confidence === null) return null;
        const level = getConfidenceLevel(confidence);
        return (
            <span
                className={`inline-block w-2 h-2 rounded-full ${level.dotColor} ml-1`}
                title={`${Math.round(confidence * 100)}% confidence`}
            />
        );
    };

    // Render validation error indicator
    const renderErrorIndicator = (fieldPath: string) => {
        const errors = getFieldErrors(fieldPath);
        if (errors.length === 0) return null;
        return (
            <span
                className="inline-flex items-center ml-1 text-red-400"
                title={errors.join(", ")}
            >
                <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
            </span>
        );
    };

    // Render validation errors summary
    const renderValidationSummary = () => {
        const errors = getAllValidationErrors();
        const errorEntries = Object.entries(errors);
        if (errorEntries.length === 0) return null;

        return (
            <div className="mb-3 p-3 rounded bg-red-500/10 border border-red-500/20">
                <div className="flex items-center gap-2 mb-2">
                    <svg className="w-4 h-4 text-red-400" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                    </svg>
                    <span className="text-xs font-medium text-red-400">
                        {errorEntries.length} Validation {errorEntries.length === 1 ? "Issue" : "Issues"}
                    </span>
                </div>
                <ul className="text-xs text-red-300 space-y-1">
                    {errorEntries.slice(0, 5).map(([path, fieldErrors]) => (
                        <li key={path} className="flex items-start gap-1">
                            <span className="text-red-400/60">•</span>
                            <span><span className="text-red-400">{path}:</span> {fieldErrors.join(", ")}</span>
                        </li>
                    ))}
                    {errorEntries.length > 5 && (
                        <li className="text-red-400/60">...and {errorEntries.length - 5} more</li>
                    )}
                </ul>
            </div>
        );
    };

    // Render schema info badge
    const renderSchemaInfo = () => {
        const meta = extraction?._meta;
        if (!meta?.schemaUsed) return null;

        return (
            <span className="px-2 py-0.5 rounded text-xs bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                Schema: {meta.schemaUsed}
            </span>
        );
    };

    // Render extraction data as table if it's an array of orders
    const renderExtraction = () => {
        if (!extraction) return null;

        // Get field confidence map
        const confidenceMap = (extraction as { _fieldConfidence?: Record<string, number> })._fieldConfidence;
        const hasConfidence = confidenceMap && Object.keys(confidenceMap).length > 0;

        // Check if it's an orders array
        const orders = (extraction as { orders?: unknown[] }).orders;
        if (Array.isArray(orders) && orders.length > 0) {
            return (
                <div className="overflow-auto">
                    {/* Confidence Legend */}
                    {hasConfidence && (
                        <div className="flex items-center gap-4 mb-3 pb-3 border-b border-border text-xs">
                            <span className="text-text-muted">Field Confidence:</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400" /> High (90%+)</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400" /> Medium (70-89%)</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-400" /> Low (50-69%)</span>
                            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400" /> Very Low (&lt;50%)</span>
                        </div>
                    )}
                    <table className="w-full text-xs">
                        <thead>
                            <tr className="border-b border-border">
                                <th className="text-left py-2 px-2 text-text-muted font-medium">Type</th>
                                <th className="text-left py-2 px-2 text-text-muted font-medium">Name</th>
                                <th className="text-left py-2 px-2 text-text-muted font-medium">Dosage</th>
                                <th className="text-left py-2 px-2 text-text-muted font-medium">Frequency</th>
                                <th className="text-left py-2 px-2 text-text-muted font-medium">Priority</th>
                            </tr>
                        </thead>
                        <tbody>
                            {orders.map((order, i) => {
                                const o = order as Record<string, string>;
                                return (
                                    <tr key={i} className="border-b border-border/50 hover:bg-surface-hover">
                                        <td className={`py-2 px-2 ${hasFieldError(`orders[${i}].type`) ? "bg-red-500/10" : ""}`}>
                                            <span className={`px-1.5 py-0.5 rounded text-xs ${
                                                o.type === "Medication" ? "bg-blue-500/20 text-blue-400" :
                                                o.type === "Lab" ? "bg-green-500/20 text-green-400" :
                                                o.type === "Imaging" ? "bg-purple-500/20 text-purple-400" :
                                                "bg-orange-500/20 text-orange-400"
                                            }`}>
                                                {o.type}
                                            </span>
                                            {renderConfidenceDot(`orders[${i}].type`)}
                                            {renderErrorIndicator(`orders[${i}].type`)}
                                        </td>
                                        <td className={`py-2 px-2 font-medium ${hasFieldError(`orders[${i}].name`) ? "bg-red-500/10" : ""}`}>
                                            {o.name}
                                            {renderConfidenceDot(`orders[${i}].name`)}
                                            {renderErrorIndicator(`orders[${i}].name`)}
                                        </td>
                                        <td className={`py-2 px-2 text-text-muted ${hasFieldError(`orders[${i}].dosage`) ? "bg-red-500/10" : ""}`}>
                                            {o.dosage || "-"}
                                            {o.dosage && renderConfidenceDot(`orders[${i}].dosage`)}
                                            {renderErrorIndicator(`orders[${i}].dosage`)}
                                        </td>
                                        <td className={`py-2 px-2 text-text-muted ${hasFieldError(`orders[${i}].frequency`) ? "bg-red-500/10" : ""}`}>
                                            {o.frequency || "-"}
                                            {o.frequency && renderConfidenceDot(`orders[${i}].frequency`)}
                                            {renderErrorIndicator(`orders[${i}].frequency`)}
                                        </td>
                                        <td className={`py-2 px-2 ${hasFieldError(`orders[${i}].priority`) ? "bg-red-500/10" : ""}`}>
                                            <span className={`px-1.5 py-0.5 rounded text-xs ${
                                                o.priority === "Stat" ? "bg-red-500/20 text-red-400" :
                                                o.priority === "Urgent" ? "bg-yellow-500/20 text-yellow-400" :
                                                "bg-gray-500/20 text-gray-400"
                                            }`}>
                                                {o.priority}
                                            </span>
                                            {renderConfidenceDot(`orders[${i}].priority`)}
                                            {renderErrorIndicator(`orders[${i}].priority`)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            );
        }

        // Default: Enhanced JSON view with confidence indicators
        const renderJsonWithConfidence = (data: unknown, path: string = ""): React.ReactNode => {
            // Filter out _fieldConfidence and _meta from display
            if (typeof data === "object" && data !== null && !Array.isArray(data)) {
                const filtered = Object.fromEntries(
                    Object.entries(data as Record<string, unknown>).filter(([k]) => k !== "_fieldConfidence" && k !== "_meta")
                );
                return (
                    <div className="space-y-1">
                        {hasConfidence && !path && (
                            <div className="flex items-center gap-4 mb-3 pb-3 border-b border-border text-xs">
                                <span className="text-text-muted">Field Confidence:</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-400" /> High</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-400" /> Medium</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-400" /> Low</span>
                                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400" /> Very Low</span>
                            </div>
                        )}
                        {Object.entries(filtered).map(([key, value]) => {
                            const fieldPath = path ? `${path}.${key}` : key;
                            const isSimpleValue = typeof value !== "object" || value === null;
                            const fieldHasError = hasFieldError(fieldPath);
                            return (
                                <div key={key} className={`${isSimpleValue ? "flex items-start gap-2" : ""} ${fieldHasError ? "bg-red-500/10 px-1 rounded" : ""}`}>
                                    <span className={`font-medium ${fieldHasError ? "text-red-400" : "text-indigo-400"}`}>{key}:</span>
                                    {isSimpleValue ? (
                                        <span className="text-text-muted flex items-center">
                                            {String(value)}
                                            {renderConfidenceDot(fieldPath)}
                                            {renderErrorIndicator(fieldPath)}
                                        </span>
                                    ) : (
                                        <div className="ml-4">
                                            {renderJsonWithConfidence(value, fieldPath)}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                );
            }
            if (Array.isArray(data)) {
                return (
                    <div className="ml-2 space-y-1">
                        {data.map((item, i) => {
                            const itemPath = `${path}[${i}]`;
                            const itemHasError = hasFieldError(itemPath);
                            return (
                                <div key={i} className={`flex items-start gap-2 ${itemHasError ? "bg-red-500/10 px-1 rounded" : ""}`}>
                                    <span className="text-text-muted/50">[{i}]</span>
                                    {typeof item === "object" ? (
                                        <div>{renderJsonWithConfidence(item, itemPath)}</div>
                                    ) : (
                                        <span className="text-text-muted flex items-center">
                                            {String(item)}
                                            {renderConfidenceDot(itemPath)}
                                            {renderErrorIndicator(itemPath)}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                );
            }
            return <span className="text-text-muted">{String(data)}</span>;
        };

        return (
            <div className="text-xs font-mono">
                {renderJsonWithConfidence(extraction)}
            </div>
        );
    };

    return (
        <div className="space-y-6">
            {/* Upload Card */}
            <div className="rounded-lg border border-border bg-surface p-6">
                <h3 className="text-sm font-medium mb-4">Upload Document</h3>

                <label className="block w-full p-6 border border-dashed border-border rounded-lg cursor-pointer hover:border-accent-primary/50 hover:bg-surface-hover transition-colors text-center">
                    <input
                        type="file"
                        accept=".pdf,image/*"
                        onChange={handleFileChange}
                        className="hidden"
                    />
                    <div className="flex flex-col items-center gap-2">
                        <svg className="w-8 h-8 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                        <span className="text-sm text-text-muted">
                            {file ? file.name : "Drop file or click to upload"}
                        </span>
                        <span className="text-xs text-text-muted/60">PDF, JPG, PNG</span>
                    </div>
                </label>

                <div className="mt-4 flex justify-end">
                    <button
                        onClick={handleProcess}
                        disabled={!file || isProcessing}
                        className={`
                            px-4 py-2 rounded-md text-sm font-medium transition-colors
                            ${!file || isProcessing
                                ? "bg-surface-hover text-text-muted cursor-not-allowed"
                                : "bg-indigo-600 text-white hover:bg-indigo-700"}
                        `}
                    >
                        {isProcessing ? (
                            <span className="flex items-center gap-2">
                                <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                </svg>
                                Processing...
                            </span>
                        ) : "Process Document"}
                    </button>
                </div>
            </div>

            {/* Error */}
            {error && (
                <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                    {error}
                </div>
            )}

            {/* Results */}
            {(classification || extraction) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Stage 1: Classification */}
                    {classification && (
                        <div className="rounded-lg border border-border bg-surface p-6 animate-fade-in">
                            <div className="flex items-center justify-between mb-4">
                                <div className="flex items-center gap-2">
                                    <span className="flex items-center justify-center w-5 h-5 rounded bg-indigo-600 text-xs text-white font-medium">1</span>
                                    <h3 className="text-sm font-medium">Classification</h3>
                                    {classification.wasOverridden && (
                                        <span className="px-1.5 py-0.5 rounded text-xs bg-blue-500/20 text-blue-400">
                                            Overridden
                                        </span>
                                    )}
                                </div>
                                <span className={`px-2 py-1 rounded text-xs font-medium border ${getConfidenceLevel(classification.confidence).color}`}>
                                    {Math.round(classification.confidence * 100)}% {getConfidenceLevel(classification.confidence).label}
                                </span>
                            </div>

                            <dl className="space-y-3 text-sm">
                                <div>
                                    <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Type</dt>
                                    <dd className="font-medium flex items-center gap-2">
                                        {classification.documentType}
                                        {!showOverride && (
                                            <button
                                                onClick={() => setShowOverride(true)}
                                                className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                                            >
                                                Change
                                            </button>
                                        )}
                                    </dd>

                                    {/* Override Dropdown */}
                                    {showOverride && (
                                        <div className="mt-2 p-3 rounded bg-background border border-border">
                                            <p className="text-xs text-text-muted mb-2">Select correct document type:</p>
                                            <div className="flex flex-wrap gap-2">
                                                {DOCUMENT_TYPES.filter(t => t !== classification.documentType).map((type) => (
                                                    <button
                                                        key={type}
                                                        onClick={() => handleOverride(type)}
                                                        disabled={isReExtracting}
                                                        className="px-3 py-1.5 text-xs rounded bg-surface hover:bg-surface-hover border border-border transition-colors"
                                                    >
                                                        {type}
                                                    </button>
                                                ))}
                                                <button
                                                    onClick={() => setShowOverride(false)}
                                                    className="px-3 py-1.5 text-xs rounded text-text-muted hover:text-foreground transition-colors"
                                                >
                                                    Cancel
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                {classification.subtype && (
                                    <div>
                                        <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Subtype</dt>
                                        <dd className="text-text-muted">{classification.subtype}</dd>
                                    </div>
                                )}
                                <div className="pt-3 border-t border-border">
                                    <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Reasoning</dt>
                                    <dd className="text-text-muted text-xs leading-relaxed">{classification.reasoning}</dd>
                                </div>
                            </dl>
                        </div>
                    )}

                    {/* Stage 2: Extraction or Review Notice */}
                    {isReExtracting ? (
                        <div className="rounded-lg border border-border bg-surface p-6 animate-fade-in flex flex-col items-center justify-center">
                            <svg className="animate-spin w-8 h-8 text-violet-400 mb-3" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                            <p className="text-text-muted text-sm">Re-extracting with new document type...</p>
                        </div>
                    ) : extraction ? (
                        <div className={`rounded-lg border ${hasValidationErrors() ? "border-red-500/30" : "border-border"} bg-surface p-6 animate-fade-in`}>
                            <div className="flex items-center justify-between mb-4">
                                <div className="flex items-center gap-2">
                                    <span className="flex items-center justify-center w-5 h-5 rounded bg-violet-600 text-xs text-white font-medium">2</span>
                                    <h3 className="text-sm font-medium">Extracted Fields</h3>
                                    {renderSchemaInfo()}
                                    {hasValidationErrors() && (
                                        <span className="px-2 py-0.5 rounded text-xs bg-red-500/20 text-red-400 border border-red-500/30">
                                            Validation Issues
                                        </span>
                                    )}
                                </div>
                                {/* Export Buttons */}
                                <div className="flex items-center gap-2">
                                    <button
                                        onClick={downloadJSON}
                                        className="flex items-center gap-1 px-2 py-1 text-xs text-text-muted hover:text-foreground hover:bg-surface-hover rounded transition-colors"
                                        title="Download JSON"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                        </svg>
                                        JSON
                                    </button>
                                    <button
                                        onClick={downloadCSV}
                                        className="flex items-center gap-1 px-2 py-1 text-xs text-text-muted hover:text-foreground hover:bg-surface-hover rounded transition-colors"
                                        title="Download CSV"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                        </svg>
                                        CSV
                                    </button>
                                </div>
                            </div>
                            {renderValidationSummary()}
                            <div className="bg-background rounded border border-border p-3 max-h-[400px] overflow-auto">
                                {renderExtraction()}
                            </div>
                        </div>
                    ) : classification && classification.confidence <= 0.7 ? (
                        <div className="rounded-lg border border-yellow-500/20 bg-yellow-500/5 p-6 flex flex-col justify-center items-center text-center">
                            <svg className="w-10 h-10 text-yellow-500 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                            <h3 className="text-sm font-medium text-yellow-400 mb-1">Manual Review Required</h3>
                            <p className="text-xs text-text-muted mb-3">
                                Confidence is below threshold. Use &quot;Change&quot; to correct the type.
                            </p>
                            <button
                                onClick={() => setShowOverride(true)}
                                className="px-4 py-2 text-xs font-medium rounded bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/30 transition-colors"
                            >
                                Override Classification
                            </button>
                        </div>
                    ) : null}
                </div>
            )}
        </div>
    );
}
