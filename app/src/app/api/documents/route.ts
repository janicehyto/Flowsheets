import { NextRequest, NextResponse } from "next/server";
import {
    queryDocuments,
    softDeleteDocument,
} from "@/lib/db/documents";
import {
    mapStatusToEnum,
    mapDocumentTypeToEnum,
    mapDocumentTypeToString,
    mapStatusToString,
} from "@/lib/db/types";

// GET /api/documents - List documents with filters and pagination
export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);

    // Parse filters
    const filters = {
        status: searchParams.get("status")
            ? mapStatusToEnum(searchParams.get("status")!)
            : undefined,
        documentType: searchParams.get("type")
            ? mapDocumentTypeToEnum(searchParams.get("type")!)
            : undefined,
        startDate: searchParams.get("startDate")
            ? new Date(searchParams.get("startDate")!)
            : undefined,
        endDate: searchParams.get("endDate")
            ? new Date(searchParams.get("endDate")!)
            : undefined,
        batchId: searchParams.get("batchId") || undefined,
        search: searchParams.get("search") || undefined,
    };

    // Parse pagination
    const pagination = {
        page: parseInt(searchParams.get("page") || "1"),
        limit: Math.min(parseInt(searchParams.get("limit") || "20"), 100), // Max 100
        orderBy: (searchParams.get("orderBy") as "createdAt" | "updatedAt" | "processedAt") || "createdAt",
        order: (searchParams.get("order") as "asc" | "desc") || "desc",
    };

    try {
        const result = await queryDocuments(filters, pagination);

        // Transform response to use frontend-friendly strings
        const transformedData = result.data.map((doc) => ({
            id: doc.id,
            fileName: doc.fileName,
            fileSize: doc.fileSize,
            mimeType: doc.mimeType,
            status: mapStatusToString(doc.status),
            createdAt: doc.createdAt.toISOString(),
            updatedAt: doc.updatedAt.toISOString(),
            processedAt: doc.processedAt?.toISOString() || null,
            classification: doc.classification
                ? {
                      documentType: mapDocumentTypeToString(doc.classification.documentType),
                      subtype: doc.classification.subtype,
                      confidence: doc.classification.confidence,
                      reasoning: doc.classification.reasoning,
                  }
                : null,
            extraction: doc.extraction
                ? {
                      schemaUsed: doc.extraction.schemaUsed,
                      isValid: doc.extraction.isValid,
                      extractedData: JSON.parse(doc.extraction.extractedData),
                  }
                : null,
        }));

        return NextResponse.json({
            ...result,
            data: transformedData,
        });
    } catch (error) {
        console.error("Error fetching documents:", error);
        return NextResponse.json(
            { error: "Failed to fetch documents" },
            { status: 500 }
        );
    }
}

// DELETE /api/documents?id=xxx - Soft delete a document
export async function DELETE(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
        return NextResponse.json(
            { error: "Document ID required" },
            { status: 400 }
        );
    }

    try {
        await softDeleteDocument(id);
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Error deleting document:", error);
        return NextResponse.json(
            { error: "Failed to delete document" },
            { status: 500 }
        );
    }
}
