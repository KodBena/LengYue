"""tools/complexity/test_complexity.py — pure tests for census aggregation."""
from __future__ import annotations

import unittest

from collect import category_of, role_of, stats, summarize


class ComplexityModelTests(unittest.TestCase):
    def test_empty_distribution_is_absent_not_zero(self):
        self.assertEqual(
            stats([]),
            {"count": 0, "mean": None, "median": None, "p90": None, "max": None},
        )

    def test_distribution_retains_tail(self):
        result = stats([1, 2, 20, 40])
        self.assertEqual(result["count"], 4)
        self.assertEqual(result["median"], 11)
        self.assertEqual(result["max"], 40)

    def test_test_role_is_separate(self):
        self.assertEqual(role_of("frontend/tests/unit/example.test.ts"), "test")
        self.assertEqual(role_of("backend/services/cards.py"), "production")

    def test_test_prefix_and_python_suffix_are_recognized(self):
        self.assertEqual(role_of("backend/tests/unit/test_cards.py"), "test")
        self.assertEqual(role_of("backend/tests/unit/cards_test.py"), "test")

    def test_repository_category_is_derived_from_path(self):
        self.assertEqual(category_of("frontend/src/App.vue"), "frontend")
        self.assertEqual(category_of("backend/services/cards.py"), "backend")
        self.assertEqual(category_of("docs/check.py"), "docs")
        self.assertEqual(category_of("README.py"), "repository_tools")

    def test_summary_keeps_ccn_and_cognitive_complexity_distinct(self):
        functions = [
            {"cyclomatic_complexity": 11, "cognitive_complexity": 2, "nloc": 8},
            {"cyclomatic_complexity": 4, "cognitive_complexity": 18, "nloc": 13},
        ]
        result = summarize(functions)
        self.assertEqual(result["cyclomatic_complexity"]["mean"], 7.5)
        self.assertEqual(result["cognitive_complexity"]["mean"], 10)
        self.assertEqual(result["ccn_over_10"], 1)
        self.assertEqual(result["cognitive_over_15"], 1)


if __name__ == "__main__":
    unittest.main()
