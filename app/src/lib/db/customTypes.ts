// Custom document type operations
import prisma from "./index";
import { DocumentType } from "./types";
import { customTypesCache, invalidateCache } from "../cache";
import type { CustomDocumentType } from "../../generated/prisma/client";

const CACHE_KEY = "active-custom-types";

export interface CreateCustomTypeInput {
  name: string;
  code: string;
  description: string;
  parentType?: DocumentType;
  keyIndicators: string[];
  examples?: string[];
  priority?: number;
  extractionSchema?: Record<string, unknown>;
}

export interface UpdateCustomTypeInput {
  name?: string;
  description?: string;
  parentType?: DocumentType | null;
  keyIndicators?: string[];
  examples?: string[];
  priority?: number;
  extractionSchema?: Record<string, unknown>;
  isActive?: boolean;
}

// Create a new custom document type
export async function createCustomType(
  input: CreateCustomTypeInput
): Promise<CustomDocumentType> {
  const result = await prisma.customDocumentType.create({
    data: {
      name: input.name,
      code: input.code.toUpperCase().replace(/\s+/g, "_"),
      description: input.description,
      parentType: input.parentType,
      keyIndicators: JSON.stringify(input.keyIndicators),
      examples: input.examples ? JSON.stringify(input.examples) : null,
      priority: input.priority || 0,
      extractionSchema: input.extractionSchema
        ? JSON.stringify(input.extractionSchema)
        : null,
    },
  });

  // Invalidate cache
  invalidateCache("customTypes");
  return result;
}

// Get all active custom types, ordered by priority (with caching)
export async function getActiveCustomTypes(): Promise<
  Array<{
    id: string;
    name: string;
    code: string;
    description: string;
    parentType: DocumentType | null;
    keyIndicators: string[];
    examples: string[];
    priority: number;
  }>
> {
  // Check cache first
  const cached = customTypesCache.get(CACHE_KEY);
  if (cached) {
    return cached.types;
  }

  const types = await prisma.customDocumentType.findMany({
    where: { isActive: true },
    orderBy: [{ priority: "desc" }, { name: "asc" }],
  });

  const result = types.map((t) => ({
    id: t.id,
    name: t.name,
    code: t.code,
    description: t.description,
    parentType: t.parentType,
    keyIndicators: JSON.parse(t.keyIndicators) as string[],
    examples: t.examples ? (JSON.parse(t.examples) as string[]) : [],
    priority: t.priority,
  }));

  // Generate and cache the prompt as well
  const prompt = generatePromptFromTypes(result);
  customTypesCache.set(CACHE_KEY, { types: result, prompt });

  return result;
}

// Get all custom types (including inactive)
export async function getAllCustomTypes() {
  const types = await prisma.customDocumentType.findMany({
    orderBy: [{ isActive: "desc" }, { priority: "desc" }, { name: "asc" }],
  });

  return types.map((t) => ({
    ...t,
    keyIndicators: JSON.parse(t.keyIndicators) as string[],
    examples: t.examples ? (JSON.parse(t.examples) as string[]) : [],
    extractionSchema: t.extractionSchema
      ? JSON.parse(t.extractionSchema)
      : null,
  }));
}

// Get custom type by code
export async function getCustomTypeByCode(code: string) {
  const type = await prisma.customDocumentType.findUnique({
    where: { code: code.toUpperCase() },
  });

  if (!type) return null;

  return {
    ...type,
    keyIndicators: JSON.parse(type.keyIndicators) as string[],
    examples: type.examples ? (JSON.parse(type.examples) as string[]) : [],
    extractionSchema: type.extractionSchema
      ? JSON.parse(type.extractionSchema)
      : null,
  };
}

// Update a custom document type
export async function updateCustomType(
  code: string,
  input: UpdateCustomTypeInput
): Promise<CustomDocumentType> {
  const updateData: Record<string, unknown> = {};

  if (input.name !== undefined) updateData.name = input.name;
  if (input.description !== undefined)
    updateData.description = input.description;
  if (input.parentType !== undefined) updateData.parentType = input.parentType;
  if (input.keyIndicators !== undefined)
    updateData.keyIndicators = JSON.stringify(input.keyIndicators);
  if (input.examples !== undefined)
    updateData.examples = JSON.stringify(input.examples);
  if (input.priority !== undefined) updateData.priority = input.priority;
  if (input.extractionSchema !== undefined)
    updateData.extractionSchema = JSON.stringify(input.extractionSchema);
  if (input.isActive !== undefined) updateData.isActive = input.isActive;

  const result = await prisma.customDocumentType.update({
    where: { code: code.toUpperCase() },
    data: updateData,
  });

  // Invalidate cache
  invalidateCache("customTypes");
  return result;
}

