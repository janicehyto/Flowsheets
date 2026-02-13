import { NextRequest, NextResponse } from "next/server";
import {
  createFeedback,
  getFeedbackStats,
  getPromptImprovementSuggestions,
  getRecentFeedback,
  getMisclassificationPatterns,
} from "@/lib/db/feedback";
import { mapDocumentTypeToEnum } from "@/lib/db/types";
import { FeedbackType } from "../../../generated/prisma/client";

// POST /api/feedback - Submit classification feedback
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      classificationId,
      feedbackType,
      correctType,
      correctSubtype,
      accuracyRating,
      notes,
    } = body;

    if (!classificationId || !feedbackType) {
      return NextResponse.json(
        { error: "classificationId and feedbackType are required" },
        { status: 400 }
      );
    }

    // Validate feedbackType
    const validFeedbackTypes: FeedbackType[] = [
      "CORRECTION",
      "CONFIRMATION",
      "RATING",
    ];
    if (!validFeedbackTypes.includes(feedbackType)) {
      return NextResponse.json(
        {
          error: `Invalid feedbackType. Must be one of: ${validFeedbackTypes.join(", ")}`,
        },
        { status: 400 }
      );
    }

    // Validate rating if provided
    if (accuracyRating !== undefined) {
      if (accuracyRating < 1 || accuracyRating > 5) {
        return NextResponse.json(
          { error: "accuracyRating must be between 1 and 5" },
          { status: 400 }
        );
      }
    }

    const feedback = await createFeedback({
      classificationId,
      feedbackType,
      correctType: correctType ? mapDocumentTypeToEnum(correctType) : undefined,
      correctSubtype,
      accuracyRating,
      notes,
    });

    return NextResponse.json(feedback, { status: 201 });
  } catch (error) {
    console.error("Feedback Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to submit feedback" },
      { status: 500 }
    );
  }
}

// GET /api/feedback - Get feedback data and suggestions
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "list";

    switch (view) {
      case "stats": {
        const stats = await getFeedbackStats();
        return NextResponse.json(stats);
      }

      case "suggestions": {
        const suggestions = await getPromptImprovementSuggestions();
        return NextResponse.json(suggestions);
      }

      case "patterns": {
        const minOccurrences = parseInt(
          searchParams.get("minOccurrences") || "2"
        );
        const patterns = await getMisclassificationPatterns(minOccurrences);
        return NextResponse.json(patterns);
      }

      case "list":
      default: {
        const limit = parseInt(searchParams.get("limit") || "50");
        const feedback = await getRecentFeedback(limit);
        return NextResponse.json(feedback);
      }
    }
  } catch (error) {
    console.error("Feedback Error:", error);
    return NextResponse.json(
      { error: "Failed to retrieve feedback" },
      { status: 500 }
    );
  }
}
