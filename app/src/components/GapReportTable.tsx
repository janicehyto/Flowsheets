"use client";

import { useState } from "react";

interface DataTypeCheck {
    compatible: boolean;
    issue: string | null;
}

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
    dataTypeCheck: DataTypeCheck;
    parentScore: string | null;
    status: "GAP" | "MATCHED" | "PARTIAL" | "ORPHANED";
}

type FilterStatus = "ALL" | "GAP" | "MATCHED" | "PARTIAL" | "ORPHANED";

const STATUS_CONFIG = {
    GAP: {
        label: "Missing in EHR",
        emoji: "🔴",
        textColor: "text-red-500",
        bgColor: "bg-red-500/8",
        borderColor: "border-red-500/20",
    },
    PARTIAL: {
        label: "Needs Review",
        emoji: "🟡",
        textColor: "text-amber-500",
        bgColor: "bg-amber-500/8",
        borderColor: "border-amber-500/20",
    },
    MATCHED: {
        label: "Matched",
        emoji: "✅",
        textColor: "text-emerald-500",
        bgColor: "bg-emerald-500/8",
        borderColor: "border-emerald-500/20",
    },
    ORPHANED: {
        label: "EHR Only",
        emoji: "🔵",
        textColor: "text-blue-500",
        bgColor: "bg-blue-500/8",
        borderColor: "border-blue-500/20",
    },
};

