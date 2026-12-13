"""Pure tests for the per-review geometric-discount aggregate."""

import pytest

from domain.errors import InvalidReviewError
from domain.review_score import compute_review_score

pytestmark = pytest.mark.unit


def test_compute_review_score_returns_weighted_total_effective_maximum_and_ratio():
    score = compute_review_score(
        [1.0, 0.5, 0.0],
        num_moves=3,
        gamma=0.5,
    )

    assert score.accuracy == pytest.approx(0.5)
    assert score.discounted_successes == pytest.approx(1.25)
    assert score.effective_total == pytest.approx(1.75)
    assert score.ratio == pytest.approx(5.0 / 7.0)


def test_perfect_scores_have_exact_unit_discounted_ratio():
    # gamma=0.925 and n=3 expose a floating-point ulp difference between
    # the closed-form effective_total and the separately summed numerator.
    score = compute_review_score(
        [1.0, 1.0, 1.0],
        num_moves=3,
        gamma=0.925,
    )

    assert score.ratio == 1.0
    assert score.discounted_successes == score.effective_total


@pytest.mark.parametrize(
    "scores",
    [[-0.1, 0.5], [0.5, 1.1], [float("nan"), 0.5], [float("inf"), 0.5]],
)
def test_compute_review_score_rejects_non_unit_interval_scores(scores):
    with pytest.raises(InvalidReviewError):
        compute_review_score(scores, num_moves=2, gamma=0.9)


def test_compute_review_score_rejects_a_mismatched_vector():
    with pytest.raises(InvalidReviewError, match="exactly 2"):
        compute_review_score([0.5], num_moves=2, gamma=0.9)


@pytest.mark.parametrize("gamma", [0.0, 1.0, -0.5, float("nan"), float("inf")])
def test_compute_review_score_rejects_invalid_gamma(gamma):
    with pytest.raises(ValueError, match="gamma"):
        compute_review_score([0.5], num_moves=1, gamma=gamma)
