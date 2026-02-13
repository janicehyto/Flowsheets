import { NextRequest, NextResponse } from "next/server";
import {
  createCustomType,
  getAllCustomTypes,
  getActiveCustomTypes,
  seedDefaultCustomTypes,
  generateCustomTypesPrompt,
} from "@/lib/db/customTypes";
import { mapDocumentTypeToEnum } from "@/lib/db/types";

// GET /api/custom-types - List custom document types
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "all";

    switch (view) {
      case "active": {
        const types = await getActiveCustomTypes();
        return NextResponse.json(types);
      }

      case "prompt": {
        // Get the prompt section for custom types (useful for testing)
        const prompt = await generateCustomTypesPrompt();
        return NextResponse.json({ prompt });
      }

      case "all":
      default: {
        const types = await getAllCustomTypes();
        return NextResponse.json(types);
      }
    }
  } catch (error) {
    console.error("Custom Types Error:", error);
    return NextResponse.json(
      { error: "Failed to retrieve custom types" },
      { status: 500 }
    );
  }
}

// POST /api/custom-types - Create or seed custom document types
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Special action: seed defaults
    if (body.action === "seed") {
      await seedDefaultCustomTypes();
      const types = await getAllCustomTypes();
      return NextResponse.json(
        { message: "Default custom types seeded", types },
        { status: 201 }
      );
    }

    // Create new custom type
    const { name, code, description, parentType, keyIndicators, examples, priority, extractionSchema } =
      body;

    if (!name || !code || !description || !keyIndicators) {
      return NextResponse.json(
        {
          error:
            "name, code, description, and keyIndicators are required",
        },
        { status: 400 }
      );
    }

    if (!Array.isArray(keyIndicators) || keyIndicators.length === 0) {
      return NextResponse.json(
        { error: "keyIndicators must be a non-empty array" },
        { status: 400 }
      );
    }

    const customType = await createCustomType({
      name,
      code,
      description,
      parentType: parentType ? mapDocumentTypeToEnum(parentType) : undefined,
      keyIndicators,
      examples,
      priority,
      extractionSchema,
    });

    return NextResponse.json(customType, { status: 201 });
  } catch (error) {
    console.error("Custom Types Error:", error);

    // Handle unique constraint violation
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return NextResponse.json(
        { error: "A custom type with this code already exists" },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Failed to create custom type" },
      { status: 500 }
    );
  }
}
