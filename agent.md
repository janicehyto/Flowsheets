# Agent Log: FLOWSHEETS Project

## 2026-02-18
- Initialized project by cloning `https://github.com/rdtaylor27/MADE` into `FLOWSHEETS`.
- Updated remote origin to `https://github.com/janiceto818/Flowsheets.git`.
- Created `agent.md` to track project edits.
- Inserted **Section 13: Generic Flowsheet Extraction & Normalization Engine** into `PRD_text.txt`.
- Created `.env.local` with Gemini API key and database URL.
- Created **Flowsheet Pipeline Phase 1 Plan** (5 decoupled stages).
- Created `docs/PHASE1_PROJECT_PLAN.md` — formal project plan with tasks, acceptance criteria, and file inventory.
- Updated plans: extraction uses **Gemini 2.5**; Stage 4 prompts user to conduct EPR export (not just upload).

## 2026-03-05
- Refined EPR Excel parsing logic (`eprSchemaParser.ts`) to accurately extract hierarchical data (Headers, Observation Sets, Observation Items) and map all 18 columns.
- Updated `gapAnalysis.ts` to improve EPR gap analysis matching using `DisplayName` and `LeftJustifiedLabel`, and to flag fields requiring pick-lists.
- Implemented Flowsheet extraction API (`app/src/app/api/flowsheet/extract/route.ts`) and routing (`flowsheetRouter.ts`).
- Created extraction logic leveraging Gemini 2.5 (`extractFlowsheet.ts`).
- Developed UI for Flowsheet Extraction & Gap Analysis (`app/src/app/flowsheet/page.tsx`, `GapReportTable.tsx`).
- Uploaded test resources (`Obstetrical and Labour Record.xlsx` and `Labour-Record.pdf`).

## 2026-03-16
- Updated remote origin to `https://github.com/janicehyto/Flowsheets`.
- Committed code for Flowsheet Extraction and EPR Gap Analysis pipeline.
- Pushed Flowsheets code to new remote repository.
