import { NextRequest, NextResponse } from "next/server";
import { getProcessingStats } from "@/lib/db/documents";
import { getProcessingMetrics } from "@/lib/db/logs";
import { getPerformanceMetrics, getProcessingTrends } from "@/lib/db/metrics";
import { mapDocumentTypeToString, DocumentType } from "@/lib/db/types";
import { statsCache, getCacheStats } from "@/lib/cache";

// GET /api/stats - Get processing statistics and metrics
// Query params:
//   - startDate, endDate: Filter by date range
//   - include: "cache" | "performance" | "trends" | "all"
export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);

    const startDate = searchParams.get("startDate")
        ? new Date(searchParams.get("startDate")!)
        : undefined;
    const endDate = searchParams.get("endDate")
        ? new Date(searchParams.get("endDate")!)
        : undefined;

    // What to include in response
    const include = searchParams.get("include") || "";
    const includeCache = include === "cache" || include === "all";
    const includePerformance = include === "performance" || include === "all";
    const includeTrends = include === "trends" || include === "all";

    // Skip cache for special includes
    const skipCache = includeCache || includePerformance || includeTrends;

    // Generate cache key based on date range
    const cacheKey = `stats-${startDate?.toISOString() || "all"}-${endDate?.toISOString() || "all"}`;

    try {
        // Check cache first (only for basic stats)
        if (!skipCache) {
            const cached = statsCache.get(cacheKey);
            if (cached) {
                return NextResponse.json({
                    ...cached,
                    cached: true,
                });
            }
        }

        // Build response with parallel queries
        const queries: Promise<unknown>[] = [
            getProcessingStats(startDate, endDate),
            getProcessingMetrics(startDate, endDate),
        ];

        // Add performance metrics if requested
        if (includePerformance) {
            queries.push(getPerformanceMetrics(
                startDate || new Date(Date.now() - 24 * 60 * 60 * 1000),
                endDate || new Date()
            ));
        }

        // Add trends if requested
        if (includeTrends) {
            queries.push(getProcessingTrends(
                startDate || new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
                endDate || new Date()
            ));
        }

        const results = await Promise.all(queries);
        const [docStats, processingMetrics] = results as [
            Awaited<ReturnType<typeof getProcessingStats>>,
            Awaited<ReturnType<typeof getProcessingMetrics>>
        ];

        // Transform document type stats to use frontend-friendly strings
        const byDocumentType = docStats.byDocumentType.map((stat: { type: DocumentType; count: number; avgConfidence: number | null }) => ({
            type: mapDocumentTypeToString(stat.type),
            count: stat.count,
            avgConfidence: stat.avgConfidence,
        }));

        const response: Record<string, unknown> = {
            documents: {
                byStatus: docStats.byStatus,
                byDocumentType,
            },
            processing: processingMetrics,
            filters: {
                startDate: startDate?.toISOString() || null,
                endDate: endDate?.toISOString() || null,
            },
        };

        // Add optional data
        if (includeCache) {
            response.cacheStats = getCacheStats();
        }
        if (includePerformance) {
            response.performance = results[2];
        }
        if (includeTrends) {
            response.trends = results[includePerformance ? 3 : 2];
        }

        // Cache the basic response
        if (!skipCache) {
            statsCache.set(cacheKey, response);
        }

        return NextResponse.json({
            ...response,
            cached: false,
        });
    } catch (error) {
        console.error("Error fetching stats:", error);
        return NextResponse.json(
            { error: "Failed to fetch stats" },
            { status: 500 }
        );
    }
}