export function GapReportTable({ entries }: { entries: GapEntry[] }) {
    const [filter, setFilter] = useState<FilterStatus>("ALL");
    const [searchQuery, setSearchQuery] = useState("");
    const [expandedRow, setExpandedRow] = useState<number | null>(null);

    const filteredEntries = entries.filter((entry) => {
        if (filter !== "ALL" && entry.status !== filter) return false;

        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            return (
                entry.paperField?.toLowerCase().includes(q) ||
                entry.paperRawLabel?.toLowerCase().includes(q) ||
                entry.eprField?.toLowerCase().includes(q) ||
                entry.eprDisplayName?.toLowerCase().includes(q) ||
                entry.eprObservationName?.toLowerCase().includes(q) ||
                entry.paperSection?.toLowerCase().includes(q) ||
                entry.eprSection?.toLowerCase().includes(q) ||
                entry.parentScore?.toLowerCase().includes(q)
            );
        }
        return true;
    });

    const counts = {
        ALL: entries.length,
        GAP: entries.filter((e) => e.status === "GAP").length,
        PARTIAL: entries.filter((e) => e.status === "PARTIAL").length,
        MATCHED: entries.filter((e) => e.status === "MATCHED").length,
        ORPHANED: entries.filter((e) => e.status === "ORPHANED").length,
    };

    return (
        <div className="space-y-4">
            {/* Filter Bar */}
            <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 bg-surface rounded-lg border border-border p-1">
                    {(["ALL", "GAP", "PARTIAL", "MATCHED", "ORPHANED"] as FilterStatus[]).map(
                        (status) => (
                            <button
                                key={status}
                                onClick={() => setFilter(status)}
                                className={`px-3 py-1.5 text-xs rounded-md transition-all duration-150 ${filter === status
                                        ? status === "ALL"
                                            ? "bg-accent-primary text-white"
                                            : `${STATUS_CONFIG[status as keyof typeof STATUS_CONFIG].bgColor} ${STATUS_CONFIG[status as keyof typeof STATUS_CONFIG].textColor}`
                                        : "text-text-muted hover:text-foreground"
                                    }`}
                            >
                                {status === "ALL"
                                    ? "All"
                                    : STATUS_CONFIG[status as keyof typeof STATUS_CONFIG].emoji}{" "}
                                {status === "ALL"
                                    ? "All"
                                    : STATUS_CONFIG[status as keyof typeof STATUS_CONFIG].label}{" "}
                                <span className="opacity-60">({counts[status]})</span>
                            </button>
                        )
                    )}
                </div>

                {/* Search */}
                <div className="relative flex-1 min-w-[200px]">
                    <svg
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                    </svg>
                    <input
                        type="text"
                        placeholder="Search fields, sections, observation names..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-10 pr-4 py-2 text-sm rounded-lg bg-surface border border-border 
              text-foreground placeholder:text-text-muted focus:outline-none focus:border-accent-primary/50"
                    />
                </div>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-border overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="bg-surface border-b border-border">
                                <th className="text-left px-4 py-3 text-xs font-medium text-text-muted uppercase tracking-wider w-12">
                                    Status
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-medium text-text-muted uppercase tracking-wider">
                                    Paper Field
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-medium text-text-muted uppercase tracking-wider">
                                    EHR Match
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-medium text-text-muted uppercase tracking-wider w-32">
                                    Value Check
                                </th>
                                <th className="text-left px-4 py-3 text-xs font-medium text-text-muted uppercase tracking-wider w-16">
                                    Score
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredEntries.map((entry, idx) => {
                                const config = STATUS_CONFIG[entry.status];
                                const isExpanded = expandedRow === idx;

                                return (
                                    <>
                                        <tr
                                            key={idx}
                                            onClick={() =>
                                                setExpandedRow(isExpanded ? null : idx)
                                            }
                                            className={`border-b border-border/50 hover:bg-surface-hover transition-colors cursor-pointer ${config.bgColor}`}
                                        >
                                            {/* Status */}
                                            <td className="px-4 py-3">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium ${config.bgColor} ${config.textColor} ${config.borderColor} border`}
                                                >
                                                    {config.emoji}
                                                </span>
                                            </td>

                                            {/* Paper Field */}
                                            <td className="px-4 py-3">
                                                {entry.paperField ? (
                                                    <div>
                                                        <span className="text-foreground font-medium">
                                                            {entry.paperField}
                                                        </span>
                                                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                                            {entry.paperSection && (
                                                                <span className="text-xs text-text-muted">
                                                                    {entry.paperSection}
                                                                </span>
                                                            )}
                                                            {entry.parentScore && (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 border border-purple-500/30 text-purple-400">
                                                                    🧮 {entry.parentScore}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span className="text-text-muted italic">
                                                        Not on paper form
                                                    </span>
                                                )}
                                            </td>

                                            {/* EHR Match */}
                                            <td className="px-4 py-3">
                                                {entry.eprField ? (
                                                    <div>
                                                        <span className="text-foreground">
                                                            {entry.eprDisplayName || entry.eprField}
                                                        </span>
                                                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                                                            {entry.eprSection && (
                                                                <span className="text-xs text-text-muted">
                                                                    {entry.eprSection}
                                                                </span>
                                                            )}
                                                            {entry.eprRequiresPickList && (
                                                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-500">
                                                                    📋 Pick-list
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span className="text-text-muted italic">
                                                        Not built in EHR
                                                    </span>
                                                )}
                                            </td>

                                            {/* Value Check */}
                                            <td className="px-4 py-3">
                                                {entry.paperDataType && entry.eprDataType ? (
                                                    entry.dataTypeCheck.compatible ? (
                                                        <span className="text-xs text-emerald-500">
                                                            ✓ Compatible
                                                        </span>
                                                    ) : (
                                                        <span className="text-xs text-red-400 flex items-center gap-1">
                                                            ⚠️ Mismatch
                                                        </span>
                                                    )
                                                ) : (
                                                    <span className="text-text-muted text-xs">—</span>
                                                )}
                                            </td>

                                            {/* Score */}
                                            <td className="px-4 py-3">
                                                {entry.matchScore > 0 ? (
                                                    <span
                                                        className={`text-xs font-mono ${entry.matchScore >= 0.75
                                                                ? "text-emerald-500"
                                                                : entry.matchScore >= 0.55
                                                                    ? "text-amber-500"
                                                                    : "text-text-muted"
                                                            }`}
                                                    >
                                                        {(entry.matchScore * 100).toFixed(0)}%
                                                    </span>
                                                ) : (
                                                    <span className="text-text-muted text-xs">—</span>
                                                )}
                                            </td>
                                        </tr>

                                        {/* Expanded Detail Row */}
                                        {isExpanded && (
                                            <tr key={`${idx}-detail`} className="bg-surface/50">
                                                <td colSpan={5} className="px-6 py-4">
                                                    <div className="grid grid-cols-2 gap-6 text-xs">
                                                        {/* Paper Details */}
                                                        <div className="space-y-2">
                                                            <p className="font-medium text-text-muted uppercase tracking-wider text-[11px]">
                                                                Paper Form
                                                            </p>
                                                            {entry.paperRawLabel && (
                                                                <p>
                                                                    <span className="text-text-muted">Raw Label: </span>
                                                                    <span className="font-mono text-foreground">
                                                                        {entry.paperRawLabel}
                                                                    </span>
                                                                </p>
                                                            )}
                                                            {entry.paperDataType && (
                                                                <p>
                                                                    <span className="text-text-muted">Input Format: </span>
                                                                    <span className="text-foreground">
                                                                        {entry.paperDataType}
                                                                    </span>
                                                                </p>
                                                            )}
                                                            {entry.paperSection && (
                                                                <p>
                                                                    <span className="text-text-muted">Section: </span>
                                                                    <span className="text-foreground">
                                                                        {entry.paperSection}
                                                                    </span>
                                                                </p>
                                                            )}
                                                        </div>

                                                        {/* EHR Details */}
                                                        <div className="space-y-2">
                                                            <p className="font-medium text-text-muted uppercase tracking-wider text-[11px]">
                                                                EHR Build
                                                            </p>
                                                            {entry.eprObservationName && (
                                                                <p>
                                                                    <span className="text-text-muted">Obs Name: </span>
                                                                    <span className="font-mono text-foreground">
                                                                        {entry.eprObservationName}
                                                                    </span>
                                                                </p>
                                                            )}
                                                            {entry.eprDataType && (
                                                                <p>
                                                                    <span className="text-text-muted">Data Type: </span>
                                                                    <span className="text-foreground">
                                                                        {entry.eprDataType}
                                                                    </span>
                                                                </p>
                                                            )}
                                                            {entry.matchedVia && (
                                                                <p>
                                                                    <span className="text-text-muted">Matched Via: </span>
                                                                    <span className="text-foreground">
                                                                        {entry.matchedVia}
                                                                    </span>
                                                                </p>
                                                            )}
                                                        </div>

                                                        {/* Data Type Issue */}
                                                        {entry.dataTypeCheck.issue && (
                                                            <div className="col-span-2 mt-2 px-3 py-2 rounded-lg bg-red-500/5 border border-red-500/20">
                                                                <p className="text-red-400">
                                                                    ⚠️ {entry.dataTypeCheck.issue}
                                                                </p>
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {filteredEntries.length === 0 && (
                    <div className="p-8 text-center text-text-muted text-sm">
                        No entries match your filter.
                    </div>
                )}
            </div>

            {/* Footer */}
            <p className="text-xs text-text-muted text-right">
                Showing {filteredEntries.length} of {entries.length} entries · Click a
                row for details
            </p>
        </div>
    );
}
