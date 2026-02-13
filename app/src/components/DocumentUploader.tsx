"use client";

import { useState } from "react";

interface ClassificationResult {
    documentType: string;
    subtype: string;
    confidence: number;
    reasoning: string;
}

interface ExtractionResult {
    [key: string]: unknown;
}

export default function DocumentUploader() {
    const [file, setFile] = useState<File | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [classification, setClassification] = useState<ClassificationResult | null>(null);
    const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
    const [error, setError] = useState<string | null>(null);

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setFile(e.target.files[0]);
            setClassification(null);
            setExtraction(null);
            setError(null);
        }
    };

    const handleProcess = async () => {
        if (!file) return;

        setIsProcessing(true);
        setError(null);
        setClassification(null);
        setExtraction(null);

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

    const getConfidenceLevel = (confidence: number) => {
        if (confidence > 0.8) return { label: "High", color: "bg-green-500/20 text-green-400 border-green-500/30" };
        if (confidence > 0.5) return { label: "Medium", color: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30" };
        return { label: "Low", color: "bg-red-500/20 text-red-400 border-red-500/30" };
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
                                </div>
                                <span className={`px-2 py-1 rounded text-xs font-medium border ${getConfidenceLevel(classification.confidence).color}`}>
                                    {Math.round(classification.confidence * 100)}% {getConfidenceLevel(classification.confidence).label}
                                </span>
                            </div>

                            <dl className="space-y-3 text-sm">
                                <div>
                                    <dt className="text-text-muted text-xs uppercase tracking-wide mb-1">Type</dt>
                                    <dd className="font-medium">{classification.documentType}</dd>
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
                    {extraction ? (
                        <div className="rounded-lg border border-border bg-surface p-6 animate-fade-in">
                            <div className="flex items-center gap-2 mb-4">
                                <span className="flex items-center justify-center w-5 h-5 rounded bg-violet-600 text-xs text-white font-medium">2</span>
                                <h3 className="text-sm font-medium">Extracted Fields</h3>
                            </div>
                            <div className="bg-background rounded border border-border p-3 max-h-[280px] overflow-auto">
                                <pre className="text-xs font-mono text-text-muted whitespace-pre-wrap">
                                    {JSON.stringify(extraction, null, 2)}
                                </pre>
                            </div>
                        </div>
                    ) : classification && classification.confidence <= 0.7 ? (
                        <div className="rounded-lg border border-yellow-500/20 bg-yellow-500/5 p-6 flex flex-col justify-center items-center text-center">
                            <svg className="w-10 h-10 text-yellow-500 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                            </svg>
                            <h3 className="text-sm font-medium text-yellow-400 mb-1">Manual Review Required</h3>
                            <p className="text-xs text-text-muted">
                                Confidence is below threshold. Document added to exception queue.
                            </p>
                        </div>
                    ) : null}
                </div>
            )}
        </div>
    );
}
