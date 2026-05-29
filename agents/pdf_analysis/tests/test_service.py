from __future__ import annotations
import pytest
from pdf_analysis.service import chunk_text, parse_cited_chunks

# --- chunk_text ---

def test_chunk_text_returns_correct_number_of_chunks():
    text = "A" * 2000
    chunks = chunk_text(text, size=1000, overlap=100)
    # advance = 1000-100 = 900: chunks start at 0, 900, 1800 → 3 chunks
    assert len(chunks) == 3

def test_chunk_text_text_shorter_than_chunk_size_returns_one_chunk():
    text = "short text"
    chunks = chunk_text(text, size=1000, overlap=100)
    assert len(chunks) == 1
    assert chunks[0] == text

def test_chunk_text_empty_string_returns_empty_list():
    chunks = chunk_text("", size=1000, overlap=100)
    assert chunks == []

def test_chunk_text_raises_on_size_lte_overlap():
    with pytest.raises(AssertionError):
        chunk_text("some text", size=5, overlap=5)

# --- parse_cited_chunks ---

def test_parse_cited_chunks_happy_path():
    response = "Esta é a resposta.\n\nCITED_CHUNKS: 0,3,7"
    message, ids = parse_cited_chunks(response, total=10)
    assert ids == [0, 3, 7]
    assert "CITED_CHUNKS" not in message
    assert "Esta é a resposta." in message

def test_parse_cited_chunks_missing_tag_returns_empty_list():
    response = "Resposta sem citação."
    message, ids = parse_cited_chunks(response, total=5)
    assert ids == []
    assert message == "Resposta sem citação."

def test_parse_cited_chunks_filters_out_of_range_ids():
    response = "Resposta.\n\nCITED_CHUNKS: 0,99,2"
    message, ids = parse_cited_chunks(response, total=5)
    # 99 is out of range [0,5), filtered; 0 and 2 are valid
    assert ids == [0, 2]
    assert "CITED_CHUNKS" not in message
