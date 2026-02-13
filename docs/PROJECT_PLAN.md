# Project Plan: MADE (Clin Doc Gap Analysis Tool)

**Version:** 1.0  
**Date:** Feb 12, 2026  
**Status:** In Progress

---

## 📌 Objective
Build a 2-stage AI-powered document processing pipeline to automate the classification and extraction of clinical legacy documents.

## 🛠 Technology Stack
- **Frontend:** Next.js 15 (App Router), React, Tailwind CSS
- **AI/ML:** Google Gemini API via `@google/genai` SDK
  - **Stage 1 (Classification):** `gemini-2.5-flash-lite` (Cost/Speed optimized)
  - **Stage 2 (Extraction):** `gemini-2.5-flash` (Reasoning/Context window optimized)
- **State Management:** React Hooks / Context
- **Styling:** Tailwind CSS (Dark Mode default)

---

## 📅 Phase 1: Ingestion & Classification Pipeline

### 1. Project Setup & Configuration
- [x] Initialize Next.js app with Tailwind & TypeScript
- [ ] Install Google GenAI SDK (`@google/genai`)
- [ ] Configure Environment Variables (`GEMINI_API_KEY`)
- [ ] Create API route structure for processing

### 2. Stage 1: Intelligent Classification (The "Traffic Cop")
**Goal:** Rapidly identify document type using only the first page to minimize cost and latency.

- **Model:** `gemini-2.5-flash-lite`
- **Input:** First page of PDF/Image (Base64 encoded)
- **Output Schema (JSON):**
  ```json
  {
    "documentType": "Flowsheet | Clinical Note | Orders | Patient Education | Unknown",
    "subtype": "String (e.g., 'Vital Signs', 'Progress Note')",
    "confidence": "Float (0.0 - 1.0)",
    "reasoning": "String (Brief explanation of why)"
  }
  ```
- **Logic:**
  - If `confidence > 0.7`: Proceed to Stage 2.
  - If `confidence <= 0.7`: Flag for Manual Review (Exception Queue).

### 3. Stage 2: Deep Extraction (The "Specialist")
**Goal:** Extract structured key-value pairs and tabular data based on the specific document type identified in Stage 1.

- **Model:** `gemini-2.5-flash`
- **Input:** Full document content (All pages)
- **Context:** Type-specific system prompt (e.g., "You are an expert at reading ICU Flowsheets...")
- **Output Schema:** Variable, depending on `documentType` (see PRD for schemas).

### 4. Frontend Implementation
- **Upload Component:** 
  - Drag-and-drop interface.
  - Client-side file handling (convert to Base64).
- **Processing Dashboard:**
  - Real-time status indicators (Uploading -> Classifying -> Extracting).
  - Visual feedback for Classification results (Green/Yellow/Red confidence).
- **Results View:**
  - JSON display of extracted data.
  - Side-by-side view (Phase 1.5).

---

## 🚀 Execution Steps (Immediate Next Actions)

1.  **Dependencies:** Install `@google/genai`.
2.  **API Construction:**
    -   Create `src/app/api/classify/route.ts` (Stage 1).
    -   Create `src/app/api/extract/route.ts` (Stage 2).
3.  **UI Construction:**
    -   Build `UploadZone` component.
    -   Build `ProcessingQueue` component.
4.  **Integration:** Wire UI to APIs.
