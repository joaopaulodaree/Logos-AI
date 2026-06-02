# TODOS

## pdf_analysis: backend truncation flag

**What:** Backend (`file-processing.service.ts`) already truncates PDF text to 30,000 chars silently. The `pdf_analysis` agent receives truncated text with no indication that truncation occurred.

**Why:** User can ask about the last section of a long PDF and receive an incomplete answer without any warning. Gap exists in the ingestion pipeline, not in the agent itself.

**Where:** `backend/src/services/file-processing.service.ts:truncateAttachmentText()` returns `truncated: bool`. This needs to be:
1. Stored in the attachment record (DB column or flag)
2. Passed via `CoordinatorAttachment.truncated: bool | None`
3. Surfaced by `pdf_analysis/service.py` → `PdfAnalysisOutput.warning`

**Depends on:** Changes to backend attachment schema, `coordinator/contracts.py`, `pdf_analysis/contracts.py`

**Deferred from:** `pdf_analysis` initial implementation (2026-05-29)
