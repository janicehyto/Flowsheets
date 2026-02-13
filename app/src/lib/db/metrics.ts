// Performance metrics for monitoring and analytics
import prisma from "./index";
import { LogAction, LogStatus } from "./types";

export interface PerformanceMetrics {
  period: {
    start: Date;
    end: Date;
  };
  throughput: {
    documentsProcessed: number;
    documentsPerHour: number;
    batchesProcessed: number;
    batchesPerHour: number;
  };
  latency: {
    classificationP50Ms: number;
    classificationP95Ms: number;
    classificationAvgMs: number;
    extractionP50Ms: number;
    extractionP95Ms: number;
    extractionAvgMs: number;
  };
  errorRates: {
    classificationErrorRate: number;
    extractionErrorRate: number;
    overallErrorRate: number;
    totalErrors: number;
  };
  cacheEfficiency: {
    cacheHits: number;
    totalClassifications: number;
    cacheHitRate: number;
  };
}

// Calculate percentile from sorted array
function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const idx = Math.floor(arr.length * p);
  return arr[Math.min(idx, arr.length - 1)];
}

// Get comprehensive performance metrics
export async function getPerformanceMetrics(
  startDate: Date = new Date(Date.now() - 24 * 60 * 60 * 1000), // Default: last 24 hours
  endDate: Date = new Date()
): Promise<PerformanceMetrics> {
  const where = {
    createdAt: { gte: startDate, lte: endDate },
  };

  // Get all relevant logs in parallel
  const [
    classificationLogs,
    extractionLogs,
    cacheHitLogs,
    allLogs,
    docCount,
    batchCount,
  ] = await Promise.all([
    // Classification timing
    prisma.processingLog.findMany({
      where: { ...where, action: LogAction.CLASSIFY, durationMs: { not: null } },
      select: { durationMs: true, status: true },
      orderBy: { durationMs: "asc" },
    }),
    // Extraction timing
    prisma.processingLog.findMany({
      where: { ...where, action: LogAction.EXTRACT, durationMs: { not: null } },
      select: { durationMs: true, status: true },
      orderBy: { durationMs: "asc" },
    }),
    // Cache hits
    prisma.processingLog.count({
      where: { ...where, action: LogAction.CACHE_HIT },
    }),
    // All logs for error rate
    prisma.processingLog.findMany({
      where,
      select: { status: true, action: true },
    }),
    // Document throughput
    prisma.document.count({ where: { createdAt: where.createdAt } }),
    // Batch throughput
    prisma.batch.count({ where: { createdAt: where.createdAt } }),
  ]);

  // Calculate time period in hours
  const hours = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60);

  // Extract durations for percentile calculation
  const classificationMs = classificationLogs
    .filter((l) => l.status === LogStatus.SUCCESS && l.durationMs)
    .map((l) => l.durationMs!);
  const extractionMs = extractionLogs
    .filter((l) => l.status === LogStatus.SUCCESS && l.durationMs)
    .map((l) => l.durationMs!);

  // Calculate error rates
  const classifySuccess = classificationLogs.filter(
    (l) => l.status === LogStatus.SUCCESS
  ).length;
  const classifyFailure = classificationLogs.filter(
    (l) => l.status === LogStatus.FAILURE
  ).length;
  const extractSuccess = extractionLogs.filter(
    (l) => l.status === LogStatus.SUCCESS
  ).length;
  const extractFailure = extractionLogs.filter(
    (l) => l.status === LogStatus.FAILURE
  ).length;

  const totalSuccess = allLogs.filter(
    (l) => l.status === LogStatus.SUCCESS
  ).length;
  const totalFailure = allLogs.filter(
    (l) => l.status === LogStatus.FAILURE
  ).length;

  // Cache efficiency: cache hits vs total classifications
  const totalClassifications = classifySuccess + classifyFailure + cacheHitLogs;

  return {
    period: {
      start: startDate,
      end: endDate,
    },
    throughput: {
      documentsProcessed: docCount,
      documentsPerHour: hours > 0 ? Math.round((docCount / hours) * 10) / 10 : 0,
      batchesProcessed: batchCount,
      batchesPerHour: hours > 0 ? Math.round((batchCount / hours) * 10) / 10 : 0,
    },
    latency: {
      classificationP50Ms: percentile(classificationMs, 0.5),
      classificationP95Ms: percentile(classificationMs, 0.95),
      classificationAvgMs:
        classificationMs.length > 0
          ? Math.round(
              classificationMs.reduce((a, b) => a + b, 0) / classificationMs.length
            )
          : 0,
      extractionP50Ms: percentile(extractionMs, 0.5),
      extractionP95Ms: percentile(extractionMs, 0.95),
      extractionAvgMs:
        extractionMs.length > 0
          ? Math.round(
              extractionMs.reduce((a, b) => a + b, 0) / extractionMs.length
            )
          : 0,
    },
    errorRates: {
      classificationErrorRate:
        classifySuccess + classifyFailure > 0
          ? Math.round(
              (classifyFailure / (classifySuccess + classifyFailure)) * 1000
            ) / 1000
          : 0,
      extractionErrorRate:
        extractSuccess + extractFailure > 0
          ? Math.round(
              (extractFailure / (extractSuccess + extractFailure)) * 1000
            ) / 1000
          : 0,
      overallErrorRate:
        totalSuccess + totalFailure > 0
          ? Math.round(
              (totalFailure / (totalSuccess + totalFailure)) * 1000
            ) / 1000
          : 0,
      totalErrors: totalFailure,
    },
    cacheEfficiency: {
      cacheHits: cacheHitLogs,
      totalClassifications,
      cacheHitRate:
        totalClassifications > 0
          ? Math.round((cacheHitLogs / totalClassifications) * 1000) / 1000
          : 0,
    },
  };
}

// Get processing trends over time (hourly buckets)
export async function getProcessingTrends(
  startDate: Date = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000), // Last 7 days
  endDate: Date = new Date(),
  bucketHours: number = 24 // Daily buckets by default
): Promise<
  Array<{
    bucketStart: Date;
    bucketEnd: Date;
    documents: number;
    successes: number;
    failures: number;
    avgLatencyMs: number;
  }>
> {
  const buckets: Array<{
    bucketStart: Date;
    bucketEnd: Date;
    documents: number;
    successes: number;
    failures: number;
    avgLatencyMs: number;
  }> = [];

  const bucketMs = bucketHours * 60 * 60 * 1000;
  let currentStart = new Date(startDate);

  while (currentStart < endDate) {
    const currentEnd = new Date(
      Math.min(currentStart.getTime() + bucketMs, endDate.getTime())
    );

    const [docs, logs] = await Promise.all([
      prisma.document.count({
        where: {
          createdAt: { gte: currentStart, lt: currentEnd },
        },
      }),
      prisma.processingLog.findMany({
        where: {
          createdAt: { gte: currentStart, lt: currentEnd },
        },
        select: { status: true, durationMs: true },
      }),
    ]);

    const successes = logs.filter((l) => l.status === LogStatus.SUCCESS).length;
    const failures = logs.filter((l) => l.status === LogStatus.FAILURE).length;
    const durations = logs
      .filter((l) => l.durationMs)
      .map((l) => l.durationMs!);
    const avgLatency =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : 0;

    buckets.push({
      bucketStart: currentStart,
      bucketEnd: currentEnd,
      documents: docs,
      successes,
      failures,
      avgLatencyMs: avgLatency,
    });

    currentStart = currentEnd;
  }

  return buckets;
}
