from datetime import datetime, timezone
from math import isfinite

from core.ebisu import update_recall_float
from domain.auth import UserId
from domain.card import Card, CardWithReviewScore, project_card
from domain.errors import CardNotFoundError
from domain.review_score import ReviewScore, compute_review_score
from repositories.ports import CardRepositoryPort
from schemas.card import ReviewRequest


class ReviewService:
    def __init__(
        self,
        repository: CardRepositoryPort,
        default_gamma: float = 0.925,
        time_unit_seconds: float = 14400.0,
    ):
        """
        Item 21f: depends on CardRepositoryPort (the abstract contract),
        not CardRepository (the concrete SQLAlchemy adapter).

        Item 30a: the repository now returns a domain Card; this service
        projects it to a CardWithRecall (the wire shape) before returning.
        The projection is a pure function (domain.card.project_card)
        parameterized by `now` and `time_unit_seconds` — no global state
        access inside the math.

        time_unit_seconds: Defaulting to 4 hours (Config.EBISU_TIME_UNIT).
        """
        if not isfinite(default_gamma) or not (0.0 < default_gamma < 1.0):
            raise ValueError(
                "default_gamma must be finite and in (0.0, 1.0); "
                f"got {default_gamma!r}."
            )
        self.repository = repository
        self.default_gamma = default_gamma
        self.time_unit = time_unit_seconds

    def _gamma_for(self, card: Card) -> float:
        """Resolve gamma from this card's persisted grading parameters."""
        grading_parameter = card.grading_parameter or {}
        data = grading_parameter.get("data")
        if data is None:
            return self.default_gamma
        if not isinstance(data, dict):
            raise ValueError(
                f"Card {card.id} grading_parameter.data must be an object."
            )

        raw_gamma = data.get("gamma")
        if raw_gamma is None:
            return self.default_gamma
        if isinstance(raw_gamma, bool) or not isinstance(raw_gamma, (int, float)):
            raise ValueError(
                f"Card {card.id} grading_parameter.data.gamma must be numeric."
            )
        gamma = float(raw_gamma)
        if not isfinite(gamma) or not (0.0 < gamma < 1.0):
            raise ValueError(
                f"Card {card.id} gamma must be finite and in (0.0, 1.0); "
                f"got {raw_gamma!r}."
            )
        return gamma

    def _score_card(self, card: Card, request: ReviewRequest) -> ReviewScore:
        return compute_review_score(
            request.scores,
            num_moves=card.num_moves,
            gamma=self._gamma_for(card),
        )

    async def score_review(
        self,
        card_id: int,
        request: ReviewRequest,
        *,
        user_id: UserId,
    ) -> ReviewScore:
        """
        Compute a candidate review score without changing the card.

        The tenant-scoped read is the authority for both num_moves and
        gamma. This method deliberately never calls update_card_model.
        """
        card_data = await self.repository.get_card_by_id(card_id, user_id=user_id)
        if card_data is None:
            raise CardNotFoundError(f"Card {card_id} not found")
        return self._score_card(card_data, request)

    async def process_review(
        self,
        card_id: int,
        request: ReviewRequest,
        *,
        user_id: UserId,
    ) -> CardWithReviewScore:
        """
        Executes the Ebisu update and returns the exact score it consumed.

        Item 13 (tenancy): all three Port calls (initial fetch, update,
        re-fetch) thread `user_id` through. The repository enforces the
        tenant boundary on every call; this service never sees a card
        that doesn't belong to the caller.

        Raises:
            CardNotFoundError: if the card does not exist OR is not
                owned by the caller. The two cases are deliberately
                indistinguishable from the API surface — see
                CardRepositoryPort.get_card_by_id docstring for the
                404-not-403 rationale.
            InvalidReviewError: if the request's scores length does not
                match the card's num_moves.
        """
        # 1. Fetch current card state.
        card_data = await self.repository.get_card_by_id(card_id, user_id=user_id)
        if not card_data:
            raise CardNotFoundError(f"Card {card_id} not found")

        # Both the pure score endpoint and the mutating update consume
        # this shared aggregation; the formula has exactly one home.
        score = self._score_card(card_data, request)

        # 6. Compute Elapsed Time in Units.
        now = datetime.now(timezone.utc)
        last = card_data.last_reviewed_at or card_data.creation_date
        if last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)

        elapsed_seconds = (now - last).total_seconds()
        t_now = max(0.001, elapsed_seconds / self.time_unit)

        # 7. Pure Ebisu Update.
        prior = (card_data.alpha, card_data.beta, card_data.t)
        new_model = update_recall_float(
            prior=prior,
            successes=score.discounted_successes,
            total=score.effective_total,
            t_now=t_now,
            rebalance=True,
        )

        # 8. Persist Update.
        await self.repository.update_card_model(card_id, new_model, user_id=user_id)

        # 9. Re-fetch and project.
        # Re-fetching (rather than constructing a CardWithRecall from
        # the new_model tuple directly) guarantees we return what's
        # actually persisted — including the num_reviews increment and
        # the last_reviewed_at timestamp set by the adapter.
        updated = await self.repository.get_card_by_id(card_id, user_id=user_id)
        if not updated:
            # Unreachable in practice — the card was just updated, not
            # deleted, and the same user_id is in scope. Guarded anyway
            # because the taxonomy (item 11) says we speak
            # CardNotFoundError, not "silently return something weird".
            raise CardNotFoundError(
                f"Card {card_id} disappeared during review processing"
            )

        projected = project_card(
            updated,
            now=datetime.now(timezone.utc),
            time_unit_seconds=self.time_unit,
        )
        return CardWithReviewScore(
            **projected.model_dump(),
            review_score=score,
        )
