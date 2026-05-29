from __future__ import annotations
import pytest
from pdf_analysis.contracts import (
    PdfAnalysisOutput,
    PdfCitedExcerpt,
    PdfAnalysisTarget,
    PdfAnalysisInput,
)

def test_output_model_dump_by_alias_contains_camel_case_keys():
    output = PdfAnalysisOutput(success=True, message="ok")
    dumped = output.model_dump(by_alias=True)
    assert "citedExcerpts" in dumped
    assert "documentName" in dumped
    assert "totalChunks" in dumped
    assert "chunksCited" in dumped
    assert "warning" in dumped

def test_output_default_cited_excerpts_is_empty_list():
    output = PdfAnalysisOutput(success=True, message="ok")
    assert output.cited_excerpts == []

def test_output_default_warning_is_none():
    output = PdfAnalysisOutput(success=True, message="ok")
    assert output.warning is None

def test_cited_excerpt_serializes_chunk_id_as_camel_case():
    excerpt = PdfCitedExcerpt(chunk_id=3, text="some text")
    dumped = excerpt.model_dump(by_alias=True)
    assert "chunkId" in dumped
    assert dumped["chunkId"] == 3
    assert dumped["text"] == "some text"

def test_target_validates_via_camel_case_aliases():
    target = PdfAnalysisTarget.model_validate({
        "attachmentId": "att-1",
        "originalName": "doc.pdf",
        "extractedText": "content here",
    })
    assert target.attachment_id == "att-1"
    assert target.original_name == "doc.pdf"
    assert target.extracted_text == "content here"
