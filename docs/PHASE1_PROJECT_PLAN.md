# FLOWSHEETS — Project Plan
*Flowsheet Extraction & EPR Gap Analysis Pipeline*
*Updated: Mar 6, 2026*

---

## Overview

Take any **paper-based clinical flowsheet** → AI extracts its components into EPR-compatible format → compare against the hospital's **EPR Excel export** → produce a **gap report** (🔴 GAP → ✅ Mapped → 🔵 EPR Only).

```
┌─────────────────────────────────────────────────┐
│  User uploads:                                  │
│    1. Paper flowsheet (PDF)                     │
│    2. EPR Excel export                          │
│            ↓                                    │
│  Gemini extracts paper components               │
│  EPR parser reads observation hierarchy         │
│            ↓                                    │
│  Gap analysis (fuzzy match + diff)              │
│            ↓                                    │
│  Gap Report displayed in browser                │
│  🔴 GAP → ✅ Mapped → 🔵 EPR Only              │
│            ↓                                    │
│  Export to Excel (.xlsx)                        │
└─────────────────────────────────────────────────┘
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js (App Router) |
| Language | TypeScript |
| AI | Gemini 2.5 (`@google/generative-ai`) |
| Database | SQLite (Prisma ORM) |
| Styling | Tailwind CSS v4 |
| Excel I/O | `xlsx` + `exceljs` |

---

## Phase 1 — End-to-End MVP

**Goal:** Upload a paper flowsheet PDF + EPR Excel → see a gap report in the browser.

### Tasks

| # | Task | Deliverable |
|---|---|---|
| 1.1 | **EPR Excel parser** — reads any EPR export in 18-column format, outputs typed `EprObservation[]` | `eprSchemaParser.ts` |
| 1.2 | **Gemini extraction** — sends PDF to Gemini 2.5, returns components in EPR-compatible format | `extractFlowsheet.ts` |
| 1.3 | **Gap analysis engine** — fuzzy matches paper vs EPR fields, assigns GAP / Mapped / EPR Only | `gapAnalysis.ts` |
| 1.4 | **Upload page** — dual upload zone (PDF + EPR Excel) with progress indicators | `upload/page.tsx` |
| 1.5 | **API routes** — `/api/flowsheet/extract` and `/api/flowsheet/gap-analysis` | Route handlers |
| 1.6 | **Gap report page** — color-coded table sorted 🔴 GAP → ✅ Mapped → 🔵 EPR Only | `gap-report/page.tsx` |

### Acceptance Criteria

- [ ] User can upload a PDF and EPR Excel from the browser
- [ ] Gemini extraction returns all visible paper components (vitals, assessments, etc.)
- [ ] EPR parser reads any 18-column EPR Excel export
- [ ] Gap report displays as a table with correct sort order (GAP → Mapped → EPR Only)

### Key Files

| File | Status |
|---|---|
| `src/lib/flowsheet/eprSchemaParser.ts` | NEW |
| `src/lib/flowsheet/extractFlowsheet.ts` | NEW |
| `src/lib/flowsheet/gapAnalysis.ts` | NEW |
| `src/app/flowsheet/upload/page.tsx` | NEW |
| `src/app/flowsheet/gap-report/page.tsx` | NEW |
| `src/app/api/flowsheet/extract/route.ts` | NEW |
| `src/app/api/flowsheet/gap-analysis/route.ts` | NEW |
| `src/components/FlowsheetUploader.tsx` | NEW |
| `src/components/GapReportTable.tsx` | NEW |

---

## Phase 2 — Review & Corrections

**Goal:** Let users review and correct extractions before gap analysis runs.

### Tasks

| # | Task | Deliverable |
|---|---|---|
| 2.1 | **Extraction review page** — table of extracted fields grouped by section, editable | Review page |
| 2.2 | **Inline editing** — user can add, edit, or remove extracted fields | Edit UI |
| 2.3 | **Confidence scoring** — flag low-confidence extractions for review | Visual indicators |
| 2.4 | **Re-run gap analysis** — after corrections, re-run and refresh gap report | Updated flow |
| 2.5 | **Excel export** — download gap report as `.xlsx` with 3 sheets | Export button |

### Key Files

| File | Status |
|---|---|
| `src/app/flowsheet/review/page.tsx` | NEW |
| `src/components/ExtractionEditor.tsx` | NEW |
| `src/lib/flowsheet/outputFormatter.ts` | NEW |
| `src/components/ExportButton.tsx` | NEW |

---

## Phase 3 — Persistence & History

**Goal:** Save extraction results and gap reports to database for history and auditing.

### Tasks

| # | Task | Deliverable |
|---|---|---|
| 3.1 | Add `EprField` and `GapAnalysisResult` models to Prisma | Migration |
| 3.2 | Store extraction results per document | DB integration |
| 3.3 | **History page** — list of previous analyses with re-open capability | History UI |
| 3.4 | **Audit trail** — log all uploads, extractions, corrections, and gap runs | Processing logs |

### Key Files

| File | Status |
|---|---|
| `prisma/schema.prisma` | MODIFY |
| `src/lib/db/flowsheetEntries.ts` | NEW |
| `src/app/flowsheet/history/page.tsx` | NEW |

---

## Phase 4 — Batch & Refinement

**Goal:** Process multiple flowsheets at once and improve extraction quality.

### Tasks

| # | Task | Deliverable |
|---|---|---|
| 4.1 | **Batch upload** — process multiple PDFs against one EPR Excel | Batch flow |
| 4.2 | **Prompt tuning** — iterate on Gemini prompt based on real results | Improved accuracy |
| 4.3 | **Dashboard** — portfolio view: total docs, % mapped, top gaps | Dashboard page |
| 4.4 | **Pattern-based corrections** — apply fixes across similar documents | Batch corrections |

---

## Phase Dependency Map

```
Phase 1 (End-to-End MVP)
    ↓
Phase 2 (Review & Corrections)
    ↓
Phase 3 (Persistence & History)
    ↓
Phase 4 (Batch & Refinement)
```

> **Start with Phase 1.** It delivers a complete working flow: upload → extract → gap report → export.
