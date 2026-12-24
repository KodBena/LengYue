"""domain/card_source.py
Closed source-link states accepted by the card persistence port.

The database representation uses two nullable foreign keys, but a caller
must never construct those independently. This discriminated union is the
only value accepted at the repository boundary.

License: Public Domain (The Unlicense)"""
from __future__ import annotations

from typing import Annotated, Literal, Union

from pydantic import BaseModel, ConfigDict, Field


class CardSourceLinkModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class BranchCardSourceLink(CardSourceLinkModel):
    kind: Literal["branch"]
    parent_card_id: int = Field(gt=0, strict=True)


class LibraryCardSourceLink(CardSourceLinkModel):
    kind: Literal["library_root"]
    game_source_id: int = Field(gt=0, strict=True)


class DetachedCardSourceLink(CardSourceLinkModel):
    kind: Literal["detached_root"]
    is_primary_source: bool


CardSourceLink = Annotated[
    Union[
        BranchCardSourceLink,
        LibraryCardSourceLink,
        DetachedCardSourceLink,
    ],
    Field(discriminator="kind"),
]
