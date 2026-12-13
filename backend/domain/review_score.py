"""
Pure per-review score aggregation.

The review score is distinct from the card's long-term Ebisu recall
projection. It is the geometric-discounted success ratio for one
completed attempt, computed from the card's persisted grading factor.

License: Public Domain (The Unlicense)
"""
from math import isfinite
from typing import Sequence

from pydantic import BaseModel, ConfigDict, Field, computed_field

from domain.errors import InvalidReviewError


class ReviewScore(BaseModel):
    """The immutable aggregate for one complete card-review attempt."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    accuracy: float = Field(ge=0.0, le=1.0)
    discounted_successes: float = Field(ge=0.0)
    effective_total: float = Field(gt=0.0)

    @computed_field
    @property
    def ratio(self) -> float:
        """The threshold value is derived from its numerator and denominator."""
        return self.discounted_successes / self.effective_total


def compute_review_score(
    scores: Sequence[float],
    *,
    num_moves: int,
    gamma: float,
) -> ReviewScore:
    """
    Compute the per-review aggregate using the card's geometric discount.

    The caller supplies the persisted card's move count and gamma;
    neither is inferred from caller-controlled score data. A malformed
    score vector is rejected rather than padded, truncated, or repaired.
    """
    if num_moves <= 0:
        raise ValueError(f"Card num_moves must be positive; got {num_moves}.")
    if len(scores) != num_moves:
        raise InvalidReviewError(
            f"Card expects exactly {num_moves} score(s); "
            f"request supplied {len(scores)}. "
            f"Submit {num_moves} score(s) in [0.0, 1.0]."
        )
    if any(not isfinite(score) or not (0.0 <= score <= 1.0) for score in scores):
        raise InvalidReviewError(
            f"All scores must be finite values in [0.0, 1.0]; got {list(scores)!r}."
        )
    if not isfinite(gamma) or not (0.0 < gamma < 1.0):
        raise ValueError(
            f"Card review gamma must be finite and in (0.0, 1.0); got {gamma!r}."
        )

    # Keep the existing Ebisu update arithmetic in this single function:
    # n_eff = (1 - gamma**n) / (1 - gamma)
    effective_total = (1.0 - (gamma ** num_moves)) / (1.0 - gamma)
    discounted_successes = sum(
        score * (gamma ** index) for index, score in enumerate(scores)
    )
    # A perfect score is mathematically equal to the effective maximum.
    # The closed-form denominator and the separately summed numerator can
    # differ by a few floating-point ulps; preserve the exact endpoint so
    # a threshold of 1 remains attainable for a perfect attempt.
    if all(score == 1.0 for score in scores):
        discounted_successes = effective_total
    else:
        # Preserve process_review's existing safety cap and arithmetic order.
        discounted_successes = min(discounted_successes, effective_total)

    return ReviewScore(
        accuracy=sum(scores) / num_moves,
        discounted_successes=discounted_successes,
        effective_total=effective_total,
    )
