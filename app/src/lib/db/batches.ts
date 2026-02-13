// Batch processing operations
import prisma from "./index";
import { BatchStatus } from "./types";
import type { Batch } from "../../generated/prisma/client";
import { createHmac } from "crypto";

export interface CreateBatchInput {
  totalItems: number;
  webhookUrl?: string;
  webhookSecret?: string;
}

// Create a new batch
export async function createBatch(
  totalItems: number,
  webhookUrl?: string,
  webhookSecret?: string
): Promise<Batch> {
  return prisma.batch.create({
    data: {
      totalItems,
      completedItems: 0,
      failedItems: 0,
      status: BatchStatus.PROCESSING,
      webhookUrl,
      webhookSecret,
    },
  });
}

// Update batch progress
export async function updateBatchProgress(
  batchId: string,
  completedItems: number,
  failedItems: number
): Promise<Batch> {
  const batch = await prisma.batch.findUnique({ where: { id: batchId } });

  if (!batch) throw new Error("Batch not found");

  const isComplete = completedItems + failedItems >= batch.totalItems;
  let status: BatchStatus = BatchStatus.PROCESSING;

  if (isComplete) {
    if (failedItems === 0) {
      status = BatchStatus.COMPLETED;
    } else if (failedItems === batch.totalItems) {
      status = BatchStatus.FAILED;
    } else {
      status = BatchStatus.PARTIAL_FAILURE;
    }
  }

  return prisma.batch.update({
    where: { id: batchId },
    data: {
      completedItems,
      failedItems,
      status,
      completedAt: isComplete ? new Date() : undefined,
    },
  });
}

// Get batch with all documents
export async function getBatchWithDocuments(batchId: string) {
  return prisma.batch.findUnique({
    where: { id: batchId },
    include: {
      documents: {
        include: {
          classification: true,
          extraction: true,
        },
      },
    },
  });
}

// Get recent batches
export async function getRecentBatches(limit = 20) {
  return prisma.batch.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      _count: {
        select: { documents: true },
      },
    },
  });
}

// Link document to batch
export async function linkDocumentToBatch(
  documentId: string,
  batchId: string
): Promise<void> {
  await prisma.document.update({
    where: { id: documentId },
    data: { batchId },
  });
}

// Increment completed count and update status if needed
export async function incrementBatchCompleted(batchId: string): Promise<Batch> {
  const batch = await prisma.batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new Error("Batch not found");

  const newCompleted = batch.completedItems + 1;
  const isComplete = newCompleted + batch.failedItems >= batch.totalItems;
  let status: BatchStatus = BatchStatus.PROCESSING;

  if (isComplete) {
    if (batch.failedItems === 0) {
      status = BatchStatus.COMPLETED;
    } else {
      status = BatchStatus.PARTIAL_FAILURE;
    }
  }

  const updated = await prisma.batch.update({
    where: { id: batchId },
    data: {
      completedItems: newCompleted,
      status,
      completedAt: isComplete ? new Date() : undefined,
    },
  });

  // Fire webhook if batch is complete
  if (isComplete && updated.webhookUrl) {
    fireWebhook(updated).catch((err) =>
      console.error("Webhook error:", err)
    );
  }

  return updated;
}

// Increment failed count and update status if needed
export async function incrementBatchFailed(batchId: string): Promise<Batch> {
  const batch = await prisma.batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new Error("Batch not found");

  const newFailed = batch.failedItems + 1;
  const isComplete = batch.completedItems + newFailed >= batch.totalItems;
  let status: BatchStatus = BatchStatus.PROCESSING;

  if (isComplete) {
    if (newFailed === batch.totalItems) {
      status = BatchStatus.FAILED;
    } else {
      status = BatchStatus.PARTIAL_FAILURE;
    }
  }

  const updated = await prisma.batch.update({
    where: { id: batchId },
    data: {
      failedItems: newFailed,
      status,
      completedAt: isComplete ? new Date() : undefined,
    },
  });

  // Fire webhook if batch is complete
  if (isComplete && updated.webhookUrl) {
    fireWebhook(updated).catch((err) =>
      console.error("Webhook error:", err)
    );
  }

  return updated;
}

// Get pending documents for a batch
export async function getPendingDocumentsForBatch(batchId: string, limit = 10) {
  return prisma.document.findMany({
    where: {
      batchId,
      status: "PENDING",
      deletedAt: null,
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
}

// Clear file data after processing
export async function clearDocumentFileData(documentId: string): Promise<void> {
  await prisma.document.update({
    where: { id: documentId },
    data: { fileData: null },
  });
}

// Fire webhook notification for batch completion
async function fireWebhook(batch: Batch): Promise<void> {
  if (!batch.webhookUrl) return;

  const payload = {
    batchId: batch.id,
    status: batch.status,
    totalItems: batch.totalItems,
    completedItems: batch.completedItems,
    failedItems: batch.failedItems,
    completedAt: batch.completedAt?.toISOString(),
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  // Add HMAC signature if secret is provided
  if (batch.webhookSecret) {
    const signature = createHmac("sha256", batch.webhookSecret)
      .update(JSON.stringify(payload))
      .digest("hex");
    headers["X-Signature"] = signature;
  }

  const response = await fetch(batch.webhookUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Webhook failed with status ${response.status}`);
  }
}
