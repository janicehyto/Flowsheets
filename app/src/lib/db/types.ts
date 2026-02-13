// TypeScript interfaces and enum mappings for database operations
import {
  DocumentStatus,
  DocumentType,
  BatchStatus,
  LogAction,
  ProcessingStage,
  LogStatus,
  FeedbackType,
} from "../../generated/prisma/client";
import type {
  Document,
  Classification,
  Extraction,
} from "../../generated/prisma/client";

// Re-export Prisma enums
export {
  DocumentStatus,
  DocumentType,
  BatchStatus,
  LogAction,
  ProcessingStage,
  LogStatus,
  FeedbackType,
};

// Document with relations type
export type DocumentWithRelations = Document & {
  classification: Classification | null;
  extraction: Extraction | null;
};

// Input types for creating records
export interface CreateDocumentInput {
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileHash?: string;
  batchId?: string;
  fileData?: string;  // Base64 encoded file for async processing
}

export interface CreateClassificationInput {
  documentId: string;
  documentType: DocumentType;
  subtype?: string;
  confidence: number;
  reasoning: string;
  modelUsed?: string;
  processingTimeMs?: number;
  pagesAnalyzed?: number;
}

export interface CreateExtractionInput {
  documentId: string;
  extractedData: Record<string, unknown>;
  fieldConfidence?: Record<string, number>;
  schemaUsed?: string;
  validationResult?: { valid: boolean; errors: Record<string, string[]> };
  modelUsed?: string;
  processingTimeMs?: number;
}

export interface OverrideClassificationInput {
  documentId: string;
  newType: DocumentType;
  newSubtype?: string;
}

// Query filters
export interface DocumentQueryFilters {
  status?: DocumentStatus;
  documentType?: DocumentType;
  startDate?: Date;
  endDate?: Date;
  batchId?: string;
  search?: string;
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
  orderBy?: "createdAt" | "updatedAt" | "processedAt";
  order?: "asc" | "desc";
}

// Response types
export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Utility: Map frontend status string to DB enum
export function mapStatusToEnum(status: string): DocumentStatus {
  const mapping: Record<string, DocumentStatus> = {
    pending: DocumentStatus.PENDING,
    classifying: DocumentStatus.CLASSIFYING,
    extracting: DocumentStatus.EXTRACTING,
    completed: DocumentStatus.COMPLETED,
    error: DocumentStatus.ERROR,
    review: DocumentStatus.REVIEW,
  };
  return mapping[status] || DocumentStatus.PENDING;
}

// Utility: Map document type string to enum
export function mapDocumentTypeToEnum(type: string): DocumentType {
  const mapping: Record<string, DocumentType> = {
    Flowsheet: DocumentType.FLOWSHEET,
    "Clinical Documentation": DocumentType.CLINICAL_DOCUMENTATION,
    Orders: DocumentType.ORDERS,
    "Patient Education": DocumentType.PATIENT_EDUCATION,
    Unknown: DocumentType.UNKNOWN,
  };
  return mapping[type] || DocumentType.UNKNOWN;
}

// Utility: Map DB enum to frontend string
export function mapDocumentTypeToString(type: DocumentType): string {
  const mapping: Record<DocumentType, string> = {
    [DocumentType.FLOWSHEET]: "Flowsheet",
    [DocumentType.CLINICAL_DOCUMENTATION]: "Clinical Documentation",
    [DocumentType.ORDERS]: "Orders",
    [DocumentType.PATIENT_EDUCATION]: "Patient Education",
    [DocumentType.UNKNOWN]: "Unknown",
  };
  return mapping[type];
}

// Utility: Map DB status enum to frontend string
export function mapStatusToString(status: DocumentStatus): string {
  const mapping: Record<DocumentStatus, string> = {
    [DocumentStatus.PENDING]: "pending",
    [DocumentStatus.CLASSIFYING]: "classifying",
    [DocumentStatus.EXTRACTING]: "extracting",
    [DocumentStatus.COMPLETED]: "completed",
    [DocumentStatus.ERROR]: "error",
    [DocumentStatus.REVIEW]: "review",
  };
  return mapping[status];
}
