// Audit logging operations
import prisma from "./index";
import { LogAction, LogStatus, ProcessingStage } from "./types";

// Create a processing log entry
export async function createLog(data: {
  documentId: string;
  action: LogAction;
  stage?: ProcessingStage;
  status: LogStatus;
  message?: string;
  errorDetails?: string;
  durationMs?: number;
}) {
  return prisma.processingLog.create({ data });
}

// Get logs for a document
export async function getLogsForDocument(documentId: string) {
  return prisma.processingLog.findMany({
    where: { documentId },
    orderBy: { createdAt: "desc" },
  });
}

// Get recent errors
export async function getRecentErrors(limit = 50) {
  return prisma.processingLog.findMany({
    where: { status: LogStatus.FAILURE },
    include: { document: true },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// Get processing metrics
export async function getProcessingMetrics(startDate?: Date, endDate?: Date) {
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {};

  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = startDate;
    if (endDate) where.createdAt.lte = endDate;
  }

  const metrics = await prisma.processingLog.groupBy({
    by: ["action", "status"],
    where,
    _count: { id: true },
    _avg: { durationMs: true },
  });

  return metrics.map((m: typeof metrics[0]) => ({
    action: m.action,
    status: m.status,
    count: m._count.id,
    avgDurationMs: m._avg.durationMs,
  }));
}
