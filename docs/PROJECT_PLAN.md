# Project Plan: MADE (Clin Doc Gap Analysis Tool)

**Version:** 1.8
**Date:** Feb 13, 2026
**Status:** Phase 4.4 Complete - Performance & Scalability Implemented

---

## Objective

Build a 2-stage AI-powered document processing pipeline to automate the classification and extraction of clinical legacy documents.

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, Tailwind CSS 4
- **AI/ML:** Google Gemini API via `@google/generative-ai` SDK
  - **Stage 1 (Classification):** `gemini-2.5-flash-lite` (Cost/Speed optimized)
  - **Stage 2 (Extraction):** `gemini-2.5-flash` (Reasoning/Context window optimized)
- **State Management:** React Hooks / Context
- **Styling:** Tailwind CSS (Dark/Light mode support)

---

## Phase 1: Ingestion & Classification Pipeline - COMPLETE

### 1. Project Setup & Configuration
- [x] Initialize Next.js app with Tailwind & TypeScript
- [x] Install Google GenAI SDK (`@google/generative-ai`)
- [x] Configure Environment Variables (`GEMINI_API_KEY`)
- [x] Create API route structure for processing

### 2. Stage 1: Intelligent Classification (The "Traffic Cop")
**Goal:** Rapidly identify document type using only the first page to minimize cost and latency.

- **Model:** `gemini-2.5-flash-lite`
- **Input:** First page of PDF/Image (Base64 encoded)
- **Output Schema (JSON):**
  ```json
  {
    "documentType": "Flowsheet | Clinical Documentation | Orders | Patient Education | Unknown",
    "subtype": "String (e.g., 'Vital Signs', 'Progress Note')",
    "confidence": "Float (0.0 - 1.0)",
    "reasoning": "String (Brief explanation of why)"
  }
  ```
- **Logic:**
  - If `confidence > 0.7`: Proceed to Stage 2.
  - If `confidence <= 0.7`: Flag for Manual Review (Exception Queue).

**Status:** [x] Complete - API route at `src/app/api/classify/route.ts`

### 3. Stage 2: Deep Extraction (The "Specialist")
**Goal:** Extract structured key-value pairs and tabular data based on the specific document type identified in Stage 1.

- **Model:** `gemini-2.5-flash`
- **Input:** Full document content (All pages)
- **Context:** Type-specific system prompt
- **Output Schema:** Variable, depending on `documentType`:
  - **Flowsheet:** Timestamped entries with fields
  - **Clinical Documentation:** SOAP structure with patient info
  - **Orders:** Array of orders with type, name, dosage, frequency, priority
  - **Patient Education:** Instructions, warnings, medications, follow-up

**Status:** [x] Complete - API route at `src/app/api/extract/route.ts`

### 4. Frontend Implementation
- [x] **Upload Component (`DocumentUploader.tsx`):**
  - Drag-and-drop interface
  - Client-side file handling (convert to Base64)
  - Single document processing mode
- [x] **Processing Queue (`ProcessingQueue.tsx`):**
  - Multi-file batch upload support
  - Real-time status indicators (Pending -> Classifying -> Extracting -> Complete/Review)
  - Visual confidence feedback (Green/Yellow/Red)
  - Queue management (remove items, clear completed)
- [x] **Results Viewer (`ResultsViewer.tsx`):**
  - Side-by-side document preview and results
  - Tabbed Classification/Extraction views
  - PDF and image preview support
  - JSON display of extracted data

---

## Phase 2: UI/UX Enhancements - COMPLETE

### 1. Export & Download Features
- [x] **JSON Export:** Download full extraction results with metadata
- [x] **CSV Export:** Flatten nested data for spreadsheet compatibility
- [x] Export buttons integrated in extraction results panel

### 2. Improved Data Display
- [x] **Formatted Table View** for Orders extraction:
  - Color-coded Type badges (Medication=blue, Lab=green, Imaging=purple, Procedure=orange)
  - Priority badges (Stat=red, Urgent=yellow, Routine=gray)
  - Responsive scrollable table layout