// Delete a custom document type
export async function deleteCustomType(code: string): Promise<void> {
  await prisma.customDocumentType.delete({
    where: { code: code.toUpperCase() },
  });

  // Invalidate cache
  invalidateCache("customTypes");
}

// Helper function to generate prompt from types (used internally and for caching)
function generatePromptFromTypes(
  customTypes: Array<{
    name: string;
    code: string;
    description: string;
    parentType: DocumentType | null;
    keyIndicators: string[];
    examples: string[];
  }>
): string {
  if (customTypes.length === 0) {
    return "";
  }

  let prompt = "\n## Custom Document Types (Organization-Specific)\n\n";
  prompt +=
    "Check these FIRST before the standard categories. These are organization-specific document types:\n\n";

  for (const type of customTypes) {
    prompt += `${customTypes.indexOf(type) + 6}. **${type.name}** (Code: ${type.code})\n`;
    prompt += `   - PURPOSE: ${type.description}\n`;
    prompt += `   - KEY INDICATORS:\n`;
    for (const indicator of type.keyIndicators) {
      prompt += `     * ${indicator}\n`;
    }
    if (type.examples.length > 0) {
      prompt += `   - Examples: ${type.examples.join(", ")}\n`;
    }
    if (type.parentType) {
      prompt += `   - Base Type: ${type.parentType}\n`;
    }
    prompt += "\n";
  }

  return prompt;
}

// Generate prompt section for custom types (with caching)
export async function generateCustomTypesPrompt(): Promise<string> {
  // Check cache first
  const cached = customTypesCache.get(CACHE_KEY);
  if (cached) {
    return cached.prompt;
  }

  // This will populate the cache
  const customTypes = await getActiveCustomTypes();
  return generatePromptFromTypes(customTypes);
}

// Seed default custom types (for demo/testing)
export async function seedDefaultCustomTypes(): Promise<void> {
  const defaults: CreateCustomTypeInput[] = [
    {
      name: "Lab Results Summary",
      code: "LAB_RESULTS_SUMMARY",
      description:
        "Compiled summary of laboratory test results, often multi-page with tables",
      keyIndicators: [
        "Contains 'Laboratory Results' or 'Lab Report' header",
        "Multiple test result tables with reference ranges",
        "Patient demographic information with lab-specific formatting",
        "Specimen collection date and processing information",
      ],
      examples: [
        "Comprehensive Metabolic Panel",
        "CBC Summary",
        "Lipid Panel Results",
      ],
      parentType: "CLINICAL_DOCUMENTATION",
      priority: 10,
    },
    {
      name: "Consent Form",
      code: "CONSENT_FORM",
      description:
        "Patient consent documentation for procedures, treatments, or participation",
      keyIndicators: [
        "Contains 'Consent', 'Authorization', or 'Agreement' in title",
        "Signature lines for patient and witness",
        "List of risks, benefits, and alternatives",
        "Date and time fields for signatures",
      ],
      examples: [
        "Surgical Consent",
        "Research Consent",
        "HIPAA Authorization",
        "Procedure Consent",
      ],
      priority: 8,
    },
    {
      name: "Referral Letter",
      code: "REFERRAL_LETTER",
      description:
        "Documentation referring a patient to another provider or specialist",
      keyIndicators: [
        "Contains 'Referral' or 'Consultation Request' header",
        "From/To provider information",
        "Reason for referral",
        "Patient clinical summary",
      ],
      examples: [
        "Specialist Referral",
        "Cardiology Consult Request",
        "Physical Therapy Referral",
      ],
      parentType: "CLINICAL_DOCUMENTATION",
      priority: 5,
    },
  ];

  for (const type of defaults) {
    const existing = await prisma.customDocumentType.findUnique({
      where: { code: type.code },
    });

    if (!existing) {
      await createCustomType(type);
    }
  }
}
