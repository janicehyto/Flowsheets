# MADE - Clinical Document Gap Analysis Tool

## Features & Workflows Documentation

**Version:** 1.0
**Last Updated:** February 13, 2026

---

## Table of Contents

1. [Overview](#overview)
2. [Core Processing Pipeline](#core-processing-pipeline)
3. [Document Classification](#document-classification)
4. [Data Extraction](#data-extraction)
5. [User Interface](#user-interface)
6. [Batch Processing](#batch-processing)
7. [Data Export](#data-export)
8. [Database & Persistence](#database--persistence)
9. [Custom Document Types](#custom-document-types)
10. [Feedback & Learning System](#feedback--learning-system)
11. [Performance & Caching](#performance--caching)
12. [Statistics & Metrics](#statistics--metrics)
13. [API Reference](#api-reference)

---

## Overview

MADE (Clinical Document Gap Analysis) is an AI-powered document processing system that automates the classification and extraction of clinical legacy documents. The system uses a 2-stage pipeline leveraging Google Gemini AI models to intelligently identify document types and extract structured data.

### Technology Stack

| Component | Technology |
|-----------|------------|
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS 4 |
| AI Models | Google Gemini API (`gemini-2.5-flash-lite`, `gemini-2.5-flash`) |
| Database | SQLite (development), PostgreSQL-ready |
| ORM | Prisma 7 |
| State Management | React Hooks / Context |
| Styling | Tailwind CSS with Dark/Light mode support |

---

## Core Processing Pipeline

The system uses a 2-stage processing architecture optimized for cost and accuracy:

```
                    ┌─────────────────────┐
                    │   Document Upload   │
                    │   (PDF/Image)       │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │  STAGE 1: Traffic   │
                    │       Cop           │
                    │  (Classification)   │
                    │ gemini-2.5-flash-lite│
                    └──────────┬──────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
    ┌─────────▼─────┐  ┌───────▼────────┐  ┌───▼───┐
    │ Confidence    │  │ Confidence     │  │ Cache │
    │ > 70%         │  │ ≤ 70%          │  │ Hit   │
    │ → Extract     │  │ → Manual Review│  │→Return│
    └───────┬───────┘  └────────────────┘  └───────┘
            │
    ┌───────▼──────────┐
    │  STAGE 2:        │
    │  Specialist      │
    │  (Extraction)    │
    │ gemini-2.5-flash │
    └───────┬──────────┘
            │
    ┌───────▼──────────┐
    │  Structured      │
    │  JSON Output     │
    └──────────────────┘
```

### Stage 1: Classification ("Traffic Cop")

**Purpose:** Rapidly identify document type using minimal data (first 1-3 pages)

- **Model:** `gemini-2.5-flash-lite` (optimized for speed/cost)
- **Input:** First page(s) of PDF/Image (Base64 encoded)
- **Processing Time:** ~1-2 seconds
- **Logic:**
  - If `confidence > 0.7`: Proceed to Stage 2
  - If `confidence ≤ 0.7`: Flag for Manual Review

### Stage 2: Extraction ("Specialist")

**Purpose:** Extract structured key-value pairs based on document type

- **Model:** `gemini-2.5-flash` (optimized for reasoning/context)
- **Input:** Full document content (all pages)
- **Processing Time:** ~3-8 seconds depending on document size
- **Output:** Type-specific structured JSON with field confidence scores

---

## Document Classification

### Supported Document Types

| Type | Description | Key Indicators |
|------|-------------|----------------|
| **Flowsheet** | Time-series clinical recordings | Grid/table with time columns, vital signs, I/O measurements |
| **Clinical Documentation** | Narrative clinical encounters | SOAP notes, progress notes, H&P, discharge summaries |
| **Orders** | Clinical action requests | Medication lists, lab orders, checkboxes, physician signatures |
| **Patient Education** | Patient-facing instructions | Discharge instructions, medication guides, "You should..." language |
| **Unknown** | Unclassified documents | Documents not matching above categories |

### Classification Output Schema

```json
{
  "documentType": "Flowsheet | Clinical Documentation | Orders | Patient Education | Unknown",
  "subtype": "Specific subtype (e.g., 'Vital Signs', 'Progress Note')",
  "confidence": 0.0-1.0,
  "reasoning": "Brief explanation of classification decision",
  "pagesAnalyzed": 1-3,
  "processingTimeMs": 1500
}
```

### Multi-Page Classification

For complex documents, classification can analyze up to 3 pages for better context:

```
POST /api/classify
Content-Type: multipart/form-data

file: [document]
maxPages: 3    // Analyze up to 3 pages (default: 1)
```

### Manual Override Workflow

1. User reviews low-confidence classification
2. User selects correct document type from dropdown
3. System re-runs extraction with new type
4. Override is tracked in database for learning

---

## Data Extraction

### Extraction Schemas

The system uses predefined schemas for each document type/subtype combination:

#### Flowsheet Schemas
- **Vital Signs:** BP, HR, RR, Temp, O2 Sat, Pain
- **Intake/Output:** Fluid intake (oral, IV), output (urine, drains)

#### Clinical Documentation Schemas
- **Progress Note:** SOAP format (Subjective, Objective, Assessment, Plan)
- **H&P:** History of Present Illness, PMH, medications, physical exam
- **Discharge Summary:** Diagnoses, procedures, discharge medications, follow-up

#### Orders Schemas
- **Medication Orders:** Drug name, dosage, route, frequency, priority
- **Lab Orders:** Test name, priority, frequency, specimen type
- **General Orders:** All order types with categorization

#### Patient Education Schemas
- **Discharge Instructions:** Key instructions, warnings, medications, follow-up
- **Medication Guide:** Drug info, dosing, side effects, interactions

### Extraction Output Example (Orders)

```json
{
  "orders": [
    {
      "type": "Medication",
      "name": "Vancomycin",
      "dosage": "1g",
      "route": "IV",
      "frequency": "Q12H",
      "priority": "Stat"
    },
    {
      "type": "Lab",
      "name": "CBC with Differential",
      "priority": "Urgent",
      "frequency": "Daily"
    }
  ],
  "_fieldConfidence": {
    "orders[0].name": 0.98,
    "orders[0].dosage": 0.95,
    "orders[1].name": 0.99
  },
  "_meta": {
    "schemaUsed": "Orders/General",
    "validation": {
      "valid": true,
      "errors": {}
    }
  }
}
```

### Field Confidence Scoring

Each extracted field includes a confidence score:

| Score Range | Meaning | Visual Indicator |
|-------------|---------|------------------|
| 0.9 - 1.0 | Clearly visible, unambiguous | Green dot |
| 0.7 - 0.89 | Reasonably confident | Yellow dot |
| 0.5 - 0.69 | Uncertain, needs verification | Orange dot |
| < 0.5 | Very uncertain, possibly inferred | Red dot |

### Field Validation

Extraction results are validated against schema rules:

- **Required fields:** Must be present
- **Type validation:** String, number, date, array, boolean
- **Range validation:** Min/max values for numbers
- **Pattern validation:** Regex patterns for strings
- **Enum validation:** Allowed values list

---

## User Interface

### Processing Modes

#### Single Document Mode
- Upload single file via drag-and-drop or file picker
- Real-time processing status display
- Side-by-side classification and extraction results
- Manual override capability for misclassifications

#### Batch Queue Mode
- Upload multiple files simultaneously
- Processing queue with status tracking
- Drag-and-drop reordering of pending items
- Search and filter within queue
- Bulk export functionality

### UI Components

| Component | Purpose |
|-----------|---------|
| `DocumentUploader.tsx` | Single document upload, processing, results display |
| `ProcessingQueue.tsx` | Multi-file batch queue management |
| `ResultsViewer.tsx` | Side-by-side document preview and results |
| `ThemeToggle.tsx` | Dark/Light mode switching |

### Theme Support

- **Dark Mode:** Default, optimized for extended use
- **Light Mode:** Available via toggle button
- **Persistence:** Theme preference saved to localStorage
- **Transitions:** Smooth 200ms transitions between themes

### Results Display

#### Table View (Orders)
Color-coded badges for quick scanning:
- **Type:** Blue (Medication), Green (Lab), Purple (Imaging), Orange (Procedure)
- **Priority:** Red (Stat), Yellow (Urgent), Gray (Routine)

#### JSON View (Other Types)
- Hierarchical display with collapsible sections
- Confidence indicators per field
- Validation error highlighting

---

## Batch Processing

### Synchronous Batch Processing (Frontend)

1. Drop multiple files into queue
2. Click "Process All"
3. Documents process sequentially
4. Real-time status updates per document
5. Click any document to view results

### Asynchronous Batch Processing (API)

For large batches or integration workflows:

```
POST /api/batch
Content-Type: multipart/form-data

file_1: [document1.pdf]
file_2: [document2.pdf]
webhookUrl: https://your-server.com/webhook  (optional)
webhookSecret: your-secret                    (optional)
```

**Response (202 Accepted):**
```json
{
  "batchId": "clx123abc",
  "status": "PROCESSING",
  "totalItems": 5,
  "newItems": 4,
  "deduplicatedItems": 1,
  "documents": [
    { "clientId": "1", "documentId": "doc_abc", "fileName": "file1.pdf", "deduplicated": false }
  ]
}
```

### Batch Status Polling

```
GET /api/batch?batchId=clx123abc
```

**Response:**
```json
{
  "batchId": "clx123abc",
  "status": "COMPLETED",
  "totalItems": 5,
  "completedItems": 5,
  "failedItems": 0,
  "documents": [
    {
      "documentId": "doc_abc",
      "fileName": "file1.pdf",
      "status": "COMPLETED",
      "classification": { ... },
      "hasExtraction": true
    }
  ]
}
```

### Batch Status Values

| Status | Description |
|--------|-------------|
| `PROCESSING` | Documents are being processed |
| `COMPLETED` | All documents processed successfully |
| `PARTIAL_FAILURE` | Some documents failed |
| `FAILED` | All documents failed |

### Webhook Notifications

When configured, the system sends a POST request on batch completion:

```json
{
  "batchId": "clx123abc",
  "status": "COMPLETED",
  "totalItems": 5,
  "completedItems": 5,
  "failedItems": 0,
  "completedAt": "2026-02-13T12:00:00Z"
}
```

Headers include HMAC signature for verification when `webhookSecret` is provided.

---

## Data Export

### Single Document Export

| Format | Description |
|--------|-------------|
| **JSON** | Full extraction with metadata, classification, timestamps |
| **CSV** | Flattened data for spreadsheet compatibility |

### Bulk Export

Export all completed documents at once:
- **JSON:** Array of all document results
- **CSV:** Combined flattened data with document identifiers

### Export Data Structure

```json
{
  "fileName": "orders_sepsis.pdf",
  "processedAt": "2026-02-13T10:30:00Z",
  "classification": {
    "documentType": "Orders",
    "subtype": "Medication Orders",
    "confidence": 0.98,
    "reasoning": "..."
  },
  "extraction": {
    "orders": [...],
    "_fieldConfidence": {...}
  }
}
```

---

## Database & Persistence

### Data Models

```
┌─────────────────┐     ┌──────────────────┐     ┌────────────────┐
│    Document     │────►│  Classification  │────►│ClassificationFeedback│
├─────────────────┤     ├──────────────────┤     └────────────────┘
│ id              │     │ documentType     │
│ fileName        │     │ subtype          │
│ fileSize        │     │ confidence       │
│ mimeType        │     │ reasoning        │
│ fileHash        │     │ wasOverridden    │
│ status          │     │ pagesAnalyzed    │
│ batchId         │     └──────────────────┘
└────────┬────────┘
         │
         ├────────────►┌──────────────────┐
         │             │    Extraction    │
         │             ├──────────────────┤
         │             │ extractedData    │
         │             │ fieldConfidence  │
         │             │ schemaUsed       │
         │             │ validationResult │
         │             │ isValid          │
         │             └────────┬─────────┘
         │                      │
         │                      ▼
         │             ┌──────────────────┐
         │             │ ExtractionField  │
         │             ├──────────────────┤
         │             │ fieldPath        │
         │             │ fieldValue       │
         │             │ confidence       │
         │             └──────────────────┘
         │
         ├────────────►┌──────────────────┐
         │             │  ProcessingLog   │
         │             ├──────────────────┤
         │             │ action           │
         │             │ stage            │
         │             │ status           │
         │             │ durationMs       │
         │             └──────────────────┘
         │
         └────────────►┌──────────────────┐
                       │      Batch       │
                       ├──────────────────┤
                       │ totalItems       │
                       │ completedItems   │
                       │ webhookUrl       │
                       │ status           │
                       └──────────────────┘

┌──────────────────────┐
│  CustomDocumentType  │
├──────────────────────┤
│ name                 │
│ code                 │
│ description          │
│ keyIndicators        │
│ extractionSchema     │
│ priority             │
└──────────────────────┘
```

### Document Status Flow

```
PENDING → CLASSIFYING → EXTRACTING → COMPLETED
                ↓              ↓
              REVIEW         ERROR
```

### Deduplication

Documents are deduplicated using SHA-256 file hash:
1. Check in-memory cache (fast, 30 min TTL)
2. Check database for existing document
3. If found with results, return cached data
4. Otherwise, process normally

---

## Custom Document Types

### Creating Custom Types

Organizations can define custom document types for specialized classification:

```
POST /api/custom-types
Content-Type: application/json

{
  "name": "Consent Form",
  "code": "CONSENT_FORM",
  "description": "Patient consent documentation for procedures and treatments",
  "parentType": "Clinical Documentation",
  "keyIndicators": [
    "Patient signature line",
    "Consent for procedure",
    "Witness signature",
    "Date of consent"
  ],
  "examples": ["Surgical Consent", "Blood Transfusion Consent"],
  "priority": 10,
  "extractionSchema": { ... }
}
```

### Custom Type Fields

| Field | Description |
|-------|-------------|
| `name` | Display name |
| `code` | Unique identifier (uppercase, underscores) |
| `description` | Purpose description for AI classification |
| `parentType` | Optional base document type |
| `keyIndicators` | Array of identifying characteristics |
| `examples` | Sample document names |
| `priority` | Higher values checked first (0-100) |
| `extractionSchema` | Optional custom extraction fields |

### Seeding Default Types

```
POST /api/custom-types
{ "action": "seed" }
```

This creates a set of common custom types for clinical environments.

---

## Feedback & Learning System

### Feedback Types

| Type | Purpose |
|------|---------|
| `CORRECTION` | User corrected a misclassification |
| `CONFIRMATION` | User confirmed classification is correct |
| `RATING` | User rated classification accuracy (1-5) |

### Submitting Feedback

```
POST /api/feedback
Content-Type: application/json

{
  "classificationId": "class_abc123",
  "feedbackType": "CORRECTION",
  "correctType": "Patient Education",
  "correctSubtype": "Discharge Instructions",
  "notes": "Document was misclassified as Flowsheet"
}
```

### Feedback Analytics

```
GET /api/feedback?view=stats     # Feedback statistics
GET /api/feedback?view=patterns  # Misclassification patterns
GET /api/feedback?view=suggestions  # Prompt improvement suggestions
```

### Misclassification Patterns

The system analyzes feedback to identify common errors:

```json
{
  "patterns": [
    {
      "originalType": "Flowsheet",
      "correctType": "Patient Education",
      "occurrences": 5,
      "commonSubtypes": ["Discharge Instructions"]
    }
  ]
}
```

---

## Performance & Caching

### Caching Layers

| Cache | TTL | Purpose |
|-------|-----|---------|
| Custom Types | 5 min | Reduce DB queries for type definitions |
| File Hash | 30 min | Document deduplication |
| Stats Query | 2 min | Dashboard statistics |

### LRU Cache Implementation

```typescript
// In-memory LRU cache with configurable size and TTL
const cache = new LRUCache<string, CachedData>({
  max: 1000,
  ttl: 1000 * 60 * 30  // 30 minutes
});
```

### Performance Metrics API

```
GET /api/stats?include=performance
```

Returns:
- **Latency Percentiles:** P50, P95 for classification/extraction
- **Error Rates:** By operation type
- **Cache Hit Rate:** Memory and database hits
- **Throughput:** Documents processed per hour

### Optimization Features

1. **Thinking Budget:** Extraction uses `thinkingBudget: 0` to skip chain-of-thought
2. **First Page Classification:** Only sends page 1 to classification model by default
3. **Async Processing:** Background processing for large batches
4. **Deduplication:** Skip AI calls for previously processed documents

---

## Statistics & Metrics

### Statistics API

```
GET /api/stats
GET /api/stats?include=all
GET /api/stats?startDate=2026-02-01&endDate=2026-02-13
```

### Available Statistics

#### Document Statistics
- Documents by status (pending, completed, error, etc.)
- Documents by document type
- Average confidence by type

#### Processing Metrics
- Total classifications/extractions
- Success/failure rates
- Average processing times

#### Performance Metrics (include=performance)
- Latency percentiles (P50, P95)
- Error rates by operation
- Cache hit rates

#### Processing Trends (include=trends)
- Documents processed per day
- Processing times over time
- Error rate trends

### Statistics Response Example

```json
{
  "documents": {
    "byStatus": [
      { "status": "COMPLETED", "count": 150 },
      { "status": "PENDING", "count": 5 }
    ],
    "byDocumentType": [
      { "type": "Orders", "count": 80, "avgConfidence": 0.94 },
      { "type": "Clinical Documentation", "count": 45, "avgConfidence": 0.89 }
    ]
  },
  "processing": {
    "totalClassifications": 155,
    "totalExtractions": 148,
    "avgClassificationTime": 1250,
    "avgExtractionTime": 4500
  },
  "cached": false
}
```

---

## API Reference

### Document Processing

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/classify` | POST | Classify a document |
| `/api/extract` | POST | Extract data from document |
| `/api/batch` | POST | Submit batch for processing |
| `/api/batch` | GET | Get batch status or list batches |
| `/api/batch/process` | POST | Background batch processor |

### Document Management

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/documents` | GET | List documents |
| `/api/documents/[id]` | GET | Get single document with results |
| `/api/documents/[id]` | DELETE | Soft delete document |

### Configuration

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/custom-types` | GET | List custom document types |
| `/api/custom-types` | POST | Create custom type or seed defaults |
| `/api/custom-types/[code]` | GET/PUT/DELETE | Manage single custom type |

### Analytics

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/stats` | GET | Processing statistics |
| `/api/feedback` | GET | Feedback data and analysis |
| `/api/feedback` | POST | Submit classification feedback |

### Common Parameters

#### Classification Request
```
POST /api/classify
Content-Type: multipart/form-data

file: File (required)
maxPages: 1-3 (default: 1)
includeCustomTypes: true/false (default: true)
persistToDb: true/false (default: true)
skipDedup: true/false (default: false)
```

#### Extraction Request
```
POST /api/extract
Content-Type: multipart/form-data

file: File (required)
documentType: string (required)
subtype: string (optional)
persistToDb: true/false (default: true)
```

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google Gemini API key |
| `DATABASE_URL` | Prisma database connection string |
| `NEXT_PUBLIC_BASE_URL` | Base URL for internal API calls |

---

## Error Handling

### HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | Success |
| 201 | Created |
| 202 | Accepted (async processing started) |
| 400 | Bad request (invalid parameters) |
| 404 | Not found |
| 409 | Conflict (duplicate entry) |
| 500 | Server error |

### Error Response Format

```json
{
  "error": "Description of what went wrong"
}
```

---

## Security Considerations

1. **File Validation:** Only PDF and image files accepted
2. **File Size:** Configurable limits on upload size
3. **Webhook Security:** HMAC signatures for webhook verification
4. **API Keys:** Environment-based API key management
5. **Soft Deletes:** Documents are soft-deleted, not permanently removed

---

## Future Roadmap

- [ ] User authentication (NextAuth.js)
- [ ] Role-based access control
- [ ] API key management for external integrations
- [ ] OCR preprocessing for scanned documents
- [ ] Multi-language support
- [ ] Custom model fine-tuning based on feedback

---

*This documentation covers MADE v1.8 - Phase 4.4 Complete*