- [x] Automatic detection of data structure (table vs JSON view)

### 3. Theme Support
- [x] **Dark/Light Mode Toggle** with localStorage persistence
- [x] CSS variables for seamless theme switching
- [x] Smooth transitions between themes
- [x] `ThemeToggle` component in header

---

## Phase 3: Classification & Extraction Improvements - COMPLETE

### 1. Classification Improvements - COMPLETE
- [x] Manual override for misclassified documents (with automatic re-extraction)
- [x] Improved classification prompt (PURPOSE-based definitions, priority decision rules)
- [x] Feedback loop to improve model accuracy (implemented in Phase 4.3)
- [x] Support for multi-page classification context (implemented in Phase 4.3)

### 2. Extraction Enhancements - COMPLETE
- [x] Custom extraction schemas per document subtype (`lib/extractionSchemas.ts`)
  - Schemas for Vital Signs, Intake/Output, Progress Notes, H&P, Discharge Summary
  - Schemas for Medication Orders, Lab Orders, Discharge Instructions, Medication Guides
  - Schema registry with fallback defaults
- [x] Field validation and error highlighting
  - Validation rules per field (required, type, min/max, patterns, enums)
  - Visual error indicators in extraction results
  - Validation summary with error list
- [x] Confidence scores per extracted field (color-coded dots with legend)
- [x] Extraction speed optimization (`thinkingBudget: 0` for Gemini 2.5 Flash)

### 3. Backend/Infrastructure - PARTIAL
- [ ] Database storage for processed documents (deferred to Phase 4)
- [ ] User authentication (deferred to Phase 4)
- [x] Batch processing API endpoint (`/api/batch`)
  - Synchronous batch processing with rate limiting
  - Max 3 concurrent API calls with configurable delays
  - Classification and extraction in single request
- [x] Rate limiting and queue management (implemented in batch API)

### 4. Additional UI Features - COMPLETE
- [x] Drag-and-drop file reordering in queue
  - Native HTML5 drag API
  - Visual feedback during drag
  - Only available for non-processing items
- [x] Bulk export (all documents at once)
  - Export All dropdown with JSON/CSV options
  - Flattens nested data for CSV compatibility
- [x] Search/filter within extraction results
  - Queue search by filename, type, subtype
  - Status and type filter dropdowns
  - Extraction search with filtered results display

---

## File Structure

```
app/
├── prisma/
│   ├── schema.prisma                # Database schema (6 models)
│   ├── migrations/                  # Migration history
│   └── dev.db                       # SQLite database file
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── classify/route.ts    # Stage 1: Classification (with DB + dedup)
│   │   │   ├── extract/route.ts     # Stage 2: Extraction (with DB)
│   │   │   ├── batch/               # Batch processing
│   │   │   │   ├── route.ts         # POST (accept), GET (status)
│   │   │   │   └── process/route.ts # Background document processor
│   │   │   ├── documents/           # Document list & management
│   │   │   │   ├── route.ts         # GET (list), DELETE
│   │   │   │   └── [id]/route.ts    # GET single document
│   │   │   ├── feedback/route.ts    # Classification feedback & suggestions
│   │   │   ├── custom-types/        # Custom document type definitions
│   │   │   │   ├── route.ts         # GET (list), POST (create/seed)
│   │   │   │   └── [code]/route.ts  # GET, PUT, DELETE by code
│   │   │   └── stats/route.ts       # Processing statistics
│   │   ├── globals.css              # Tailwind + theme variables
│   │   ├── layout.tsx               # Root layout
│   │   └── page.tsx                 # Main page with view toggle
│   ├── components/
│   │   ├── DocumentUploader.tsx     # Single document upload + validation display
│   │   ├── ProcessingQueue.tsx      # Batch queue with drag-drop, search/filter
│   │   ├── ResultsViewer.tsx        # Side-by-side results with search
│   │   └── ThemeToggle.tsx          # Dark/Light mode toggle
│   ├── generated/
│   │   └── prisma/                  # Generated Prisma client
│   └── lib/
│       ├── extractionSchemas.ts     # Schema definitions + validation
│       ├── cache.ts                 # LRU caching utilities
│       └── db/                      # Database utilities
│           ├── index.ts             # Prisma client singleton
│           ├── types.ts             # TypeScript types & mappings
│           ├── documents.ts         # Document CRUD operations
│           ├── classifications.ts   # Classification operations
│           ├── extractions.ts       # Extraction operations
│           ├── batches.ts           # Batch operations + webhooks
│           ├── logs.ts              # Audit logging
│           ├── feedback.ts          # Classification feedback operations
│           ├── customTypes.ts       # Custom document type definitions
│           └── metrics.ts           # Performance metrics
├── .env.local                       # GEMINI_API_KEY, DATABASE_URL
└── package.json
```

