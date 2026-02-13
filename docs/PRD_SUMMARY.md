# MADE — Project Summary
*Distilled from PRD 2.0 (Feb 11, 2026)*

---

## What Is It?
**MADE** (the "Clin Doc Gap Analysis Tool") is a web application that automates the **Gap Analysis** phase of Electronic Health Record (EHR / EPR) implementations. It replaces the current manual process where Clinical Consultants cross-reference thousands of paper-based legacy hospital documents against Altera's Electronic Patient Record (EPR) catalog to identify what exists, what partially matches, and what's missing.

---

## The Problem
| Pain Point | Detail |
|---|---|
| **Volume Overload** | A typical hospital implementation requires analyzing 500–2,000 unique paper forms. |
| **Cognitive Load** | Consultants must memorize the entire EPR catalog to know if a paper field already has a digital equivalent. |
| **Inconsistency** | Different consultants classify and name the same forms differently, causing duplicate or conflicting build requests. |
| **Hidden Gaps** | Missing fields are often discovered only *after* Go-Live, resulting in clinical risk and emergency configuration work. |

---

## Project Goals
1. **Automate Ingestion** — Classify >90% of standard clinical forms without human intervention.
2. **Standardize Taxonomy** — Enforce a strict Type/Subtype naming convention across all documents.
3. **Visualize Gaps** — Provide an instant "Heat Map" showing where the legacy paper system diverges from the standard EPR build.
4. **Empower Consultants** — Shift their time from rote data entry to higher-value clinical workflow design.

---

## Target Users
| Persona | Role | Interaction |
|---|---|---|
| **Primary** — Clinical Implementation Consultant | RN/Allied Health turned IT Consultant; moderate tech comfort, high attention to detail | Full CRUD: upload, review, correct, approve |
| **Secondary** — Implementation Project Manager | Tracks progress ("Are we 50% done with Nursing?") | View-only dashboards & reports |

---

## Core Workflow (User Journey)
```
Upload Documents  →  AI Classifies & Extracts  →  Human Reviews Exceptions  →  Semantic Mapping to EPR  →  Gap Report / Build Spec
```

1. **Upload** — Bulk drag-and-drop of PDF/TIFF/JPG files tagged with Project ID & Department.
2. **Classify** — Hybrid rules + ML engine assigns Type/Subtype with confidence scores (Green/Yellow/Red).
3. **Review** — Consultants handle only Yellow/Red items via a side-by-side doc viewer + correction UI.
4. **Extract** — System pulls structured fields (labels, data types, values) from each document.
5. **Map** — Extracted fields are fuzzy-matched against the EPR reference dictionary → **MATCH**, **PARTIAL**, or **GAP**.
6. **Report** — Dashboard shows coverage heat map, top gaps, and exports a "Build Spec" CSV/PDF.

---

## Document Classification Taxonomy
| Type | Example Subtypes |
|---|---|
| **Flow Sheet** | Vital Signs, Intake/Output, Labs |
| **Clinical Documentation (Note)** | Progress Note, Consult Note, HPI |
| **Orders** | Medication, Lab, Imaging, Procedure |
| **Patient Education** | Instructions, Diagrams |

---

## Phased Roadmap
| Phase | Scope |
|---|---|
| **Phase 1 (MVP)** | Ingestion, rules-based classification, basic exception handling, field extraction verification (drill-down view), failure root-cause tagging, batch review/correction |
| **Phase 1.5** | Enhanced dashboarding & reporting |
| **Phase 2** | Deep semantic mapping to EPR, gap analysis logic, "Build Spec" export |
| **Phase 3** | Live EPR integration (bi-directional sync), handwriting recognition (ICR) |

---

## Key KPIs
| Metric | Target |
|---|---|
| Time to complete Gap Analysis (per 100 docs) | < 4 hours (down from ~20+) |
| Document Classification Accuracy (F1) | > 95% |
| Low-Confidence items resolved within 24h | > 80% |
| Processing Success Rate (OCR) | 99.9% |
| Reduction in emergency post-Go-Live builds | 40% YoY |

---

## Key Technical / Design Decisions from PRD
- **Hybrid Classification**: Deterministic rules engine checked first, ML fallback for ambiguous cases.
- **Confidence Scoring**: Every AI action gets a score → High / Medium / Low → determines human review need.
- **Human-in-the-Loop**: All mappings are *suggestions*; a human must approve before anything goes to the build spec.
- **Explainability**: Tooltips showing *why* the AI classified/mapped something ("Found keyword 'Braden'").
- **PHI Safety**: Automated PII/PHI redaction during OCR (forms should be blank, but accidents happen).
- **Audit Trail**: Every action (upload, re-classification, approval) is logged with timestamp and user ID.
- **EPR Reference Dictionary**: Central data source ("CDGA") containing all standard EPR fields for fuzzy matching.
- **Batch Operations**: Bulk approve, pattern-based corrections, and similarity detection for high-volume workflows.
