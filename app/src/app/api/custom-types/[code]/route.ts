import { NextRequest, NextResponse } from "next/server";
import {
  getCustomTypeByCode,
  updateCustomType,
  deleteCustomType,
} from "@/lib/db/customTypes";
import { mapDocumentTypeToEnum } from "@/lib/db/types";

interface RouteParams {
  params: Promise<{ code: string }>;
}

// GET /api/custom-types/[code] - Get a specific custom type
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { code } = await params;
    const customType = await getCustomTypeByCode(code);

    if (!customType) {
      return NextResponse.json(
        { error: "Custom type not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(customType);
  } catch (error) {
    console.error("Custom Types Error:", error);
    return NextResponse.json(
      { error: "Failed to retrieve custom type" },
      { status: 500 }
    );
  }
}

// PUT /api/custom-types/[code] - Update a custom type
export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const { code } = await params;
    const body = await req.json();

    const {
      name,
      description,
      parentType,
      keyIndicators,
      examples,
      priority,
      extractionSchema,
      isActive,
    } = body;

    // Validate keyIndicators if provided
    if (keyIndicators !== undefined) {
      if (!Array.isArray(keyIndicators) || keyIndicators.length === 0) {
        return NextResponse.json(
          { error: "keyIndicators must be a non-empty array" },
          { status: 400 }
        );
      }
    }

    const updatedType = await updateCustomType(code, {
      name,
      description,
      parentType:
        parentType === null
          ? null
          : parentType
            ? mapDocumentTypeToEnum(parentType)
            : undefined,
      keyIndicators,
      examples,
      priority,
      extractionSchema,
      isActive,
    });

    return NextResponse.json(updatedType);
  } catch (error) {
    console.error("Custom Types Error:", error);

    if (
      error instanceof Error &&
      error.message.includes("Record to update not found")
    ) {
      return NextResponse.json(
        { error: "Custom type not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Failed to update custom type" },
      { status: 500 }
    );
  }
}

// DELETE /api/custom-types/[code] - Delete a custom type
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const { code } = await params;
    await deleteCustomType(code);

    return NextResponse.json({ message: "Custom type deleted" });
  } catch (error) {
    console.error("Custom Types Error:", error);

    if (
      error instanceof Error &&
      error.message.includes("Record to delete does not exist")
    ) {
      return NextResponse.json(
        { error: "Custom type not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete custom type" },
      { status: 500 }
    );
  }
}
