"use client";

import { useState } from "react";
import DocumentUploader from "@/components/DocumentUploader";
import ProcessingQueue from "@/components/ProcessingQueue";
import ResultsViewer from "@/components/ResultsViewer";
import ThemeToggle from "@/components/ThemeToggle";

interface QueueItem {
    id: string;
    file: File;
    status: "pending" | "classifying" | "extracting" | "completed" | "error" | "review";
    classification?: {
        documentType: string;
        subtype: string;
        confidence: number;
        reasoning: string;
    };
    extraction?: Record<string, unknown>;
    error?: string;
}

export default function Home() {
    const [activeView, setActiveView] = useState<"single" | "batch">("single");
    const [selectedItem, setSelectedItem] = useState<QueueItem | null>(null);

    return (
        <div className="min-h-screen bg-background text-foreground">
            {/* Header */}
            <header className="border-b border-border bg-surface">
                <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
                            <svg
                                className="h-5 w-5 text-white"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth={2}
                                stroke="currentColor"
                            >
                                <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m5.231 13.481L15 17.25m-4.5-15H5.625c-.621 0-1.125.504-1.125 1.125v16.5c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Zm3.75 11.625a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z"
                                />
                            </svg>
                        </div>
                        <div>
                            <h1 className="text-lg font-semibold">MADE</h1>
                            <p className="text-xs text-text-muted">Clinical Document Gap Analysis</p>
                        </div>
                    </div>

                    {/* View Toggle & Theme */}
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1 bg-background rounded-lg p-1">
                            <button
                                onClick={() => setActiveView("single")}
                                className={`
                                    px-3 py-1.5 rounded-md text-sm font-medium transition-colors
                                    ${activeView === "single"
                                        ? "bg-surface text-foreground"
                                        : "text-text-muted hover:text-foreground"
                                    }
                                `}
                            >
                                Single
                            </button>
                            <button
                                onClick={() => setActiveView("batch")}
                                className={`
                                    px-3 py-1.5 rounded-md text-sm font-medium transition-colors
                                    ${activeView === "batch"
                                        ? "bg-surface text-foreground"
                                        : "text-text-muted hover:text-foreground"
                                    }
                                `}
                            >
                                Batch Queue
                            </button>
                        </div>
                        <ThemeToggle />
                    </div>
                </div>
            </header>

            {/* Main Content */}
            <main className="mx-auto max-w-7xl px-6 py-8">
                <div className="mb-6">
                    <h2 className="text-xl font-semibold">
                        {activeView === "single" ? "Document Processing" : "Batch Processing Queue"}
                    </h2>
                    <p className="text-sm text-text-muted mt-1">
                        {activeView === "single"
                            ? "Upload a clinical document for AI-powered classification and field extraction."
                            : "Upload multiple documents for batch processing. Click a document to view its results."
                        }
                    </p>
                </div>

                {activeView === "single" ? (
                    <DocumentUploader />
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Queue Panel */}
                        <div>
                            <ProcessingQueue onItemSelect={setSelectedItem} />
                        </div>

                        {/* Results Panel */}
                        <div>
                            <ResultsViewer
                                file={selectedItem?.file || null}
                                classification={selectedItem?.classification || null}
                                extraction={selectedItem?.extraction || null}
                                status={selectedItem?.status}
                            />
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}
