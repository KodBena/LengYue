"""tests/unit/domain/test_workspace_document_model_generation.py
Tests for generated Workspace document model freshness.

License: Public Domain (The Unlicense).
"""
from __future__ import annotations

import pytest

from scripts.generate_workspace_document_models import _OUTPUT_PATH, _generate

pytestmark = pytest.mark.unit


def test_generated_workspace_document_models_are_fresh():
    assert _OUTPUT_PATH.read_text(encoding="utf-8") == _generate()
