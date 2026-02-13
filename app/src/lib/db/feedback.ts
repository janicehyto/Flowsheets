// Classification feedback operations for model improvement
import prisma from "./index";
import { DocumentType } from "./types";
import type {
  FeedbackType,
  ClassificationFeedback,
} from "../../generated/prisma/client";

export interface CreateFeedbackInput {
  classificationId: string;
  feedbackType: FeedbackType;
  correctType?: DocumentType;
  correctSubtype?: string;
  accuracyRating?: number;
  notes?: string;
}

// Submit feedback for a classification
export async function createFeedback(
  input: CreateFeedbackInput
): Promise<ClassificationFeedback> {
  // Get the original classification for context
  const classification = await prisma.classification.findUnique({
    where: { id: input.classificationId },
  });

  if (!classification) {
    throw new Error("Classification not found");
  }

  return prisma.classificationFeedback.create({
    data: {
      classificationId: input.classificationId,
      feedbackType: input.feedbackType,
      correctType: input.correctType,
      correctSubtype: input.correctSubtype,
      accuracyRating: input.accuracyRating,
      notes: input.notes,
      // Store context at time of feedback
      originalType: classification.documentType,
      originalSubtype: classification.subtype,
      originalConfidence: classification.confidence,
    },
  });
}

// Get feedback statistics by document type
export async function getFeedbackStats() {
  // Get correction patterns
  const corrections = await prisma.classificationFeedback.groupBy({
    by: ["originalType", "correctType"],
    where: {
      feedbackType: "CORRECTION",
      correctType: { not: null },
    },
    _count: { id: true },
  });

  // Get average accuracy ratings by type
  const ratings = await prisma.classificationFeedback.groupBy({
    by: ["originalType"],
    where: {
      feedbackType: "RATING",
      accuracyRating: { not: null },
    },
    _avg: { accuracyRating: true },
    _count: { id: true },
  });

  // Get confirmation vs correction ratio
  const feedbackCounts = await prisma.classificationFeedback.groupBy({
    by: ["feedbackType"],
    _count: { id: true },
  });

  return {
    corrections,
    ratings,
    feedbackCounts,
  };
}

// Get common misclassification patterns
export async function getMisclassificationPatterns(minOccurrences = 2) {
  const patterns = await prisma.classificationFeedback.groupBy({
    by: ["originalType", "correctType"],
    where: {
      feedbackType: "CORRECTION",
      correctType: { not: null },
    },
    _count: { id: true },
    _avg: { originalConfidence: true },
    having: {
      id: {
        _count: {
          gte: minOccurrences,
        },
      },
    },
    orderBy: {
      _count: {
        id: "desc",
      },
    },
  });

  return patterns.map((p) => ({
    from: p.originalType,
    to: p.correctType,
    occurrences: p._count.id,
    avgConfidence: p._avg.originalConfidence,
  }));
}

// Generate prompt improvement suggestions based on feedback
export async function getPromptImprovementSuggestions(): Promise<{
  suggestions: Array<{
    issue: string;
    suggestion: string;
    priority: "high" | "medium" | "low";
    affectedType: DocumentType | null;
  }>;
  stats: {
    totalFeedback: number;
    correctionRate: number;
    avgAccuracy: number | null;
  };
}> {
  const suggestions: Array<{
    issue: string;
    suggestion: string;
    priority: "high" | "medium" | "low";
    affectedType: DocumentType | null;
  }> = [];

  // Get misclassification patterns
  const patterns = await getMisclassificationPatterns(2);

  // Generate suggestions for common misclassifications
  for (const pattern of patterns) {
    if (pattern.occurrences >= 5) {
      suggestions.push({
        issue: `${pattern.from} frequently misclassified as ${pattern.to} (${pattern.occurrences} times)`,
        suggestion: `Add more distinguishing criteria between ${pattern.from} and ${pattern.to} in the classification prompt. Focus on unique structural or content indicators.`,
        priority: "high",
        affectedType: pattern.from,
      });
    } else if (pattern.occurrences >= 2) {
      suggestions.push({
        issue: `${pattern.from} occasionally misclassified as ${pattern.to} (${pattern.occurrences} times)`,
        suggestion: `Consider adding examples or clarifying edge cases between ${pattern.from} and ${pattern.to}.`,
        priority: "medium",
        affectedType: pattern.from,
      });
    }
  }

  // Get low-confidence patterns that were corrected
  const lowConfidenceCorrections = await prisma.classificationFeedback.findMany(
    {
      where: {
        feedbackType: "CORRECTION",
        originalConfidence: { lt: 0.7 },
      },
      select: {
        originalType: true,
        correctType: true,
        originalConfidence: true,
        notes: true,
      },
    }
  );

  if (lowConfidenceCorrections.length > 3) {
    suggestions.push({
      issue: `${lowConfidenceCorrections.length} corrections made on low-confidence classifications`,
      suggestion:
        "Consider using multi-page classification (maxPages=2 or 3) for ambiguous documents to improve accuracy.",
      priority: "medium",
      affectedType: null,
    });
  }

  // Calculate overall stats
  const totalFeedback = await prisma.classificationFeedback.count();
  const corrections = await prisma.classificationFeedback.count({
    where: { feedbackType: "CORRECTION" },
  });
  const avgRating = await prisma.classificationFeedback.aggregate({
    _avg: { accuracyRating: true },
    where: { accuracyRating: { not: null } },
  });

  return {
    suggestions,
    stats: {
      totalFeedback,
      correctionRate: totalFeedback > 0 ? corrections / totalFeedback : 0,
      avgAccuracy: avgRating._avg.accuracyRating,
    },
  };
}

// Get recent feedback for review
export async function getRecentFeedback(limit = 50) {
  return prisma.classificationFeedback.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      classification: {
        include: {
          document: {
            select: {
              fileName: true,
            },
          },
        },
      },
    },
  });
}
