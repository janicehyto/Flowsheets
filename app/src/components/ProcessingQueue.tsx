"use client";

import { useState, useCallback } from "react";

interface ClassificationResult {
    documentType: string;
    subtype: string;
    confidence: number;
    reasoning: string;
}

interface ExtractionResult {
    [key: string]: unknown;
}

interface QueueItem {
    id: string;
    file: File;
    status: "pending" | "classifying" | "extracting" | "completed" | "error" | "review";
    classification?: ClassificationResult;
    extraction?: ExtractionResult;
    error?: string;
}

interface ProcessingQueueProps {
    onItemSelect?: (item: QueueItem) => void;
}

export default function ProcessingQueue({ onItemSelect }: ProcessingQueueProps) {
    const [queue, setQueue] = useState<QueueItem[]>([]);
    const [isProcessing, setIsProcessing] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [draggedId, setDraggedId] = useState<string | null>(null);
    const [dragOverId, setDragOverId] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | QueueItem["status"]>("all");
    const [typeFilter, setTypeFilter] = useState<string>("all");

    const handleFileDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files).filter(
            (f) => f.type === "application/pdf" || f.type.startsWith("image/")
        );

        const newItems: QueueItem[] = files.map((file) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            file,
            status: "pending",
        }));

        setQueue((prev) => [...prev, ...newItems]);
    }, []);

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!e.target.files) return;

        const files = Array.from(e.target.files);
        const newItems: QueueItem[] = files.map((file) => ({
            id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
            file,
            status: "pending",
        }));

        setQueue((prev) => [...prev, ...newItems]);
        e.target.value = "";
    };

    const processItem = async (item: QueueItem): Promise<QueueItem> => {
        // Stage 1: Classification
        setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: "classifying" } : q))
        );

        try {
            const classFormData = new FormData();
            classFormData.append("file", item.file);

            const classResponse = await fetch("/api/classify", {
                method: "POST",
                body: classFormData,
            });

            if (!classResponse.ok) {
                throw new Error("Classification failed");
            }

            const classification: ClassificationResult = await classResponse.json();

            // Check confidence threshold
            if (classification.confidence <= 0.7) {
                return {
                    ...item,
                    status: "review",
                    classification,
                };
            }

            // Stage 2: Extraction
            setQueue((prev) =>
                prev.map((q) =>
                    q.id === item.id ? { ...q, status: "extracting", classification } : q
                )
            );

            const extractFormData = new FormData();
            extractFormData.append("file", item.file);
            extractFormData.append("documentType", classification.documentType);
            extractFormData.append("subtype", classification.subtype || "");

            const extractResponse = await fetch("/api/extract", {
                method: "POST",
                body: extractFormData,
            });

            if (!extractResponse.ok) {
                throw new Error("Extraction failed");
            }

            const extraction = await extractResponse.json();

            return {
                ...item,
                status: "completed",
                classification,
                extraction,
            };
        } catch (err) {
            return {
                ...item,
                status: "error",
                error: err instanceof Error ? err.message : "Processing failed",
            };
        }
    };

    const processQueue = async () => {
        const pendingItems = queue.filter((item) => item.status === "pending");
        if (pendingItems.length === 0) return;

        setIsProcessing(true);

        for (const item of pendingItems) {
            const result = await processItem(item);
            setQueue((prev) => prev.map((q) => (q.id === item.id ? result : q)));
        }

        setIsProcessing(false);
    };

    const removeItem = (id: string) => {
        setQueue((prev) => prev.filter((q) => q.id !== id));
        if (selectedId === id) setSelectedId(null);
    };

    const clearCompleted = () => {
        setQueue((prev) => prev.filter((q) => q.status !== "completed" && q.status !== "error"));
    };

    // Bulk export functions
    const exportAllJSON = () => {
        const completedItems = queue.filter((q) => q.status === "completed" && q.extraction);
        if (completedItems.length === 0) return;

        const exportData = completedItems.map((item) => ({
            fileName: item.file.name,
            processedAt: new Date().toISOString(),
            classification: item.classification,
            extraction: item.extraction,
        }));

        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `batch_export_${new Date().toISOString().split("T")[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const exportAllCSV = () => {
        const completedItems = queue.filter((q) => q.status === "completed" && q.extraction);
        if (completedItems.length === 0) return;

        // Flatten all extractions into rows
        const rows: Record<string, string>[] = [];

        completedItems.forEach((item) => {
            const baseRow: Record<string, string> = {
                fileName: item.file.name,
                documentType: item.classification?.documentType || "",
                subtype: item.classification?.subtype || "",
                confidence: String(item.classification?.confidence || ""),
            };

            // Handle orders array specially
            const orders = (item.extraction as { orders?: unknown[] })?.orders;
            if (Array.isArray(orders) && orders.length > 0) {
                orders.forEach((order) => {
                    const o = order as Record<string, unknown>;
                    rows.push({
                        ...baseRow,
                        orderType: String(o.type || ""),
                        orderName: String(o.name || ""),
                        dosage: String(o.dosage || ""),
                        frequency: String(o.frequency || ""),
                        priority: String(o.priority || ""),
                    });
                });
            } else {
                // For non-order documents, flatten the extraction
                const flat: Record<string, string> = { ...baseRow };
                Object.entries(item.extraction as Record<string, unknown>).forEach(([key, value]) => {
                    if (key !== "_fieldConfidence" && key !== "_meta") {
                        flat[key] = typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
                    }
                });
                rows.push(flat);
            }
        });

        if (rows.length === 0) return;

        // Get all unique headers
        const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const csvRows = rows.map((row) =>
            headers.map((h) => `"${(row[h] || "").replace(/"/g, '""')}"`).join(",")
        );
        const csv = [headers.join(","), ...csvRows].join("\n");

        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `batch_export_${new Date().toISOString().split("T")[0]}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleItemClick = (item: QueueItem) => {
        setSelectedId(item.id);
        onItemSelect?.(item);
    };

    // Drag and drop handlers for reordering
    const handleDragStart = (e: React.DragEvent, id: string) => {
        setDraggedId(id);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        // Make the drag image slightly transparent
        if (e.currentTarget instanceof HTMLElement) {
            e.currentTarget.style.opacity = "0.5";
        }
    };

    const handleDragEnd = (e: React.DragEvent) => {
        setDraggedId(null);
        setDragOverId(null);
        if (e.currentTarget instanceof HTMLElement) {
            e.currentTarget.style.opacity = "1";
        }
    };

    const handleDragOver = (e: React.DragEvent, id: string) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (draggedId && draggedId !== id) {
            setDragOverId(id);
        }
    };

    const handleDragLeave = () => {
        setDragOverId(null);
    };

    const handleDropOnItem = (e: React.DragEvent, targetId: string) => {
        e.preventDefault();
        if (!draggedId || draggedId === targetId) return;

        setQueue((prev) => {
            const newQueue = [...prev];
            const draggedIndex = newQueue.findIndex((q) => q.id === draggedId);
            const targetIndex = newQueue.findIndex((q) => q.id === targetId);

            if (draggedIndex === -1 || targetIndex === -1) return prev;

            // Remove dragged item and insert at target position
            const [draggedItem] = newQueue.splice(draggedIndex, 1);
            newQueue.splice(targetIndex, 0, draggedItem);

            return newQueue;
        });

        setDraggedId(null);
        setDragOverId(null);
    };

    const getStatusIcon = (status: QueueItem["status"]) => {
        switch (status) {
            case "pending":
                return (
                    <div className="w-2 h-2 rounded-full bg-gray-400" />
                );
            case "classifying":
            case "extracting":
                return (
                    <svg className="animate-spin w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                );
            case "completed":
                return (
                    <svg className="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                );
            case "review":
                return (
                    <svg className="w-4 h-4 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                );
            case "error":
                return (
                    <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                );
        }
    };

    const getStatusLabel = (status: QueueItem["status"]) => {
        switch (status) {
            case "pending": return "Pending";
            case "classifying": return "Classifying...";
            case "extracting": return "Extracting...";
            case "completed": return "Completed";
            case "review": return "Needs Review";
            case "error": return "Error";
        }
    };

    const pendingCount = queue.filter((q) => q.status === "pending").length;
    const completedCount = queue.filter((q) => q.status === "completed").length;
    const reviewCount = queue.filter((q) => q.status === "review").length;

    // Get unique document types for filter dropdown
    const documentTypes = [...new Set(queue.filter((q) => q.classification).map((q) => q.classification!.documentType))];

    // Filter queue based on search and filters
    const filteredQueue = queue.filter((item) => {
        // Search filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            const matchesName = item.file.name.toLowerCase().includes(query);
            const matchesType = item.classification?.documentType.toLowerCase().includes(query);
            const matchesSubtype = item.classification?.subtype?.toLowerCase().includes(query);
            if (!matchesName && !matchesType && !matchesSubtype) return false;
        }

        // Status filter
        if (statusFilter !== "all" && item.status !== statusFilter) return false;

        // Type filter
        if (typeFilter !== "all" && item.classification?.documentType !== typeFilter) return false;

        return true;
    });

    const hasActiveFilters = searchQuery || statusFilter !== "all" || typeFilter !== "all";

    return (
        <div className="space-y-4">
            {/* Drop Zone */}
            <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleFileDrop}
                className="rounded-lg border-2 border-dashed border-border hover:border-accent-primary/50 bg-surface p-8 text-center transition-colors"
            >
                <label className="cursor-pointer">
                    <input
                        type="file"
                        multiple
                        accept=".pdf,image/*"
                        onChange={handleFileSelect}
                        className="hidden"
                    />
                    <div className="flex flex-col items-center gap-3">
                        <svg className="w-10 h-10 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <div>
                            <span className="text-sm text-foreground font-medium">Drop files here</span>
                            <span className="text-sm text-text-muted"> or click to browse</span>
                        </div>
                        <span className="text-xs text-text-muted/60">Supports PDF, JPG, PNG (multiple files)</span>
                    </div>
                </label>
            </div>

            {/* Queue Controls */}
            {queue.length > 0 && (
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 text-xs text-text-muted">
                        <span>{queue.length} file{queue.length !== 1 ? "s" : ""}</span>
                        {pendingCount > 0 && <span className="text-gray-400">{pendingCount} pending</span>}
                        {completedCount > 0 && <span className="text-green-400">{completedCount} completed</span>}
                        {reviewCount > 0 && <span className="text-yellow-400">{reviewCount} need review</span>}
                    </div>
                    <div className="flex items-center gap-2">
                        {completedCount > 0 && (
                            <>
                                {/* Bulk Export Dropdown */}
                                <div className="relative group">
                                    <button
                                        className="flex items-center gap-1 px-3 py-1.5 text-xs text-text-muted hover:text-foreground hover:bg-surface-hover rounded transition-colors"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                        </svg>
                                        Export All ({completedCount})
                                        <svg className="w-3 h-3 ml-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                        </svg>
                                    </button>
                                    <div className="absolute right-0 mt-1 w-32 bg-surface border border-border rounded shadow-lg opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10">
                                        <button
                                            onClick={exportAllJSON}
                                            className="w-full px-3 py-2 text-xs text-left hover:bg-surface-hover transition-colors"
                                        >
                                            Export as JSON
                                        </button>
                                        <button
                                            onClick={exportAllCSV}
                                            className="w-full px-3 py-2 text-xs text-left hover:bg-surface-hover transition-colors border-t border-border"
                                        >
                                            Export as CSV
                                        </button>
                                    </div>
                                </div>
                                <button
                                    onClick={clearCompleted}
                                    className="px-3 py-1.5 text-xs text-text-muted hover:text-foreground transition-colors"
                                >
                                    Clear Done
                                </button>
                            </>
                        )}
                        <button
                            onClick={processQueue}
                            disabled={pendingCount === 0 || isProcessing}
                            className={`
                                px-4 py-1.5 rounded text-xs font-medium transition-colors
                                ${pendingCount === 0 || isProcessing
                                    ? "bg-surface-hover text-text-muted cursor-not-allowed"
                                    : "bg-indigo-600 text-white hover:bg-indigo-700"
                                }
                            `}
                        >
                            {isProcessing ? "Processing..." : `Process ${pendingCount > 0 ? `(${pendingCount})` : "All"}`}
                        </button>
                    </div>
                </div>
            )}

            {/* Search and Filters */}
            {queue.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    {/* Search Input */}
                    <div className="relative flex-1 min-w-[200px]">
                        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        <input
                            type="text"
                            placeholder="Search by name or type..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-xs bg-surface border border-border rounded focus:outline-none focus:border-accent-primary/50 placeholder:text-text-muted/50"
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery("")}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-foreground"
                            >
                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        )}
                    </div>

                    {/* Status Filter */}
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                        className="px-3 py-2 text-xs bg-surface border border-border rounded focus:outline-none focus:border-accent-primary/50"
                    >
                        <option value="all">All Status</option>
                        <option value="pending">Pending</option>
                        <option value="completed">Completed</option>
                        <option value="review">Needs Review</option>
                        <option value="error">Error</option>
                    </select>

                    {/* Type Filter */}
                    {documentTypes.length > 0 && (
                        <select
                            value={typeFilter}
                            onChange={(e) => setTypeFilter(e.target.value)}
                            className="px-3 py-2 text-xs bg-surface border border-border rounded focus:outline-none focus:border-accent-primary/50"
                        >
                            <option value="all">All Types</option>
                            {documentTypes.map((type) => (
                                <option key={type} value={type}>{type}</option>
                            ))}
                        </select>
                    )}

                    {/* Clear Filters */}
                    {hasActiveFilters && (
                        <button
                            onClick={() => {
                                setSearchQuery("");
                                setStatusFilter("all");
                                setTypeFilter("all");
                            }}
                            className="px-3 py-2 text-xs text-text-muted hover:text-foreground transition-colors"
                        >
                            Clear Filters
                        </button>
                    )}
                </div>
            )}

            {/* Queue List */}
            {queue.length > 0 && (
                <div className="rounded-lg border border-border bg-surface overflow-hidden">
                    {hasActiveFilters && filteredQueue.length !== queue.length && (
                        <div className="px-4 py-2 bg-surface-hover text-xs text-text-muted border-b border-border">
                            Showing {filteredQueue.length} of {queue.length} documents
                        </div>
                    )}
                    <div className="divide-y divide-border">
                        {filteredQueue.length === 0 && hasActiveFilters ? (
                            <div className="px-4 py-8 text-center text-text-muted">
                                <svg className="w-10 h-10 mx-auto mb-3 text-text-muted/40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                </svg>
                                <p className="text-sm">No documents match your filters</p>
                                <button
                                    onClick={() => {
                                        setSearchQuery("");
                                        setStatusFilter("all");
                                        setTypeFilter("all");
                                    }}
                                    className="mt-2 text-xs text-indigo-400 hover:text-indigo-300"
                                >
                                    Clear all filters
                                </button>
                            </div>
                        ) : null}
                        {filteredQueue.map((item) => (
                            <div
                                key={item.id}
                                onClick={() => handleItemClick(item)}
                                draggable={item.status === "pending" || item.status === "completed" || item.status === "review"}
                                onDragStart={(e) => handleDragStart(e, item.id)}
                                onDragEnd={handleDragEnd}
                                onDragOver={(e) => handleDragOver(e, item.id)}
                                onDragLeave={handleDragLeave}
                                onDrop={(e) => handleDropOnItem(e, item.id)}
                                className={`
                                    flex items-center gap-3 px-4 py-3 cursor-pointer transition-all
                                    ${selectedId === item.id ? "bg-accent-primary/10" : "hover:bg-surface-hover"}
                                    ${draggedId === item.id ? "opacity-50" : ""}
                                    ${dragOverId === item.id ? "border-t-2 border-indigo-500" : ""}
                                    ${item.status === "pending" || item.status === "completed" || item.status === "review" ? "cursor-grab active:cursor-grabbing" : ""}
                                `}
                            >
                                {/* Drag Handle */}
                                {(item.status === "pending" || item.status === "completed" || item.status === "review") && (
                                    <div className="flex-shrink-0 text-text-muted/40 hover:text-text-muted">
                                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                                            <circle cx="9" cy="6" r="1.5" />
                                            <circle cx="15" cy="6" r="1.5" />
                                            <circle cx="9" cy="12" r="1.5" />
                                            <circle cx="15" cy="12" r="1.5" />
                                            <circle cx="9" cy="18" r="1.5" />
                                            <circle cx="15" cy="18" r="1.5" />
                                        </svg>
                                    </div>
                                )}

                                {/* Status Icon */}
                                <div className="flex-shrink-0 w-5 flex justify-center">
                                    {getStatusIcon(item.status)}
                                </div>

                                {/* File Info */}
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium truncate">{item.file.name}</p>
                                    <p className="text-xs text-text-muted">
                                        {item.classification
                                            ? `${item.classification.documentType}${item.classification.subtype ? ` — ${item.classification.subtype}` : ""}`
                                            : getStatusLabel(item.status)
                                        }
                                    </p>
                                </div>

                                {/* Confidence Badge */}
                                {item.classification && (
                                    <span
                                        className={`
                                            px-2 py-0.5 rounded text-xs font-medium
                                            ${item.classification.confidence > 0.8
                                                ? "bg-green-500/20 text-green-400"
                                                : item.classification.confidence > 0.5
                                                    ? "bg-yellow-500/20 text-yellow-400"
                                                    : "bg-red-500/20 text-red-400"
                                            }
                                        `}
                                    >
                                        {Math.round(item.classification.confidence * 100)}%
                                    </span>
                                )}

                                {/* Remove Button */}
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        removeItem(item.id);
                                    }}
                                    className="flex-shrink-0 p-1 text-text-muted hover:text-red-400 transition-colors"
                                >
                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