---

## Phase 4: Production Readiness

### 1. Data Persistence - COMPLETE
- [x] Database schema design (SQLite for dev, PostgreSQL-ready)
- [x] Prisma 7 ORM integration with libsql adapter
- [x] Document storage and retrieval (`/api/documents`)
- [x] Processing history and audit logs (`ProcessingLog` table)
- [x] Classification and extraction persistence
- [x] Batch processing tracking (`Batch` table)
- [x] Statistics API (`/api/stats`)

**Database Schema:**
- `Document` - File metadata, status, timestamps, fileData (for async), fileHash (dedup)
- `Classification` - Stage 1 results with override tracking, pagesAnalyzed
- `Extraction` - Stage 2 results with field confidence
- `ExtractionField` - Flattened fields for queryability
- `Batch` - Batch processing groups, webhookUrl, webhookSecret
- `ProcessingLog` - Audit trail including CACHE_HIT action
- `ClassificationFeedback` - User feedback for model improvement
- `CustomDocumentType` - Organization-specific document type definitions

### 2. Authentication & Authorization (Planned)
- [ ] User authentication (NextAuth.js)
- [ ] Role-based access control
- [ ] API key management for external access

### 3. Advanced Classification - COMPLETE
- [x] Multi-page classification context (`maxPages` parameter, 1-3 pages)
- [x] Feedback loop for model improvement (`/api/feedback` endpoint)
  - Classification feedback with corrections, confirmations, and ratings
  - Misclassification pattern analysis
  - Prompt improvement suggestions
- [x] Custom document type definitions per organization (`/api/custom-types`)
  - CRUD operations for custom types
  - Dynamic prompt generation including custom types
  - Priority-based type checking
  - Optional extraction schemas per type

### 4. Performance & Scalability - COMPLETE
- [x] In-memory LRU caching (`src/lib/cache.ts`)
  - Custom types cache (5 min TTL)
  - File hash cache for deduplication (30 min TTL)
  - Stats query cache (2 min TTL)
- [x] Document deduplication via file hash
  - Memory cache check + database fallback
  - CACHE_HIT logging for metrics
  - Skip Gemini API calls for duplicates
- [x] Async batch processing with database-as-queue pattern
  - POST returns immediately with batchId (202 Accepted)
  - Background processing via `/api/batch/process`
  - Real-time status via GET `/api/batch?batchId=X`
  - Optional webhook notifications on completion
- [x] Performance monitoring (`src/lib/db/metrics.ts`)
  - Latency percentiles (P50, P95)
  - Error rates by operation
  - Cache hit rate tracking
  - Processing trends over time

---

## Test Results

Tested with documents from `TestCases/` folder:

| Document Type | Classification | Confidence | Extraction |
|--------------|----------------|------------|------------|
| Orders (Sepsis) | Orders | 100% | 40+ orders in table format |
| Patient Education | Patient Education | 100% | Full extraction with instructions, warnings, medications |

Classification prompt improvements (v1.3) successfully distinguish Patient Education from Flowsheets using PURPOSE-based definitions and priority decision rules.
