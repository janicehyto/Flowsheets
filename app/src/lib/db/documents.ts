// Document CRUD operations
import prisma from "./index";
import {
  CreateDocumentInput,
  DocumentQueryFilters,
  PaginationOptions,
  PaginatedResult,
  DocumentStatus,
  LogAction,
  LogStatus,
  DocumentWithRelations,
} from "./types";
import type { Document, Prisma } from "../../generated/prisma/client";

// Create a new document record
export async function createDocument(
  input: CreateDocumentInput
): Promise<Document> {
  const document = await prisma.document.create({
    data: {
      fileName: input.fileName,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      fileHash: input.fileHash,
      batchId: input.batchId,
      fileData: input.fileData,
      status: DocumentStatus.PENDING,
    },
    include: {
      classification: true,
      extraction: true,
    },
  });

  // Log the upload
  await prisma.processingLog.create({
    data: {
      documentId: document.id,
      action: LogAction.UPLOAD,
      status: LogStatus.SUCCESS,
      message: `Document uploaded: ${input.fileName}`,
    },
  });

  return document;
}

// Get document by ID with all relations
export async function getDocumentById(id: string) {
  return prisma.document.findUnique({
    where: { id },
    include: {
      classification: true,
      extraction: {
        include: {
          extractedFields: true,
        },
      },
      processingLogs: {
        orderBy: { createdAt: "desc" },
      },
      batch: true,
    },
  });
}

// Update document status
export async function updateDocumentStatus(
  id: string,
  status: DocumentStatus,
  processedAt?: Date
): Promise<Document> {
  return prisma.document.update({
    where: { id },
    data: {
      status,
      processedAt:
        processedAt ||
        (status === DocumentStatus.COMPLETED ? new Date() : undefined),
    },
  });
}

// Query documents with filters and pagination
export async function queryDocuments(
  filters: DocumentQueryFilters = {},
  pagination: PaginationOptions = {}
): Promise<PaginatedResult<DocumentWithRelations>> {
  const {
    page = 1,
    limit = 20,
    orderBy = "createdAt",
    order = "desc",
  } = pagination;
  const skip = (page - 1) * limit;

  // Build where clause
  const where: Prisma.DocumentWhereInput = {
    deletedAt: null, // Exclude soft-deleted
  };

  if (filters.status) {
    where.status = filters.status;
  }

  if (filters.documentType) {
    where.classification = {
      documentType: filters.documentType,
    };
  }

  if (filters.startDate || filters.endDate) {
    where.createdAt = {};
    if (filters.startDate) {
      where.createdAt.gte = filters.startDate;
    }
    if (filters.endDate) {
      where.createdAt.lte = filters.endDate;
    }
  }

  if (filters.batchId) {
    where.batchId = filters.batchId;
  }

  if (filters.search) {
    where.fileName = {
      contains: filters.search,
    };
  }

  // Execute queries in parallel
  const [data, total] = await Promise.all([
    prisma.document.findMany({
      where,
      skip,
      take: limit,
      orderBy: { [orderBy]: order },
      include: {
        classification: true,
        extraction: true,
      },
    }),
    prisma.document.count({ where }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

// Soft delete document
export async function softDeleteDocument(id: string): Promise<Document> {
  const document = await prisma.document.update({
    where: { id },
    data: {
      deletedAt: new Date(),
    },
  });

  await prisma.processingLog.create({
    data: {
      documentId: id,
      action: LogAction.DELETE,
      status: LogStatus.SUCCESS,
    },
  });

  return document;
}

// Get documents by file hash (deduplication check)
export async function findDocumentByHash(fileHash: string) {
  return prisma.document.findFirst({
    where: {
      fileHash,
      deletedAt: null,
    },
    include: {
      classification: true,
      extraction: true,
    },
  });
}

// Get processing statistics
export async function getProcessingStats(startDate?: Date, endDate?: Date) {
  const where: Prisma.DocumentWhereInput = {
    deletedAt: null,
  };

  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt.gte = startDate;
    if (endDate) where.createdAt.lte = endDate;
  }

  const stats = await prisma.document.groupBy({
    by: ["status"],
    where,
    _count: { status: true },
  });

  const classificationStats = await prisma.classification.groupBy({
    by: ["documentType"],
    _count: { documentType: true },
    _avg: { confidence: true },
  });

  return {
    byStatus: stats.reduce(
      (acc: Record<string, number>, s: typeof stats[0]) => ({ ...acc, [s.status]: s._count.status }),
      {} as Record<string, number>
    ),
    byDocumentType: classificationStats.map((c: typeof classificationStats[0]) => ({
      type: c.documentType,
      count: c._count.documentType,
      avgConfidence: c._avg.confidence,
    })),
  };
}
